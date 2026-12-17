import SwiftUI

/// Dated measurements. A new one keeps the older ones.
struct BodiesView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var bodies: [BodySnapshot] = []
    @State private var hasLoaded = false
    @State private var editing: Editing?
    @State private var removing: BodySnapshot?

    private struct Editing: Identifiable {
        let id = UUID()
        let start: BodySnapshot?
        let isNew: Bool
    }

    var body: some View {
        Page {
            Headline("Body", size: .page)
            Quiet("Measurements never leave \(AppInfo.name). No shop, search service or assistant gets them.")
            if bodies.isEmpty { if hasLoaded { Notice("No measurements yet.") } else { Loading("Opening your measurements") } }
            ForEach(bodies) { snapshot in section(snapshot) }
            Button("Add new measurements") { editing = Editing(start: bodies.first, isNew: true) }.buttonStyle(.inkButton).accessibilityIdentifier("body.add")
            Problem(runner.problem)
        }
        .task { await load() }
        .refreshable { await load() }
        .sheet(item: $editing) { editing in
            BodyEditor(snapshot: editing.start, isNew: editing.isNew, unit: model.unit) { Task { await load() } }
        }
        .alert("Remove these measurements?", isPresented: isRemoving, presenting: removing) { snapshot in
            Button("Remove", role: .destructive) { remove(snapshot) }
            Button("Keep them", role: .cancel) {}
        }
    }

    private var isRemoving: Binding<Bool> {
        Binding { removing != nil } set: { if !$0 { removing = nil } }
    }

    private func section(_ snapshot: BodySnapshot) -> some View {
        let values = snapshot.data.values.compactMapValues { $0 }.sorted { $0.key < $1.key }
        let title = "\(snapshot.label), \(Moment.day(snapshot.measuredOn))"
        return Fold(title, isOpen: snapshot.id == bodies.first?.id) {
            ForEach(values, id: \.key) { Fact(Words.spoken($0.key), Measure.length($0.value, model.unit)) }
            ForEach(snapshot.data.pairs.sorted { $0.key < $1.key }, id: \.key) { name, pair in
                if pair.left != nil || pair.right != nil {
                    Fact(Words.spoken(name), "Left \(side(pair.left)), right \(side(pair.right))")
                }
            }
            if !snapshot.data.unknown.isEmpty { Quiet("Still to measure: \(snapshot.data.unknown.joined(separator: ", ")).") }
            if !snapshot.notes.isEmpty { Text(snapshot.notes).fixedSize(horizontal: false, vertical: true) }
            Wrap(spacing: 24) {
                Button("Edit") { editing = Editing(start: snapshot, isNew: false) }.buttonStyle(.quietButton)
                Button("Remove") { removing = snapshot }.buttonStyle(.quietButton)
            }
        }
    }

    private func side(_ cm: Double?) -> String { Measure.length(cm, model.unit, orElse: "not measured") }

    private func load() async {
        await runner.run { bodies = try await model.client.send(API.bodies()).items }
        hasLoaded = true
    }

    private func remove(_ snapshot: BodySnapshot) {
        Task {
            await runner.run {
                _ = try await model.client.send(API.remove(body: snapshot.id))
                bodies.removeAll { $0.id == snapshot.id }
            }
        }
    }
}

