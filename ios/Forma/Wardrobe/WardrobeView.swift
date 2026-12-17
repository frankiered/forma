import SwiftUI

/// The pieces you own, as pictures.
struct WardrobeView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var garments: [Garment] = []
    @State private var copyFrom: Date?
    @State private var hasLoaded = false
    @State private var isAdding = false

    var body: some View {
        Page {
            Headline("Wardrobe")
            if let copyFrom, runner.problem != nil { Quiet("From this phone. Last checked \(Moment.ago(copyFrom)).") }
            Problem(runner.problem)
            if garments.isEmpty {
                if !hasLoaded { Loading("Opening your wardrobe") } else { empty }
            } else {
                Catalog(items: garments) { garment in
                    Button { model.open(.garment(garment.id)) } label: { GarmentCell(garment: garment) }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("wardrobe.item")
                }
            }
            Button("Add a piece you own") { isAdding = true }.buttonStyle(.lineButton).accessibilityIdentifier("wardrobe.add")
        }
        .refreshable { await load() }
        .task(id: model.paths[.wardrobe, default: []].isEmpty) { await load() }
        .sheet(isPresented: $isAdding) { GarmentEditor(garment: nil) { garments.insert($0, at: 0) } }
    }

    private var empty: some View {
        Notice("No pieces yet.", detail: "Measure a tee that fits you well and add it here. It becomes what every other tee is compared with.")
    }

    private func load() async {
        if garments.isEmpty, let copy = model.vault.read(Vault.Copy<[Garment]>.self, from: "garments") {
            garments = copy.value
            copyFrom = copy.at
        }
        await runner.run {
            garments = try await model.client.send(API.garments()).items
            copyFrom = .now
            model.vault.write(Vault.Copy(at: .now, value: garments), as: "garments")
        }
        hasLoaded = true
    }
}

private struct GarmentCell: View {
    let garment: Garment

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Photograph(address: garment.photos.first?.url, description: garment.name, longestSide: 800)
            Text(garment.name).font(.subheadline.weight(.medium)).multilineTextAlignment(.leading).lineLimit(3)
            Quiet([garment.brand, garment.labelSize].filter { !$0.isEmpty }.joined(separator: ", "))
            if let overall = garment.overall { Quiet("\(Measure.plain(overall)) out of 10") }
        }
        .contentShape(Rectangle())
    }
}
