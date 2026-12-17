import SwiftUI

/// The catalog in two columns, how fresh it is, and a choice of two to compare.
struct SavedView: View {
    @Environment(AppModel.self) private var model
    @State private var picked: [SavedItem] = []
    @State private var isPicking = false
    @State private var pair: ComparedPair?
    @State private var editing: SavedItem?

    private var items: [SavedItem] { model.saved.items }

    var body: some View {
        Page {
            Headline("Saved")
            freshness
            conflicts
            ForEach(model.saved.outbox.refusals, id: \.self) { text in
                Notice(text, button: "Understood") { model.saved.outbox.clearRefusals() }
            }
            if items.isEmpty {
                empty
            } else {
                if items.count > 1 { compareControls }
                Catalog(items: items) { item in
                    SavedCell(item: item, isPicking: isPicking, isPicked: picked.contains(item), tap: { tap(item) }, edit: { editing = item })
                }
            }
        }
        .refreshable { await model.saved.refresh() }
        .fullScreenCover(item: $pair) { CompareView(pair: $0) }
        .sheet(item: $editing) { NoteSheet(item: $0) }
    }

    @ViewBuilder private var freshness: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let at = model.saved.updatedAt {
                Quiet(model.connection.isOnline && model.saved.problem == nil ? "Checked \(Moment.ago(at))." : "From this phone. Last checked \(Moment.ago(at)).")
                    .accessibilityIdentifier("saved.freshness")
            }
            let waiting = model.saved.outbox.edits.count
            if waiting > 0 {
                Notice("\(Words.count(waiting, "change waits", "changes wait")) to be sent.", button: "Try now") { Task { await model.saved.refresh() } }
            }
            if model.connection.isOnline { Problem(model.saved.problem) }
        }
    }

    @ViewBuilder private var conflicts: some View {
        ForEach(model.saved.outbox.conflicts) { conflict in
            VStack(alignment: .leading, spacing: 10) {
                Hairline()
                Text("\(conflict.edit.title) was changed somewhere else.").foregroundStyle(.ochre)
                ForEach(Conflict.differences(mine: conflict.edit.body, theirs: conflict.theirs)) { difference in
                    Fact("Yours", difference.mine)
                    Fact("Newer", difference.theirs)
                }
                Wrap(spacing: 24) {
                    Button("Keep mine") { Task { await model.saved.outbox.keepMine(conflict) } }.buttonStyle(.quietButton)
                    Button("Use the newer one") { model.saved.useNewer(conflict) }.buttonStyle(.quietButton)
                }
            }
        }
    }

    @ViewBuilder private var empty: some View {
        if model.saved.isLoading {
            Loading("Opening your saved pieces")
        } else {
            Notice("Nothing is saved yet.", detail: "Open a tee, choose a size and a color, and tap Save.", button: "Go to Search") { model.tab = .search }
        }
    }

    private var compareControls: some View {
        Wrap(spacing: 24) {
            if isPicking {
                Text(picked.isEmpty ? "Choose two pieces." : "Choose one more.").frame(minHeight: 44)
                Button("Cancel") { stopPicking() }.buttonStyle(.quietButton)
            } else {
                Button("Compare two") { isPicking = true }.buttonStyle(.quietButton).accessibilityIdentifier("saved.compare")
            }
        }
    }

    private func tap(_ item: SavedItem) {
        guard isPicking else { return model.open(.product(item.product.id)) }
        if picked.contains(item) { picked.removeAll { $0.id == item.id } } else { picked.append(item) }
        guard picked.count == 2 else { return }
        pair = ComparedPair(a: picked[0], b: picked[1])
        stopPicking()
    }
    private func stopPicking() {
        picked = []
        isPicking = false
    }
}

private struct SavedCell: View {
    @Environment(AppModel.self) private var model
    let item: SavedItem
    let isPicking: Bool
    let isPicked: Bool
    let tap: () -> Void
    let edit: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button(action: tap) {
                VStack(alignment: .leading, spacing: 8) {
                    Photograph(address: item.product.imageUrl, description: item.product.title, longestSide: 800)
                        .overlay { if isPicked { Rectangle().stroke(Color.ink, lineWidth: 3) } }
                    HStack(alignment: .top, spacing: 8) {
                        Text(item.product.title).font(.subheadline.weight(.medium)).multilineTextAlignment(.leading).lineLimit(3)
                        Spacer(minLength: 4)
                        SavedMark(isSaved: true)
                    }
                    Quiet([item.size, item.colour].filter { !$0.isEmpty }.joined(separator: ", "))
                    Text(item.verdict.words).font(.footnote.weight(.medium)).foregroundStyle(item.verdict.color)
                    Quiet(offer)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityAddTraits(isPicked ? [.isSelected] : [])
            .accessibilityIdentifier("saved.item")
            if !item.note.isEmpty { Quiet(item.note) }
            if model.saved.isWaiting(item) { Text("Waiting to be sent").font(.footnote).foregroundStyle(.ochre) }
            if !isPicking {
                Button(item.note.isEmpty ? "Add a note" : "Change the note", action: edit).buttonStyle(.quietButton).font(.footnote)
            }
        }
    }

    private var offer: String {
        guard let offer = item.offer else { return "Price not confirmed" }
        let price = Words.money(offer.price, offer.currency)
        if offer.availability == .outOfStock { return "\(price), sold out" }
        guard let read = Moment.date(offer.checkedAt) else { return price }
        return offer.stale ? "\(price), read \(Moment.ago(read))" : price
    }
}

/// A note, kept on the phone and sent when there is a connection.
private struct NoteSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var note: String
    @State private var isRemoving = false
    let item: SavedItem

    init(item: SavedItem) {
        self.item = item
        _note = State(initialValue: item.note)
    }

    var body: some View {
        SheetPage(title: item.product.title, button: "Save the note", runner: runner, canFinish: note.count <= 300, finish: save) {
            TextLine("Note", text: $note, help: note.count > 300 ? "A note has room for 300 characters." : nil, lines: 3...8)
            Button("Remove from saved") { isRemoving = true }.buttonStyle(.lineButton)
        }
        .confirmationDialog("Remove it from your saved pieces?", isPresented: $isRemoving, titleVisibility: .visible) {
            Button("Remove", role: .destructive) {
                dismiss()
                Task { await model.saved.remove(item) }
            }
        }
    }

    private func save() {
        let text = note.trimmingCharacters(in: .whitespacesAndNewlines)
        dismiss()
        guard text != item.note else { return }
        Task { await model.saved.change(note: text, on: item) }
    }
}
