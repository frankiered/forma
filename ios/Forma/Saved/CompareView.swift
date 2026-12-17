import SwiftUI

struct ComparedPair: Identifiable {
    let a: SavedItem
    let b: SavedItem
    var id: String { "\(a.id) \(b.id)" }
}

/// Full screen: two pictures, one sentence, then the rows that differ first.
struct CompareView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var comparison: Comparison?
    let pair: ComparedPair

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button("Close") { dismiss() }.buttonStyle(.quietButton).accessibilityIdentifier("compare.close")
            }
            .padding(.horizontal, 20)
            Page {
                Beside(spacing: 12) {
                    side(pair.a)
                    side(pair.b)
                }
                if let comparison { result(comparison) } else if runner.isBusy { Loading("Comparing the two") }
                Problem(runner.problem)
                if comparison == nil, !runner.isBusy { Button("Try again") { Task { await load() } }.buttonStyle(.quietButton) }
            }
        }
        .background(Color.paper.ignoresSafeArea())
        .task { await load() }
    }

    private func side(_ item: SavedItem) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Photograph(address: item.product.imageUrl, description: item.product.title)
            Text(item.product.title).font(.subheadline.weight(.medium)).fixedSize(horizontal: false, vertical: true)
            Quiet("\(item.size), \(item.offer.map { Words.money($0.price, $0.currency) } ?? "price not confirmed")")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func result(_ comparison: Comparison) -> some View {
        Headline(comparison.why, size: .verdict)
        verdict(comparison.a)
        verdict(comparison.b)
        VStack(alignment: .leading, spacing: 0) {
            ForEach(sorted(comparison.rows)) { row in
                Hairline()
                VStack(alignment: .leading, spacing: 4) {
                    Text(row.label).font(.body.weight(.medium))
                    Fact(name(comparison.a, comparison.b), Measure.length(row.aCm, model.unit))
                    Fact(name(comparison.b, comparison.a), Measure.length(row.bCm, model.unit))
                    if let owned = comparison.owned, let cm = row.ownedCm { Fact("Your \(owned.label)", Measure.length(cm, model.unit)) }
                    Quiet(difference(row))
                }
                .padding(.vertical, 12)
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func verdict(_ side: ComparisonSide) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("\(side.product.title) in \(side.size): \(side.analysis.verdictText)").font(.body.weight(.medium)).foregroundStyle(side.analysis.verdict.color(side.analysis.likelihood))
            if !side.analysis.compromise.isEmpty { Text(side.analysis.compromise).font(.subheadline) }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    /// Two sizes of one product are told apart by size, two products by name.
    private func name(_ side: ComparisonSide, _ other: ComparisonSide) -> String {
        side.product.id == other.product.id ? "Size \(side.size)" : side.product.title
    }

    private func sorted(_ rows: [ComparisonRow]) -> [ComparisonRow] {
        rows.sorted { abs($0.differenceCm ?? 0) > abs($1.differenceCm ?? 0) }
    }
    private func difference(_ row: ComparisonRow) -> String {
        guard row.comparable else { return "Taken between different points, so no difference is given." }
        guard let cm = row.differenceCm else { return "One of the two is not published." }
        return abs(cm) < 0.05 ? "The same" : "\(Measure.length(abs(cm), model.unit)) apart"
    }

    private func load() async {
        await runner.run { comparison = try await model.client.send(API.compare(pair.a, pair.b)) }
    }
}
