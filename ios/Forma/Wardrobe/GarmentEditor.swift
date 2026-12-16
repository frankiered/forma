import SwiftUI

/// Adds a piece, or changes one. Untouched numbers keep their full precision and where they came from.
struct GarmentEditor: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var draft: Draft
    @State private var typed: [String: String] = [:]
    @State private var hasFilled = false
    let garment: Garment?
    let done: (Garment) -> Void

    init(garment: Garment?, done: @escaping (Garment) -> Void) {
        self.garment = garment
        self.done = done
        _draft = State(initialValue: Draft(garment))
    }

    var body: some View {
        SheetPage(title: garment == nil ? "Add a piece" : "Edit this piece", button: "Save", runner: runner, canFinish: !draft.name.isEmpty, finish: save) {
            TextLine("Name", text: $draft.name, hint: "White heavy tee")
            TextLine("Brand", text: $draft.brand)
            TextLine("Size on the label", text: $draft.labelSize)
            TextLine("Color", text: $draft.colour)
            Choice(label: "Kind", value: $draft.category, options: options(\GarmentCategory.words))
            Switch(label: "Compare other pieces with this one", isOn: $draft.isReference)
            measurements
            Fold("Fabric and shape") {
                TextLine("Fabric", text: $draft.composition, hint: "100% cotton")
                Choice(label: "Stretch", value: $draft.stretch, options: options(\Stretch.words))
                Choice(label: "Hem", value: $draft.hem, options: options(\Hem.words))
                Choice(label: "Cut", value: $draft.cut, options: options(\Cut.words))
                TextLine("Washed or new", text: $draft.washState, hint: "Washed twice")
                TextLine("Product number", text: $draft.reference)
            }
            Fold("How it fits") {
                RatingFields(ratings: $draft.feedback)
                TextLine("Overall, out of 10", text: $draft.overall, keyboard: .decimalPad)
            }
            TextLine("Notes", text: $draft.notes, lines: 3...8)
        }
        .onAppear {
            guard !hasFilled else { return }
            hasFilled = true
            for number in garment?.measurements ?? [] { typed[number.field] = Measure.number(number.cm, model.unit) }
        }
    }

    private var measurements: some View {
        Fold("Measurements, \(model.unit.words.lowercased())", isOpen: garment == nil) {
            Quiet("Lay the piece flat and do not stretch it. Leave out what you did not measure.")
            ForEach(draft.category.fields) { field in
                TextLine(field.label, text: text(field.key), help: field.how, keyboard: .decimalPad)
            }
        }
    }

    private func text(_ field: String) -> Binding<String> {
        Binding { typed[field] ?? "" } set: { typed[field] = $0 }
    }

    private func save() {
        do {
            var fields = try draft.fields()
            fields["measurements"] = .object(try numbers())
            send(fields)
        } catch {
            runner.problem = error.words
        }
    }

    private func send(_ fields: [String: JSONValue]) {
        Task {
            if let garment {
                await runner.change(fields, version: garment.version) {
                    try await model.client.send(API.change(garment: garment.id, $0))
                } done: {
                    done($0)
                    dismiss()
                }
            } else {
                let isSaved = await runner.run { done(try await model.client.send(API.add(garment: .object(fields)))) }
                if isSaved { dismiss() }
            }
        }
    }

    private func numbers() throws -> [String: JSONValue] {
        var numbers: [String: JSONValue] = [:]
        for (field, words) in typed {
            let text = words.trimmingCharacters(in: .whitespaces)
            guard !text.isEmpty else { continue }
            if let before = garment?.measurements.first(where: { $0.field == field }), Measure.number(before.cm, model.unit) == text {
                numbers[field] = [
                    "originalValue": .number(before.originalValue), "originalUnit": .string(before.originalUnit.rawValue), "method": .string(before.method.rawValue),
                    "landmark": .string(before.landmark.rawValue), "reliability": .string(before.reliability.rawValue), "washState": .string(before.washState), "source": .string(before.source),
                ]
            } else if let value = Measure.typed(text) {
                numbers[field] = ["originalValue": .number(value), "originalUnit": .string(model.unit.rawValue)]
            } else {
                throw APIError(code: .invalid, message: "\"\(text)\" is not a length.")
            }
        }
        return numbers
    }
}

private struct Draft {
    var name = ""
    var brand = ""
    var reference = ""
    var labelSize = ""
    var colour = ""
    var category = GarmentCategory.tshirt
    var composition = ""
    var stretch = Stretch.unknown
    var hem = Hem.unknown
    var cut = Cut.standard
    var washState = ""
    var isReference = true
    var feedback: [String: Int] = [:]
    var overall = ""
    var notes = ""

    init(_ garment: Garment?) {
        guard let garment else { return }
        name = garment.name
        brand = garment.brand
        reference = garment.reference
        labelSize = garment.labelSize
        colour = garment.colour
        category = garment.category
        composition = garment.composition
        stretch = garment.stretch
        hem = garment.hemType
        cut = garment.cut
        washState = garment.washState
        isReference = garment.isReference
        feedback = garment.feedback
        overall = garment.overall.map { Measure.plain($0) } ?? ""
        notes = garment.notes
    }

    func fields() throws -> [String: JSONValue] {
        var felt = Felt()
        felt.overall = overall
        let mark = try felt.fields()["overall"] ?? .null
        return [
            "name": .string(name.trimmingCharacters(in: .whitespaces)), "brand": .string(brand), "reference": .string(reference), "labelSize": .string(labelSize),
            "category": .string(category.rawValue), "colour": .string(colour), "composition": .string(composition), "stretch": .string(stretch.rawValue), "cut": .string(cut.rawValue),
            "hemType": .string(hem.rawValue), "washState": .string(washState), "isReference": .bool(isReference), "overall": mark, "feedback": .ratings(feedback), "notes": .string(notes),
        ]
    }
}
