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
            if search.problem != nil { Button("Try again") { Task { await model.search.run() } }.buttonStyle(.quietButton) }
            if search.state != nil { FiltersView() }
            ForEach(search.state?.messages ?? [], id: \.self) { Quiet($0) }
            group("Matches every filter", search.confirmed)
            group("Might match", search.possible)
            if !search.isRunning, search.state != nil, search.confirmed.isEmpty, search.possible.isEmpty {
                Notice("Nothing was found.", detail: "Loosen a filter, or open a store below and look there yourself.")
            }
            unchecked(search.state?.unverified ?? [])
            stores(search.state?.openAtStore ?? [])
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
