import PhotosUI
import SwiftUI

/// One piece: pictures, measurements, how it fits, and what happened to it since.
struct GarmentScreen: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var garment: Garment?
    @State private var sheet: GarmentSheet?
    @State private var chosen: [PhotosPickerItem] = []
    @State private var isRemoving = false
    @State private var viewer: StartPicture?
    let id: String

    private enum GarmentSheet: String, Identifiable {
        case edit, wear, wash
        var id: String { rawValue }
    }
    private struct StartPicture: Identifiable { let id: Int }

    var body: some View {
        Page {
            if let garment {
                photos(garment)
                heading(garment)
                actions
                details(garment)
            } else if runner.problem == nil {
                Loading("Opening the piece")
            }
            Problem(runner.problem)
            if garment == nil, runner.problem != nil { Button("Try again") { Task { await load() } }.buttonStyle(.quietButton) }
        }
        .task { await load() }
        .refreshable { await load() }
        .onChange(of: chosen) { _, items in
            guard !items.isEmpty else { return }
            chosen = []
            Task { await add(items) }
        }
        .sheet(item: $sheet) { sheet in
            if let garment {
                switch sheet {
                case .edit: GarmentEditor(garment: garment) { self.garment = $0 }
                case .wear: WearSheet(garment: garment) { self.garment = $0 }
                case .wash: WashSheet(garment: garment) { self.garment = $0 }
                }
            }
        }
        .fullScreenCover(item: $viewer) { start in
            PictureViewer(addresses: garment?.photos.map(\.url) ?? [], description: garment?.name ?? "", shown: start.id)
        }
        .alert("Remove this piece?", isPresented: $isRemoving) {
            Button("Remove", role: .destructive) { remove() }
            Button("Keep it", role: .cancel) {}
        } message: {
            Text("Its measurements, photos and wear history go with it. This cannot be undone.")
        }
    }

    @ViewBuilder private func photos(_ garment: Garment) -> some View {
        if !garment.photos.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(Array(garment.photos.enumerated()), id: \.element.id) { index, photo in
                        VStack(alignment: .leading, spacing: 4) {
                            Button { viewer = StartPicture(id: index) } label: {
                                Photograph(address: photo.url, description: photo.caption.isEmpty ? "\(garment.name), photo \(index + 1)" : photo.caption)
                            }
                            .buttonStyle(.plain)
                            Button("Remove photo") { remove(photo) }.buttonStyle(.quietButton).disabled(runner.isBusy)
                        }
                        .frame(width: 260)
                    }
                }
            }
            .scrollClipDisabled()
        }
    }

    private func heading(_ garment: Garment) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Headline(garment.name, size: .verdict)
            Quiet([garment.brand, garment.labelSize, garment.colour].filter { !$0.isEmpty }.joined(separator: ", "))
            if !garment.composition.isEmpty { Quiet("\(garment.composition). \(garment.stretch.words).") }
        }
    }

    private var actions: some View {
        let add = runner.isBusy ? "One moment" : "Add photos"
        return VStack(spacing: 10) {
            Button("Log a wear") { sheet = .wear }.buttonStyle(.inkButton).accessibilityIdentifier("garment.wear")
            Button("Log a wash") { sheet = .wash }.buttonStyle(.lineButton)
            PhotosPicker(selection: $chosen, maxSelectionCount: 6, matching: .images) { Text(add) }
                .buttonStyle(.lineButton)
                .disabled(runner.isBusy)
            Quiet("Photos are made smaller, and the place and camera are left out, before they leave this phone.")
        }
    }

    private func details(_ garment: Garment) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Fold("Measurements", isOpen: true) {
                if garment.measurements.isEmpty { Text("Nothing has been measured yet.") }
                ForEach(garment.measurements) { Fact($0.label, Measure.length($0.cm, model.unit)) }
            }
            Fold("How it fits now") { RatingList(ratings: garment.currentFeedback) }
            Fold("Worn \(Words.count(garment.wears.count, "time", "times"))") {
                if garment.wears.isEmpty { Text("No wear has been logged.") }
                ForEach(garment.wears) { WearRow(wear: $0) }
            }
            Fold("Washed \(Words.count(garment.washes.count, "time", "times"))") {
                if garment.washes.isEmpty { Text("No wash has been logged.") }
                ForEach(garment.washes) { wash in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Moment.day(wash.washedOn))
                        Quiet([wash.method, wash.notes].filter { !$0.isEmpty }.joined(separator: ". "))
                    }
                }
            }
            if !garment.notes.isEmpty { Fold("Notes") { Text(garment.notes).fixedSize(horizontal: false, vertical: true) } }
            Hairline()
            Wrap(spacing: 24) {
                Button("Edit") { sheet = .edit }.buttonStyle(.quietButton).accessibilityIdentifier("garment.edit")
                Button("Remove this piece") { isRemoving = true }.buttonStyle(.quietButton)
            }
        }
    }

    // Work --------------------------------------------------------------------------------

    private func load() async {
        if garment == nil { garment = model.vault.read(Vault.Copy<[Garment]>.self, from: "garments")?.value.first { $0.id == id } }
        await runner.run { garment = try await model.client.send(API.garment(id)) }
    }

    private func add(_ items: [PhotosPickerItem]) async {
        await runner.run {
            for item in items {
                guard let data = try await item.loadTransferable(type: Data.self) else { throw Self.unreadable }
                let shrunk = await Task.detached { PhotoShrinker.shrink(data) }.value
                guard let small = shrunk else { throw Self.unreadable }
                garment = try await model.client.send(API.addPhoto(to: id, small, caption: ""))
            }
        }
    }
    private static let unreadable = APIError(code: .invalid, message: "One of the photos could not be read. Choose another one.")

    private func remove(_ photo: GarmentPhoto) {
        Task {
            await runner.run {
                _ = try await model.client.send(API.remove(photo: photo.id))
                garment = try await model.client.send(API.garment(id))
            }
        }
    }

    private func remove() {
        Task {
            let isRemoved = await runner.run { _ = try await model.client.send(API.remove(garment: id)) }
            if isRemoved { dismiss() }
        }
    }
}

struct RatingList: View {
    let ratings: [String: Int]

    var body: some View {
        if ratings.isEmpty {
            Text("Not rated yet.")
        } else {
            ForEach(Region.all.filter { ratings[$0.key] != nil }, id: \.key) { region in
                let rating = ratings[region.key] ?? 0
                Fact(region.label, Region.feel(region.key, rating), color: abs(rating) > 1 ? .ochre : .ink)
            }
        }
    }
}

private struct WearRow: View {
    let wear: Wear

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(Moment.day(wear.wornOn))
            if let overall = wear.overall { Quiet("\(Measure.plain(overall)) out of 10") }
            if let rideUp = wear.rideUp, Region.rideUp.indices.contains(rideUp) { Quiet(Region.rideUp[rideUp]) }
            if !wear.ratings.isEmpty { RatingList(ratings: wear.ratings) }
            if !wear.movement.isEmpty { Quiet(wear.movement) }
            if !wear.notes.isEmpty { Quiet(wear.notes) }
        }
    }
}
