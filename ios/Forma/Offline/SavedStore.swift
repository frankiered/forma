import Foundation
import Observation

/// The saved catalog: what the service last said, with the changes that still wait on this phone laid over it.
@MainActor
@Observable
final class SavedStore {
    private var known: [SavedItem] = []
    private(set) var updatedAt: Date?
    private(set) var isLoading = false
    private(set) var problem: String?
    let outbox: Outbox

    private let client: APIClient
    private let vault: Vault
    /// Goes up with every change that reached the service, so an older answer cannot undo it.
    @ObservationIgnored private var revision = 0

    init(client: APIClient, vault: Vault) {
        self.client = client
        self.vault = vault
        outbox = Outbox(vault: vault) { try await client.data(for: $0) }
        outbox.onSent = { [weak self] edit, answer in self?.take(answer, for: edit) }
    }

    /// Newest first, with waiting changes applied.
    var items: [SavedItem] {
        outbox.edits.reduce(into: known) { items, edit in
            switch edit.kind {
            case .save:
                if let preview = edit.preview, !items.contains(where: { $0.matches(preview) }) { items.insert(preview, at: 0) }
            case .unsave:
                items.removeAll { $0.id == edit.target }
            case .change:
                guard let index = items.firstIndex(where: { $0.id == edit.target }), let note = edit.body["note"]?.asString else { return }
                items[index].note = note
            }
        }
    }

    func isWaiting(_ item: SavedItem) -> Bool { outbox.edits.contains { $0.target == item.id } }

    func find(product: String, size: String, colour: String) -> SavedItem? {
        items.first { $0.product.id == product && $0.size == size && $0.colour == colour }
    }

    func restore() {
        outbox.restore()
        guard let copy = vault.read(Vault.Copy<[SavedItem]>.self, from: "saved") else { return }
        known = copy.value
        updatedAt = copy.at
    }

    func reset() {
        revision += 1
        known = []
        updatedAt = nil
        problem = nil
        outbox.reset()
    }

    func refresh() async {
        guard !isLoading else { return }
        isLoading = true
        defer { isLoading = false }
        await outbox.flush()
        do {
            var answer: [SavedItem]
            var started: Int
            repeat {
                started = revision
                answer = try await client.send(API.saved()).items
            } while started != revision
            known = answer
            updatedAt = .now
            problem = nil
            keep()
        } catch {
            problem = error.words
        }
    }

    func save(_ product: Product, size: String, colour: String) async {
        guard find(product: product.id, size: size, colour: colour) == nil else { return }
        let local = UUID().uuidString.lowercased()
        let analysis = product.analysis(for: size)
        let offer = product.offer(colour: colour, size: size)
        let now = Moment.text(.now)
        let preview = SavedItem(
            id: local, version: 1, createdAt: now, product: product.summary, size: size, colour: colour, note: "",
            verdict: analysis?.verdict ?? product.analysis.verdict, sentence: product.line(for: size), predictedAt: now,
            offer: offer.map { Offer(price: $0.price, currency: $0.currency, availability: $0.availability, checkedAt: $0.checkedAt, stale: product.stale, url: $0.url) }
        )
        let body: [String: JSONValue] = ["productId": .string(product.id), "size": .string(size), "colour": .string(colour), "note": ""]
        outbox.add(Edit(kind: .save, target: local, title: "Saving \(product.title)", body: body, preview: preview))
        await outbox.flush()
    }

    func remove(_ item: SavedItem) async {
        outbox.add(Edit(kind: .unsave, target: item.id, title: "Removing \(item.product.title)", version: item.version))
        await outbox.flush()
    }

    func change(note: String, on item: SavedItem) async {
        outbox.add(Edit(kind: .change, target: item.id, title: "Note on \(item.product.title)", version: item.version, body: ["note": .string(note)]))
        await outbox.flush()
    }

    /// The service's version of a record that changed elsewhere.
    func useNewer(_ conflict: EditConflict) {
        outbox.useNewer(conflict)
        if let item = try? conflict.theirs.decoded(as: SavedItem.self) { put(item) }
    }

    private func take(_ answer: SavedItem?, for edit: Edit) {
        revision += 1
        if edit.kind == .unsave { known.removeAll { $0.id == edit.target } }
        if let answer { put(answer) }
        keep()
    }

    private func put(_ item: SavedItem) {
        if let index = known.firstIndex(where: { $0.id == item.id }) { known[index] = item } else { known.insert(item, at: 0) }
        keep()
    }

    private func keep() { vault.write(Vault.Copy(at: updatedAt ?? .now, value: known), as: "saved") }
}

extension SavedItem {
    func matches(_ other: SavedItem) -> Bool { product.id == other.product.id && size == other.size && colour == other.colour }
}

extension Product {
    /// The one sentence for a size. The recommended size has the full verdict, the others have their own summary.
    func line(for size: String) -> String {
        if size != analysis.closestSize, let other = analysis(for: size), !other.summary.isEmpty { return other.summary }
        return analysis.sentence.isEmpty ? analysis.headline : analysis.sentence
    }
}