/// Empty means unknown, never zero.
private struct BodyEditor: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var label: String
    @State private var day: Date
    @State private var isDayKnown: Bool
    @State private var context: [String: String]
    @State private var values: [String: String]
    @State private var lefts: [String: String]
    @State private var rights: [String: String]
    @State private var unknown: String
    @State private var notes: String
    let snapshot: BodySnapshot?
    let isNew: Bool
    let unit: LengthUnit
    let done: () -> Void

    private static let knownValues = [
        "neck", "upperChest", "fullChest", "underChest", "naturalWaist", "navel", "trouserWaist", "highHip", "seat", "shoulderCircumference", "shoulderWidthAnatomical", "acrossBack", "acrossFront",
        "sleeve", "thigh", "inseam",
    ]
    private static let knownPairs = ["bicepsRelaxed", "bicepsFlexed", "forearms", "wrists", "elbows"]
    private static let knownContext: [(key: String, label: String)] = [
        ("heightCm", "Height, cm"), ("weightLb", "Weight, lb"), ("bodyFatPct", "Body fat, %"), ("ageAtIntake", "Age when measured"), ("handedness", "Handedness"),
    ]

    init(snapshot: BodySnapshot?, isNew: Bool, unit: LengthUnit, done: @escaping () -> Void) {
        self.snapshot = snapshot
        self.isNew = isNew
        self.unit = unit
        self.done = done
        let data = snapshot?.data ?? .blank
        _label = State(initialValue: isNew ? "Measurements" : snapshot?.label ?? "Measurements")
        _day = State(initialValue: isNew ? .now : Day.date(snapshot?.measuredOn) ?? .now)
        _isDayKnown = State(initialValue: isNew || snapshot?.measuredOn != nil)
        _context = State(initialValue: data.context.mapValues { $0 == .null ? "" : $0.shown })
        _values = State(initialValue: data.values.mapValues { $0.map { Measure.number($0, unit) } ?? "" })
        _lefts = State(initialValue: data.pairs.mapValues { $0.left.map { Measure.number($0, unit) } ?? "" })
        _rights = State(initialValue: data.pairs.mapValues { $0.right.map { Measure.number($0, unit) } ?? "" })
        _unknown = State(initialValue: data.unknown.joined(separator: "\n"))
        _notes = State(initialValue: isNew ? "" : snapshot?.notes ?? "")
    }

    var body: some View {
        SheetPage(title: isNew ? "New measurements" : "Edit measurements", button: "Save", runner: runner, canFinish: !label.isEmpty, finish: save) {
            TextLine("Name", text: $label)
            Switch(label: "The date is known", isOn: $isDayKnown)
            if isDayKnown { DayField(label: "Measured on", day: $day) }
            ForEach(Self.knownContext, id: \.key) { TextLine($0.label, text: text($context, $0.key)) }
            Headline("Around and across the body, \(unit.rawValue)", size: .part)
            ForEach(names(Self.knownValues, values), id: \.self) {
                TextLine(Words.spoken($0), text: text($values, $0), hint: "Unknown", keyboard: .decimalPad)
            }
            Headline("Left and right, \(unit.rawValue)", size: .part)
            ForEach(names(Self.knownPairs, lefts), id: \.self) { name in
                TextLine("\(Words.spoken(name)), left", text: text($lefts, name), hint: "Unknown", keyboard: .decimalPad)
                TextLine("\(Words.spoken(name)), right", text: text($rights, name), hint: "Unknown", keyboard: .decimalPad)
            }
            TextLine("Still to measure", text: $unknown, help: "One on each line.", lines: 2...8)
            TextLine("Notes", text: $notes, lines: 2...8)
        }
    }

    private func names(_ known: [String], _ extra: [String: String]) -> [String] {
        known + extra.keys.filter { !known.contains($0) }.sorted()
    }
    private func text(_ fields: Binding<[String: String]>, _ key: String) -> Binding<String> {
        Binding { fields.wrappedValue[key] ?? "" } set: { fields.wrappedValue[key] = $0 }
    }

    private func save() {
        do {
            let fields: [String: JSONValue] = [
                "label": .string(label), "measuredOn": .optional(isDayKnown ? Day.text(day) : nil), "notes": .string(notes),
                "data": ["context": contextFields, "values": .object(try lengths()), "pairs": .object(try pairs()), "unknown": .strings(lines)],
            ]
            send(fields)
        } catch {
            runner.problem = error.words
        }
    }

    private func send(_ fields: [String: JSONValue]) {
        Task {
            if let snapshot, !isNew {
                await runner.change(fields, version: snapshot.version) {
                    try await model.client.send(API.change(body: snapshot.id, $0))
                } done: { _ in
                    done()
                    dismiss()
                }
            } else {
                let isSaved = await runner.run { _ = try await model.client.send(API.add(body: .object(fields))) }
                if isSaved {
                    done()
                    dismiss()
                }
            }
        }
    }

    private var lines: [String] { unknown.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }

    private var contextFields: JSONValue {
        .object(context.mapValues { (words: String) -> JSONValue in
            let text = words.trimmingCharacters(in: .whitespaces)
            if text.isEmpty { return .null }
            return Double(text).map { JSONValue.number($0) } ?? JSONValue.string(text)
        })
    }

    /// An untouched number keeps its full precision.
    private func length(_ typed: String?, before: Double?) throws -> JSONValue {
        let text = (typed ?? "").trimmingCharacters(in: .whitespaces)
        if text.isEmpty { return .null }
        if let before, Measure.number(before, unit) == text { return .number(before) }
        guard let value = Measure.typed(text) else { throw APIError(code: .invalid, message: "\"\(text)\" is not a length.") }
        return .number(Measure.cm(value, unit))
    }
    private func lengths() throws -> [String: JSONValue] {
        var fields: [String: JSONValue] = [:]
        for name in names(Self.knownValues, values) { fields[name] = try length(values[name], before: snapshot?.data.values[name] ?? nil) }
        return fields
    }
    private func pairs() throws -> [String: JSONValue] {
        var fields: [String: JSONValue] = [:]
        for name in names(Self.knownPairs, lefts) {
            let before = snapshot?.data.pairs[name]
            fields[name] = ["left": try length(lefts[name], before: before?.left), "right": try length(rights[name], before: before?.right)]
        }
        return fields
    }
}
