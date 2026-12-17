import Foundation
import Observation

/// One search, from the words to the results as they come in.
@MainActor
@Observable
final class SearchModel {
    var text = ""
    var filters = SearchFilters()
    private(set) var state: SearchState?
    private(set) var isStarting = false
    private(set) var problem: String?
    private(set) var past: [PastSearch] = []
    private(set) var narrowing = Narrowing()
    private(set) var isNarrowing = false

    private let client: APIClient
    private let interval: Duration
    @ObservationIgnored private var loop: Task<Void, Never>?
    @ObservationIgnored private var asking: Task<Void, Never>?
    @ObservationIgnored private var narrowingFailed = false
    @ObservationIgnored private var searched = ""

    init(client: APIClient, interval: Duration = .seconds(2)) {
        self.client = client
        self.interval = interval
    }

    var isRunning: Bool { isStarting || (state?.job.isActive ?? false) }

    /// Everything in one line, for an order in which the saved pieces have their place too.
    var inOrder: [SearchHit] { narrowing.order == .best ? [] : state?.live ?? [] }
    /// Both lists in three groups with plain names.
    var confirmed: [SearchHit] { hits("confirmed") }
    var possible: [SearchHit] { hits("possible") }
    private func hits(_ match: String) -> [SearchHit] {
        guard let state, narrowing.order == .best else { return [] }
        var seen = Set<String>()
        return (state.saved + state.live).filter { $0.match == match && seen.insert($0.url).inserted }
    }

    func run() async {
        let words = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard words.count >= 2 else {
            problem = "Say a little more, such as \"navy tee under 90 dollars\"."
            return
        }
        loop?.cancel()
        asking?.cancel()
        isNarrowing = false
        isStarting = true
        problem = nil
        narrowingFailed = false
        if words != searched { filters = filtersForNewWords() }
        searched = words
        do {
            let answer = try await client.send(API.search(words, filters: JSONValue(encoding: filters)))
            state = answer
            narrowing = Narrowing()
            isNarrowing = false
            filters = answer.understood
            isStarting = false
            follow()
            await loadPast()
        } catch {
            isStarting = false
            problem = error.words
        }
    }

    // Order and choices ---------------------------------------------------------------

    /// Another choice shows another list, so it starts at its top.
    func change(_ edit: (inout Narrowing) -> Void) {
        var next = narrowing
        next.limit = Narrowing.page
        edit(&next)
        show(next)
    }

    var canShowMore: Bool {
        guard let state else { return false }
        return state.total > narrowing.limit && narrowing.limit < Narrowing.most
    }
    func showMore() {
        var next = narrowing
        next.limit = min(next.limit + Narrowing.page, Narrowing.most)
        show(next)
    }

    private func show(_ next: Narrowing) {
        guard next != narrowing, state != nil else { return }
        narrowing = next
        asking?.cancel()
        asking = Task { await narrow(next) }
    }

    /// Ends when the newest choice has its answer.
    func settle() async { await asking?.value }

    /// Only the answer to the newest choice is shown.
    private func narrow(_ asked: Narrowing) async {
        guard !Task.isCancelled, let id = state?.job.id else { return }
        isNarrowing = true
        do {
            let answer = try await client.send(API.search(id: id, asked))
            guard asked == narrowing, state?.job.id == id else { return }
            state = answer
            problem = nil
            narrowingFailed = false
        } catch {
            guard !Task.isCancelled, asked == narrowing, state?.job.id == id else { return }
            problem = error.words
            narrowingFailed = true
        }
        isNarrowing = false
    }

    /// After a problem: asks again for what did not arrive.
    func again() async {
        if narrowingFailed { await narrow(narrowing) } else { await run() }
    }

    /// What the last sentence meant does not carry over to a new one. A filter changed by hand does.
    private func filtersForNewWords() -> SearchFilters {
        guard let before = state?.understood else { return filters }
        let blank = SearchFilters()
        var next = filters
        func forget<Value: Equatable>(_ field: WritableKeyPath<SearchFilters, Value>) {
            if next[keyPath: field] == before[keyPath: field] { next[keyPath: field] = blank[keyPath: field] }
        }
        forget(\.brand)
        forget(\.colour)
        forget(\.composition)
        forget(\.hem)
        forget(\.size)
        forget(\.maxPrice)
        forget(\.currency)
        forget(\.inStockOnly)
        forget(\.condition)
        forget(\.stores)
        return next
    }

    func clear() {
        loop?.cancel()
        loop = nil
        asking?.cancel()
        searched = ""
        state = nil
        narrowing = Narrowing()
        isNarrowing = false
        narrowingFailed = false
        problem = nil
        text = ""
        filters = SearchFilters()
    }

    func reset() {
        clear()
        past = []
    }

    func rest() { loop?.cancel() }

    func follow() {
        loop?.cancel()
        guard let id = state?.job.id, state?.job.isActive == true else { return }
        loop = Task { [weak self, interval] in
            while !Task.isCancelled {
                try? await Task.sleep(for: interval)
                guard !Task.isCancelled, let self else { return }
                guard await self.check(id) else { return }
            }
        }
    }

    /// Returns false when there is nothing left to wait for.
    private func check(_ id: String) async -> Bool {
        do {
            let asked = narrowing
            let answer = try await client.send(API.search(id: id, asked))
            guard !Task.isCancelled, state?.job.id == id else { return false }
            guard asked == narrowing else { return true }
            state = answer
            problem = nil
            return answer.job.isActive
        } catch let error as APIError where error.isOffline {
            problem = error.message
            return true
        } catch {
            if !Task.isCancelled { problem = error.words }
            return false
        }
    }

    func loadPast() async {
        if let found = try? await client.send(API.pastSearches()) { past = found.items }
    }

    func forgetPast() async {
        do {
            _ = try await client.send(API.forgetSearches())
            past = []
        } catch {
            problem = error.words
        }
    }
}
