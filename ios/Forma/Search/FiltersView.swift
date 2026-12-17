import SwiftUI

/// What the words were understood to mean. Every part can be changed.
struct FiltersView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var search = model.search
        Fold("What you asked for") {
            Quiet(summary)
            TextLine("Brand", text: $search.filters.brand)
            TextLine("Color", text: $search.filters.colour)
            TextLine("Fabric", text: $search.filters.composition, hint: "Cotton")
            Choice(label: "Hem", value: $search.filters.hem, options: [(value: "", words: "Any"), (value: "straight", words: "Straight"), (value: "curved", words: "Curved"), (value: "split", words: "Split")])
            TextLine("Size", text: $search.filters.size)
            TextLine("Highest price, \(search.filters.currency)", text: $search.filters.maxPrice, keyboard: .decimalPad)
            Choice(label: "Condition", value: $search.filters.condition, options: [(value: "any", words: "New and used"), (value: "new", words: "New"), (value: "used", words: "Used")])
            Switch(label: "Only what is in stock", isOn: $search.filters.inStockOnly)
            Button("Search with these filters") { Task { await model.search.run() } }
                .buttonStyle(.inkButton)
                .disabled(search.isRunning)
        }
    }

    private var summary: String {
        let now = model.search.filters
        let parts = [now.brand, now.colour, now.composition, now.hem.isEmpty ? "" : "\(now.hem) hem", now.size.isEmpty ? "" : "size \(now.size)", now.maxPrice.isEmpty ? "" : "up to \(now.maxPrice) \(now.currency)"]
        let used = parts.filter { !$0.isEmpty }
        return used.isEmpty ? "No filter is set." : used.joined(separator: ", ")
    }
}
