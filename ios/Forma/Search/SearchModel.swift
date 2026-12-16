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

    private let client: APIClient
    private let interval: Duration
    @ObservationIgnored private var loop: Task<Void, Never>?
    @ObservationIgnored private var searched = ""

    init(client: APIClient, interval: Duration = .seconds(2)) {
        self.client = client
        self.interval = interval
    }

    var isRunning: Bool { isStarting || (state?.job.isActive ?? false) }

    /// Both lists in three groups with plain names.
    var confirmed: [SearchHit] { hits("confirmed") }
    var possible: [SearchHit] { hits("possible") }
    private func hits(_ match: String) -> [SearchHit] {
        guard let state else { return [] }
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
        isStarting = true
        problem = nil
        if words != searched { filters = filtersForNewWords() }
        searched = words
        do {
            let answer = try await client.send(API.search(words, filters: JSONValue(encoding: filters)))
            state = answer
            filters = answer.understood
            isStarting = false
            follow()
            await loadPast()
        } catch {
            isStarting = false
            problem = error.words
        }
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
        searched = ""
        state = nil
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
            let answer = try await client.send(API.search(id: id))
            guard !Task.isCancelled, state?.job.id == id else { return false }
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
