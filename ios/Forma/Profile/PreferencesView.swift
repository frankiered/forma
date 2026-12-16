import SwiftUI

struct PreferencesView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var draft: Preferences?
    @State private var cap = ""
    @State private var brands = ""
    @State private var isSaved = false

    var body: some View {
        Page {
            Headline("Preferences")
            if draft == nil {
                if runner.problem == nil { Loading("Opening your preferences") } else { Button("Try again") { Task { await load() } }.buttonStyle(.quietButton) }
            } else {
                fields
                Button(runner.isBusy ? "Saving" : "Save") { save() }.buttonStyle(.inkButton).disabled(runner.isBusy).accessibilityIdentifier("preferences.save")
                if isSaved { Text("Saved.").foregroundStyle(.olive) }
            }
            Problem(runner.problem)
        }
        .task { await load() }
        .offersBothVersions(runner)
    }

    @ViewBuilder private var fields: some View {
        Choice(label: "Lengths", value: field(\.unit, .cm), options: options(\LengthUnit.words))
        TextLine("Country", text: field(\.country, ""), help: "Two letters, such as US.")
        Choice(label: "Currency", value: field(\.currency, "USD"), options: currencies)
        TextLine("Usual price cap", text: $cap, hint: "None", keyboard: .decimalPad)
        TextLine("Usual label size", text: field(\.usualSize, ""))
        Choice(label: "Hem you like", value: field(\.hem, .unknown), options: options(\Hem.words))
        TextLine("Brands you like", text: $brands, help: "Separate them with commas.", lines: 1...4)
        TextLine("Style", text: field(\.styleGoal, ""), hint: "Clean waist, easy movement", lines: 2...6)
        Switch(label: "Little or no branding", isOn: field(\.minimalBranding, true))
        Switch(label: "Offline mode", isOn: field(\.offline, false), help: "Nothing is requested from any shop.")
    }

    private var currencies: [(value: String, words: String)] {
        var codes = ["USD", "EUR", "GBP", "CAD", "MXN"]
        if let current = draft?.currency, !codes.contains(current) { codes.append(current) }
        return codes.map { (value: $0, words: $0) }
    }

    private func field<Value>(_ path: WritableKeyPath<Preferences, Value>, _ empty: Value) -> Binding<Value> {
        Binding { draft?[keyPath: path] ?? empty } set: {
            draft?[keyPath: path] = $0
            isSaved = false
        }
    }

    private func show(_ found: Preferences) {
        draft = found
        cap = found.priceCap.map { Measure.plain($0) } ?? ""
        brands = found.brands.joined(separator: ", ")
        model.use(found)
    }

    private func load() async {
        if draft == nil, let known = model.preferences { show(known) }
        await runner.run {
            let found = try await model.client.send(API.preferences())
            if found.version != draft?.version { show(found) }
        }
    }

    private func save() {
        guard let draft else { return }
        let typedCap = cap.trimmingCharacters(in: .whitespaces)
        let number = Double(typedCap.replacingOccurrences(of: ",", with: "."))
        guard typedCap.isEmpty || (number ?? 0) > 0 else {
            runner.problem = "The price cap is not a number."
            return
        }
        let names = brands.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let fields: [String: JSONValue] = [
            "unit": .string(draft.unit.rawValue), "country": .string(draft.country.uppercased()), "currency": .string(draft.currency), "priceCap": .optional(typedCap.isEmpty ? nil : number),
            "hem": .string(draft.hem.rawValue), "brands": .strings(names), "usualSize": .string(draft.usualSize), "minimalBranding": .bool(draft.minimalBranding),
            "styleGoal": .string(draft.styleGoal), "offline": .bool(draft.offline),
        ]
        Task {
            await runner.change(fields, version: draft.version) {
                try await model.client.send(API.change(preferences: $0))
            } done: {
                show($0)
                isSaved = true
            }
        }
    }
}
