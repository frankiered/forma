import SwiftUI

/// Order and choices, above the pictures.
struct NarrowView: View {
    @Environment(AppModel.self) private var model
    @State private var isOpen = false

    var body: some View {
        let search = model.search
        let count = search.narrowing.count
        VStack(alignment: .leading, spacing: 12) {
            Beside(spacing: 14) {
                Choice(
                    label: "Sort by",
                    value: Binding { search.narrowing.order } set: { order in search.change { $0.order = order } },
                    options: Narrowing.Order.allCases.map { (value: $0, words: $0.words) }
                )
                Labeled(label: "Filter") {
                    Button(count == 0 ? "Choose" : "\(count) on") { isOpen = true }
                        .buttonStyle(.lineButton)
                        .accessibilityLabel(count == 0 ? "Filter" : "Filter, \(count) on")
                        .accessibilityIdentifier("results.filter")
                }
            }
            if count > 0 {
                Button("Clear all filters") { search.change { $0 = $0.cleared } }.buttonStyle(.quietButton)
            }
        }
        .sheet(isPresented: $isOpen) { NarrowSheet() }
    }
}

/// Every choice, with the number of pieces it would show. A choice counts at once.
private struct NarrowSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let search = model.search
        NavigationStack {
            Page {
                Headline("Filter", size: .part)
                if let state = search.state { choices(state.facets, currency: state.understood.currency) }
                Problem(search.problem)
            }
            .safeAreaInset(edge: .bottom) {
                Button(search.state.map { Self.words($0.total) } ?? "Close") { dismiss() }
                    .buttonStyle(.inkButton)
                    .accessibilityIdentifier("filter.show")
                    .padding(.horizontal, 20)
                    .padding(.vertical, 12)
                    .background(Color.paper)
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Clear all") { search.change { $0 = $0.cleared } }.disabled(search.narrowing.count == 0) }
                ToolbarItem(placement: .confirmationAction) { Button("Close") { dismiss() } }
            }
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    private static func words(_ count: Int) -> String {
        count == 0 ? "Nothing left to show" : count == 1 ? "Show one piece" : "Show \(count) pieces"
    }

    @ViewBuilder private func choices(_ facets: Facets, currency: String) -> some View {
        let search = model.search
        Choice(
            label: "Condition",
            value: Binding { search.narrowing.condition } set: { condition in search.change { $0.condition = condition } },
            options: [(value: "any", words: "New and used"), (value: "new", words: "New"), (value: "used", words: "Used")],
            help: facets.conditions.isEmpty ? nil : facets.conditions.map { "\($0.count) \($0.label.lowercased())" }.joined(separator: ", ")
        )
        if facets.likely > 0 || search.narrowing.likely {
            Switch(label: "Likely fits me (\(facets.likely))", isOn: Binding { search.narrowing.likely } set: { isOn in search.change { $0.likely = isOn } })
        }
        if facets.mySize > 0 || search.narrowing.mySize {
            Switch(label: "In stock in my size (\(facets.mySize))", isOn: Binding { search.narrowing.mySize } set: { isOn in search.change { $0.mySize = isOn } })
        }
        Switch(label: "In stock (\(facets.inStock))", isOn: Binding { search.narrowing.inStock } set: { isOn in search.change { $0.inStock = isOn } })
        Beside(spacing: 14) {
            PriceLine(label: "From, \(currency)", hint: facets.price.min.map { String(Int($0.rounded(.down))) } ?? "", field: \.lowest)
            PriceLine(label: "Up to, \(currency)", hint: facets.price.max.map { String(Int($0.rounded(.up))) } ?? "", field: \.highest)
        }
        Several(title: "Size", options: facets.sizes, field: \.sizes, few: 12)
        Several(title: "Color", options: facets.colours, field: \.colours)
        Several(title: "Brand", options: facets.brands, field: \.brands)
        Several(title: "Store", options: facets.stores, field: \.stores)
    }
}

/// A price counts once the typing has paused, or the list would change with every digit.
private struct PriceLine: View {
    @Environment(AppModel.self) private var model
    let label: String
    let hint: String
    let field: WritableKeyPath<Narrowing, String>
    @State private var text = ""

    var body: some View {
        TextLine(label, text: $text, hint: hint, keyboard: .numberPad)
            .onAppear { text = model.search.narrowing[keyPath: field] }
            .onChange(of: model.search.narrowing[keyPath: field]) { _, now in
                if now != Narrowing.amount(text) { text = now }
            }
            .task(id: text) {
                try? await Task.sleep(for: .milliseconds(700))
                guard !Task.isCancelled else { return }
                let amount = Narrowing.amount(text)
                if amount != model.search.narrowing[keyPath: field] { model.search.change { $0[keyPath: field] = amount } }
            }
    }
}

/// Words to pick from, the fullest first. What is chosen stays in sight, also when the list is short.
private struct Several: View {
    @Environment(AppModel.self) private var model
    let title: String
    let options: [FacetChoice]
    let field: WritableKeyPath<Narrowing, [String]>
    var few = 8
    @State private var isWhole = false

    var body: some View {
        let chosen = model.search.narrowing[keyPath: field]
        if options.count > 1 || !chosen.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Hairline()
                Text(title).font(.body.weight(.medium)).accessibilityAddTraits(.isHeader)
                Wrap(spacing: 8) {
                    ForEach(shown(chosen)) { option in
                        ChoiceButton(text: option.label, note: String(option.count), isChosen: isOn(option, in: chosen)) { flip(option) }
                            .accessibilityLabel("\(option.label), \(option.count == 1 ? "one piece" : "\(option.count) pieces")")
                    }
                }
                if options.count > few {
                    Button(isWhole ? "Show fewer" : "Show all \(options.count)") { isWhole.toggle() }.buttonStyle(.quietButton)
                }
            }
        }
    }

    private func isOn(_ option: FacetChoice, in chosen: [String]) -> Bool {
        chosen.contains { $0.caseInsensitiveCompare(option.value) == .orderedSame }
    }
    private func shown(_ chosen: [String]) -> [FacetChoice] {
        if isWhole { return options }
        return options.enumerated().filter { $0.offset < few || isOn($0.element, in: chosen) }.map(\.element)
    }
    private func flip(_ option: FacetChoice) {
        model.search.change { next in
            if isOn(option, in: next[keyPath: field]) {
                next[keyPath: field].removeAll { $0.caseInsensitiveCompare(option.value) == .orderedSame }
            } else {
                next[keyPath: field].append(option.value)
            }
        }
    }
}
