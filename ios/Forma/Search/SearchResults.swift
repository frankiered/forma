import SwiftUI

/// Three groups with plain names, filled in as the stores answer.
struct SearchResults: View {
    @Environment(AppModel.self) private var model
    let browse: (URL) -> Void

    var body: some View {
        let search = model.search
        VStack(alignment: .leading, spacing: 28) {
            if search.isRunning { Loading(search.state?.job.message ?? "Looking through your saved pieces first") }
            Problem(search.problem)
            if search.problem != nil { Button("Try again") { Task { await model.search.again() } }.buttonStyle(.quietButton) }
            if search.state != nil { FiltersView() }
            ForEach(search.state?.messages ?? [], id: \.self) { Quiet($0) }
            if let state = search.state, state.found > 1 {
                Quiet(count(state))
                NarrowView()
            }
            Group {
                group(search.narrowing.order.title, search.inOrder)
                group("Matches every filter", search.confirmed)
                group("Might match", search.possible)
            }
            .opacity(search.isNarrowing ? 0.5 : 1)
            more
            if !search.isRunning, !search.isNarrowing, let state = search.state, state.total == 0 {
                if state.found > 0, search.narrowing.count > 0 {
                    Notice("Nothing is left with these filters.", detail: "Take one away to see more of what was found.")
                } else {
                    Notice("Nothing was found.", detail: "Loosen a filter, or open a store below and look there yourself.")
                }
            }
            Group {
                unchecked(search.state?.unverified ?? [])
                stores(search.state?.openAtStore ?? [])
            }
        }
    }

    private func count(_ state: SearchState) -> String {
        state.total < state.found ? "\(state.total) of \(state.found) pieces." : "\(state.found) pieces."
    }

    @ViewBuilder private var more: some View {
        let search = model.search
        if search.canShowMore, let state = search.state {
            VStack(alignment: .leading, spacing: 8) {
                Button(search.isNarrowing ? "One moment" : "Show \(min(Narrowing.page, state.total - search.narrowing.limit)) more") { search.showMore() }
                    .buttonStyle(.lineButton)
                    .disabled(search.isNarrowing)
                    .accessibilityIdentifier("results.more")
                Quiet("\(search.narrowing.limit) of \(state.total) shown")
            }
        }
    }

    @ViewBuilder private func group(_ title: String, _ hits: [SearchHit]) -> some View {
        if !hits.isEmpty {
            VStack(alignment: .leading, spacing: 16) {
                Headline(title, size: .part)
                Catalog(items: hits.map(Found.init)) { HitCell(hit: $0.hit, browse: browse) }
            }
        }
    }

    @ViewBuilder private func unchecked(_ links: [UncheckedLink]) -> some View {
        if !links.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Headline("Links nobody could check", size: .part)
                ForEach(links, id: \.url) { link in
                    Button { if let url = URL(string: link.url) { browse(url) } } label: {
                        RowLabel(title: link.title.isEmpty ? Words.host(link.url) : link.title, detail: link.reason)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    @ViewBuilder private func stores(_ searches: [StoreSearch]) -> some View {
        if !searches.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Headline("Look at the store yourself", size: .part)
                ForEach(searches, id: \.url) { search in
                    Button("Search at \(search.store.name)") { if let url = URL(string: search.url) { browse(url) } }.buttonStyle(.quietButton)
                }
            }
        }
    }
}

private struct Found: Identifiable {
    let hit: SearchHit
    var id: String { hit.url }
}

private struct HitCell: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    let hit: SearchHit
    let browse: (URL) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button { open() } label: {
                VStack(alignment: .leading, spacing: 8) {
                    Photograph(address: hit.imageUrl, description: hit.title)
                    Text(hit.title).font(.subheadline.weight(.medium)).lineLimit(3).multilineTextAlignment(.leading)
                    Quiet([hit.store?.name ?? hit.brand, Words.money(hit.priceFrom, hit.currency)].joined(separator: ", "))
                    if hit.condition == .used { Quiet("Used") }
                    if let verdict = hit.verdict {
                        Text(sized(verdict)).font(.footnote.weight(.medium)).foregroundStyle(verdict.color)
                    } else if let start = hit.start {
                        Quiet(start.soldOut ? "\(start.size) is sold out" : "Start with \(start.size)")
                    } else if hit.availability == .outOfStock {
                        Quiet("Sold out")
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(runner.isBusy)
            if !hit.notConfirmed.isEmpty { Quiet("Not confirmed: \(hit.notConfirmed.map(Self.filter).joined(separator: ", "))") }
            Problem(runner.problem)
        }
    }

    private func sized(_ verdict: Verdict) -> String {
        guard let size = hit.closestSize else { return verdict.words }
        return "\(verdict.words) in \(size)"
    }
    private static func filter(_ name: String) -> String { name == "colour" ? "color" : name }

    /// A result that is already stored opens at once. Another one is read first.
    private func open() {
        if let product = hit.productId { return model.open(.product(product)) }
        guard let url = URL(string: hit.url) else { return }
        Task { await runner.run { try await model.read(url, via: "search") } }
    }
}
