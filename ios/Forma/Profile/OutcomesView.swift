import SwiftUI

/// What was ordered, kept and sent back, and whether the advice was right.
struct OutcomesView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var list: OutcomeList?
    @State private var isAdding = false

    var body: some View {
        Page {
            Headline("Outcomes")
            Button("Add an outcome") { isAdding = true }.buttonStyle(.inkButton).accessibilityIdentifier("outcomes.add")
            if let list {
                if list.items.isEmpty { Notice("Nothing is logged yet.", detail: "Say what you ordered, kept or returned. The ranges learn from it.") }
                report(list.report)
                ForEach(list.items) { outcome in
                    OutcomeRow(outcome: outcome, isBusy: runner.isBusy, remove: { remove(outcome) }, keep: { addToWardrobe(outcome) })
                }
            } else if runner.problem == nil {
                Loading("Opening the log")
            }
            Problem(runner.problem)
            if list == nil, runner.problem != nil { Button("Try again") { Task { await load() } }.buttonStyle(.quietButton) }
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $isAdding) { OutcomeSheet { Task { await load() } } }
    }

    @ViewBuilder private func report(_ report: OutcomeReport) -> some View {
        if report.regionsChecked > 0 {
            Text("The advice was right about \(report.regionsAgreed) of \(report.regionsChecked) parts you rated.").fixedSize(horizontal: false, vertical: true)
        }
        ForEach(report.byVerdict, id: \.self) { count in
            if count.tees > 0 { Fact(count.verdict.words, "\(count.kept) kept, \(count.returned) returned") }
        }
    }

    private func load() async {
        await runner.run { list = try await model.client.send(API.outcomes()) }
    }
    private func remove(_ outcome: Outcome) {
        Task {
            await runner.run {
                _ = try await model.client.send(API.remove(outcome: outcome.id))
                list = try await model.client.send(API.outcomes())
            }
        }
    }
    private func addToWardrobe(_ outcome: Outcome) {
        Task {
            var garment: Garment?
            await runner.run {
                garment = try await model.client.send(API.wardrobe(outcome: outcome.id))
                list = try await model.client.send(API.outcomes())
            }
            if let garment { model.open(.garment(garment.id)) }
        }
    }
}

private struct OutcomeRow: View {
    let outcome: Outcome
    let isBusy: Bool
    let remove: () -> Void
    let keep: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Hairline()
            Text(outcome.productTitle).font(.body.weight(.medium)).fixedSize(horizontal: false, vertical: true)
            Quiet("\(outcome.decision.words) \(Moment.day(outcome.happenedOn)), \([outcome.size, outcome.colour].filter { !$0.isEmpty }.joined(separator: ", "))")
            if let verdict = outcome.verdict { Quiet("The advice was: \(verdict.words.lowercased()).") }
            ForEach(outcome.review, id: \.self) { part in
                Quiet("\(part.label): \(part.agrees ? "as predicted" : "not as predicted"), \(Region.feel(part.region, Int(part.felt.rounded())).lowercased())")
            }
            if !outcome.notes.isEmpty { Quiet(outcome.notes) }
            Wrap(spacing: 24) {
                if outcome.decision == .kept, outcome.garmentId == nil { Button("Add to wardrobe", action: keep).buttonStyle(.quietButton) }
                Button("Remove", action: remove).buttonStyle(.quietButton)
            }
            .disabled(isBusy)
        }
    }
}

private struct OutcomeSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var products: [ProductSummary] = []
    @State private var product = ""
    @State private var size = ""
    @State private var colour = ""
    @State private var decision = Decision.kept
    @State private var day = Date.now
    @State private var felt = Felt()
    let done: () -> Void

    var body: some View {
        SheetPage(title: "Add an outcome", button: "Save to the log", runner: runner, canFinish: !product.isEmpty && !size.isEmpty, finish: save) {
            Choice(label: "Which piece?", value: $product, options: choices)
            TextLine("Size", text: $size)
            TextLine("Color", text: $colour)
            Choice(label: "What happened?", value: $decision, options: options(\Decision.words))
            DayField(label: "When", day: $day)
            if decision != .ordered { FeltFields(felt: $felt) }
        }
        .task {
            if let found = try? await model.client.send(API.products()) { products = found.items }
        }
        .onChange(of: product) { _, id in
            let saved = model.saved.items.first { $0.product.id == id }
            size = saved?.size ?? products.first { $0.id == id }?.closestSize ?? ""
            colour = saved?.colour ?? ""
        }
    }

    private var choices: [(value: String, words: String)] {
        var list: [(value: String, words: String)] = [(value: "", words: "Choose")]
        for piece in products { list.append((value: piece.id, words: piece.title)) }
        return list
    }

    private func save() {
        Task {
            let isSaved = await runner.run {
                var fields = try felt.fields()
                fields["productId"] = .string(product)
                fields["size"] = .string(size)
                fields["colour"] = .string(colour)
                fields["decision"] = .string(decision.rawValue)
                fields["happenedOn"] = .string(Day.text(day))
                _ = try await model.client.send(API.add(outcome: .object(fields)))
            }
            if isSaved {
                done()
                dismiss()
            }
        }
    }
}
