import SwiftUI

/// The ranges that count as your size, the weights, what the outcomes suggest, and how it changed.
struct FitView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var state: FitState?
    @State private var isEditing = false

    var body: some View {
        Page {
            Headline("Trial ranges")
            Quiet("A size is judged against these ranges. They are yours to change, and every change can be taken back.")
            if let state {
                suggestions(state.suggestions)
                ranges("Fabric that barely stretches", state.current.settings["bands"]["low"])
                ranges("Fabric that stretches moderately", state.current.settings["bands"]["medium"])
                Button("Change the ranges") { isEditing = true }.buttonStyle(.lineButton).accessibilityIdentifier("fit.edit")
                weights(state.current.settings["weights"])
                history(state.current)
            } else if runner.problem == nil {
                Loading("Opening the ranges")
            }
            Problem(runner.problem)
            if state == nil, runner.problem != nil { Button("Try again") { Task { await load() } }.buttonStyle(.quietButton) }
        }
        .task { await load() }
        .sheet(isPresented: $isEditing) {
            if let state { FitEditor(current: state.current, unit: model.unit) { Task { await load() } } }
        }
    }

    @ViewBuilder private func suggestions(_ items: [Suggestion]) -> some View {
        ForEach(items) { item in
            VStack(alignment: .leading, spacing: 8) {
                Hairline()
                Text("Change \(item.label.lowercased()) to \(Measure.range(item.after.min, item.after.max, model.unit))?").font(.body.weight(.medium))
                Quiet("Now \(Measure.range(item.before.min, item.before.max, model.unit)), for fabric that \(item.fabric.words.lowercased()).")
                Text(item.reason).font(.subheadline)
                Wrap(spacing: 24) {
                    Button("Accept") { decide(item, accept: true) }.buttonStyle(.quietButton)
                    Button("Dismiss") { decide(item, accept: false) }.buttonStyle(.quietButton)
                }
                .disabled(runner.isBusy)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func ranges(_ title: String, _ bands: JSONValue) -> some View {
        Fold(title, isOpen: true) {
            if bands == .null { Text("No ranges are set for this fabric.") }
            ForEach(ScoredField.all.filter { bands[$0.key] != .null }, id: \.key) { field in
                Fact(field.label, Measure.range(bands[field.key]["min"].asNumber ?? 0, bands[field.key]["max"].asNumber ?? 0, model.unit))
            }
        }
    }

    private func weights(_ weights: JSONValue) -> some View {
        Fold("How much each part counts") {
            ForEach(ScoredField.all, id: \.key) { field in Fact(field.label, Measure.plain(weights[field.key].asNumber ?? 0)) }
        }
    }

    private func history(_ current: FitSettings) -> some View {
        Fold("History") {
            ForEach(current.history, id: \.self) { step in
                Fact("Version \(step.version), \(Moment.day(step.createdAt))", step.reason.isEmpty ? "No reason given" : step.reason)
            }
            if current.parent != nil { Button("Undo the last change") { undo() }.buttonStyle(.lineButton).disabled(runner.isBusy) }
        }
    }

    private func load() async {
        await runner.run { state = try await model.client.send(API.fit()) }
    }
    private func decide(_ item: Suggestion, accept: Bool) {
        Task { await runner.run { state = try await model.client.send(API.decide(suggestion: item.id, accept: accept)) } }
    }
    private func undo() {
        Task {
            await runner.run {
                _ = try await model.client.send(API.undoFit())
                state = try await model.client.send(API.fit())
            }
        }
    }
}

enum ScoredField {
    static let all: [(key: String, label: String)] = [
        ("shoulder", "Shoulder"), ("chest", "Chest"), ("waist", "Midsection"), ("hem", "Hem"), ("frontLength", "Front length"), ("sleeveLength", "Sleeve length"),
        ("sleeveOpening", "Sleeve opening"), ("collar", "Collar"),
    ]
}

/// Both ends of every range. A fabric needs all of them, so an unfinished set is not sent.
private struct FitEditor: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var fabric = "low"
    @State private var typed: [String: String] = [:]
    @State private var reason = ""
    let current: FitSettings
    let unit: LengthUnit
    let done: () -> Void

    var body: some View {
        SheetPage(title: "Change the ranges", button: "Save the ranges", runner: runner, finish: save) {
            Choice(label: "Fabric", value: $fabric, options: [(value: "low", words: "Barely stretches"), (value: "medium", words: "Stretches moderately")])
            ForEach(ScoredField.all, id: \.key) { field in
                TextLine("\(field.label), from, \(unit.rawValue)", text: text("\(field.key).min"), keyboard: .decimalPad)
                TextLine("\(field.label), to, \(unit.rawValue)", text: text("\(field.key).max"), keyboard: .decimalPad)
            }
            TextLine("Why", text: $reason, hint: "The last two tees were too long", lines: 1...4)
        }
        .onAppear { fill() }
        .onChange(of: fabric) { fill() }
    }

    private func before(_ field: String, _ end: String) -> Double? { current.settings["bands"][fabric][field][end].asNumber }
    private func fill() {
        typed = [:]
        for field in ScoredField.all {
            for end in ["min", "max"] { typed["\(field.key).\(end)"] = before(field.key, end).map { Measure.number($0, unit) } ?? "" }
        }
    }
    private func text(_ key: String) -> Binding<String> {
        Binding { typed[key] ?? "" } set: { typed[key] = $0 }
    }

    private func value(_ field: String, _ end: String) -> Double? {
        let text = (typed["\(field).\(end)"] ?? "").trimmingCharacters(in: .whitespaces)
        if let known = before(field, end), Measure.number(known, unit) == text { return known }
        return Measure.typed(text).map { Measure.cm($0, unit) }
    }

    private func save() {
        var bands: JSONValue = [:]
        for field in ScoredField.all {
            guard let low = value(field.key, "min"), let high = value(field.key, "max") else {
                runner.problem = "\(field.label) needs a number at both ends."
                return
            }
            guard high >= low else {
                runner.problem = "\(field.label) runs backwards. The second number must not be below the first."
                return
            }
            bands[field.key] = ["min": .number(low), "max": .number(high)]
        }
        var settings = current.settings
        settings["bands"][fabric] = bands
        Task {
            await runner.change(["settings": settings, "reason": .string(reason)], version: current.version) {
                try await model.client.send(API.put(fit: $0))
            } done: { _ in
                done()
                dismiss()
            }
        }
    }
}
