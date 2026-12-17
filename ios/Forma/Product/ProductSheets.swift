import SwiftUI

enum ProductSheet: String, Identifiable {
    case numbers, chart, details
    var id: String { rawValue }
}

struct ProductSheetView: View {
    let sheet: ProductSheet
    let page: ProductModel
    let product: Product

    var body: some View {
        switch sheet {
        case .numbers: NumbersSheet(page: page, product: product)
        case .chart: ChartSheet(page: page, product: product)
        case .details: DetailsSheet(page: page, product: product)
        }
    }
}

/// Your own numbers for one size. An emptied field removes your number and brings the shop's back.
private struct NumbersSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var size = ""
    @State private var typed: [String: String] = [:]
    @State private var loops: Set<String> = []
    let page: ProductModel
    let product: Product

    var body: some View {
        SheetPage(title: "Your numbers", button: "Save the numbers", runner: runner, canFinish: !size.isEmpty, finish: save) {
            if product.sizes.isEmpty {
                TextLine("Size", text: $size)
            } else {
                Choice(label: "Size", value: $size, options: product.sizes.map { (value: $0, words: $0) })
            }
            ForEach(disagreements, id: \.self) { choice($0) }
            ForEach(product.measurable) { field in
                VStack(alignment: .leading, spacing: 4) {
                    TextLine("\(field.label), \(model.unit.rawValue)", text: text(field.key), hint: published(field.key), help: field.how, keyboard: .decimalPad)
                    if field.loop, !(typed[field.key] ?? "").isEmpty {
                        Switch(label: "This number runs all the way around", isOn: loop(field.key))
                    }
                }
            }
        }
        .onAppear {
            if size.isEmpty { size = page.size }
            fill()
        }
        .onChange(of: size) { fill() }
    }

    private func own(_ field: String) -> ProductMeasurement? {
        product.measurements.first { $0.size == size && $0.field == field && $0.origin == "manual" }
    }
    private func published(_ field: String) -> String {
        let shop = product.measurements.first { $0.size == size && $0.field == field && $0.origin != "manual" }
        return shop.map { "The shop says \(Measure.number($0.cm, model.unit))" } ?? "Not published"
    }
    private func fill() {
        loops = []
        typed = [:]
        for field in product.measurable {
            if let number = own(field.key) { typed[field.key] = Measure.number(number.cm, model.unit) }
        }
    }

    private func text(_ field: String) -> Binding<String> {
        Binding { typed[field] ?? "" } set: { typed[field] = $0 }
    }
    private func loop(_ field: String) -> Binding<Bool> {
        Binding { loops.contains(field) } set: { isOn in
            if isOn { loops.insert(field) } else { loops.remove(field) }
        }
    }

    // Two sources that disagree ---------------------------------------------------------

    private var disagreements: [Disagreement] { product.disagreements.filter { $0.size == size && !$0.settled } }

    private func choice(_ disagreement: Disagreement) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("The sources disagree about the \(disagreement.label.lowercased()). Which one is right?").foregroundStyle(.ochre)
            ForEach(product.measurements.filter { disagreement.optionIds.contains($0.id) }) { option in
                Button("\(Measure.length(option.cm, model.unit)), \(option.reliability.words.lowercased())") { choose(option) }.buttonStyle(.lineButton)
            }
        }
    }
    private func choose(_ option: ProductMeasurement) {
        Task {
            await runner.change(["chooseMeasurementId": .string(option.id)], version: page.product?.version ?? product.version) {
                try await model.client.send(API.change(product: product.id, $0))
            } done: { page.show($0) }
        }
    }

    // Saving ----------------------------------------------------------------------------

    private func save() {
        var rows: [JSONValue] = []
        for field in product.measurable {
            let text = (typed[field.key] ?? "").trimmingCharacters(in: .whitespaces)
            let before = own(field.key).map { Measure.number($0.cm, model.unit) } ?? ""
            guard text != before else { continue }
            let value = Measure.typed(text)
            if !text.isEmpty, value == nil {
                runner.problem = "\"\(text)\" is not a length."
                return
            }
            rows.append([
                "size": .string(size), "field": .string(field.key), "value": .optional(value), "unit": .string(model.unit.rawValue), "loop": .bool(loops.contains(field.key)),
                "reliability": "manual", "origin": "manual",
            ])
        }
        guard !rows.isEmpty else { return dismiss() }
        Task {
            let isSaved = await runner.run { page.show(try await model.client.send(API.put(measurements: rows, on: product.id))) }
            if isSaved { dismiss() }
        }
    }
}

/// A size chart copied from anywhere. It is read first, then the person decides.
private struct ChartSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var text = ""
    @State private var unit = ""
    @State private var kind = ""
    @State private var size = ""
    @State private var chart: ChartResult?
    let page: ProductModel
    let product: Product

    private var isReady: Bool { chart.map { $0.questions.isEmpty && !($0.measurements.isEmpty && $0.bodyRanges.isEmpty) } ?? false }

    var body: some View {
        SheetPage(title: "Paste a size chart", button: isReady ? "Add these numbers" : "Read the chart", runner: runner, canFinish: !text.isEmpty, finish: next) {
            TextLine("Chart", text: $text, hint: "Size  Chest  Length\nM  52  70", help: "Copy the whole table, with its headings.", lines: 5...14)
                .onChange(of: text) { chart = nil }
            if let chart {
                questions(chart.questions)
                found(chart)
            }
        }
    }

    @ViewBuilder private func questions(_ asked: [String]) -> some View {
        if asked.contains("unit") || !unit.isEmpty {
            Choice(label: "Which unit is it in?", value: $unit, options: [(value: "", words: "Not chosen"), (value: "cm", words: "Centimeters"), (value: "in", words: "Inches")])
        }
        if asked.contains("kind") || !kind.isEmpty {
            Choice(label: "What was measured?", value: $kind, options: [
                (value: "", words: "Not chosen"), (value: "garment_flat", words: "The tee laid flat"), (value: "garment_loop", words: "All the way around the tee"),
                (value: "body", words: "The body it is meant to fit"),
            ])
        }
        if asked.contains("size") || !size.isEmpty { TextLine("Which size is this?", text: $size) }
        if !asked.isEmpty { Quiet("Answer, then read the chart again.") }
    }

    @ViewBuilder private func found(_ chart: ChartResult) -> some View {
        ForEach(chart.measurements, id: \.self) { Fact("\($0.size), \($0.label)", Measure.length($0.cm, model.unit)) }
        ForEach(chart.bodyRanges, id: \.self) {
            Fact("\($0.size), for a \($0.measure) of", Measure.range($0.minCm, $0.maxCm, model.unit))
        }
        ForEach(chart.leftOut, id: \.self) { Quiet("\($0.what): \($0.why)") }
    }

    private func next() {
        Task {
            if isReady, let chart { await add(chart) } else { await read() }
        }
    }

    private func read() async {
        var options: [String: JSONValue] = ["knownSizes": .strings(product.sizes), "category": .string(product.category.rawValue)]
        if !unit.isEmpty { options["unit"] = .string(unit) }
        if !kind.isEmpty { options["kind"] = .string(kind) }
        if !size.isEmpty { options["size"] = .string(size) }
        await runner.run {
            let answer = try await model.client.send(API.readChart(text, options: .object(options)))
            chart = answer
            if answer.questions.isEmpty, answer.measurements.isEmpty, answer.bodyRanges.isEmpty {
                throw APIError(code: .invalid, message: "No sizes were found in that text. Copy the table with its headings.")
            }
        }
    }

    private func add(_ chart: ChartResult) async {
        let rows = chart.measurements.map(\.row)
        let isSaved = await runner.run {
            if !rows.isEmpty { page.show(try await model.client.send(API.put(measurements: rows, on: product.id))) }
            if !chart.bodyRanges.isEmpty {
                let ranges = try chart.bodyRanges.map { try JSONValue(encoding: $0) }
                page.show(try await model.client.send(API.put(bodyRanges: ranges, on: product.id)))
            }
        }
        if isSaved { dismiss() }
    }
}

extension ChartNumber {
    /// The number as it was printed, with how it was taken, so the service does the halving.
    var row: JSONValue {
        [
            "size": .string(size), "field": .string(field), "value": .number(originalValue), "unit": .string(originalUnit.rawValue),
            "loop": .bool(method == .circumferenceHalved), "method": .string(method.rawValue), "landmark": .string(landmark.rawValue),
            "reliability": "manual", "origin": "paste", "excerpt": .string(String(excerpt.prefix(300))),
        ]
    }
}

/// Corrections to what the page said. They stay when the page is read again.
private struct DetailsSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var title: String
    @State private var brand: String
    @State private var composition: String
    @State private var stretch: Stretch
    @State private var hem: Hem
    @State private var cut: Cut
    @State private var category: GarmentCategory
    @State private var notes: String
    let page: ProductModel
    let product: Product

    init(page: ProductModel, product: Product) {
        self.page = page
        self.product = product
        _title = State(initialValue: product.title)
        _brand = State(initialValue: product.brand)
        _composition = State(initialValue: product.composition)
        _stretch = State(initialValue: product.stretch)
        _hem = State(initialValue: product.hemType)
        _cut = State(initialValue: product.cut)
        _category = State(initialValue: product.category)
        _notes = State(initialValue: product.notes)
    }

    var body: some View {
        SheetPage(title: "Correct the description", button: "Save the corrections", runner: runner, canFinish: !title.isEmpty, finish: save) {
            TextLine("Name", text: $title)
            TextLine("Brand", text: $brand)
            TextLine("Fabric", text: $composition, hint: "95% cotton, 5% elastane")
            Choice(label: "Stretch", value: $stretch, options: options(\Stretch.words))
            Choice(label: "Hem", value: $hem, options: options(\Hem.words))
            Choice(label: "Cut", value: $cut, options: options(\Cut.words))
            Choice(label: "Kind", value: $category, options: options(\GarmentCategory.words))
            TextLine("Notes", text: $notes, lines: 3...8)
        }
    }

    /// Only what was changed is sent, so the rest can still follow the shop's page.
    private func save() {
        var fields: [String: JSONValue] = [:]
        if title != product.title { fields["title"] = .string(title) }
        if brand != product.brand { fields["brand"] = .string(brand) }
        if composition != product.composition { fields["composition"] = .string(composition) }
        if stretch != product.stretch { fields["stretch"] = .string(stretch.rawValue) }
        if hem != product.hemType { fields["hemType"] = .string(hem.rawValue) }
        if cut != product.cut { fields["cut"] = .string(cut.rawValue) }
        if category != product.category { fields["category"] = .string(category.rawValue) }
        if notes != product.notes { fields["notes"] = .string(notes) }
        guard !fields.isEmpty else { return dismiss() }
        Task {
            await runner.change(fields, version: product.version) {
                try await model.client.send(API.change(product: product.id, $0))
            } done: {
                page.show($0)
                dismiss()
            }
        }
    }
}
