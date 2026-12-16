import Foundation
import Observation

/// One change that can be undone, waiting to be sent.
struct Edit: Codable, Identifiable, Equatable {
    enum Kind: String, Codable {
        case save, unsave, change
    }
    /// Also the Idempotency-Key, so sending it twice does the work once.
    var id = UUID().uuidString.lowercased()
    var kind: Kind
    /// The saved item. For a new one, the id it has on this phone until the service answers.
    var target: String
    var title: String
    /// The version that was on screen.
    var version = 1
    var body: [String: JSONValue] = [:]
    /// What a new saved item looks like until the service answers.
    var preview: SavedItem?

    var call: RawCall {
        switch kind {
        case .save: RawCall(method: "POST", path: "/saved", body: .object(body), key: id)
        case .unsave: RawCall(method: "DELETE", path: "/saved/\(target)")
        case .change: RawCall(method: "PATCH", path: "/saved/\(target)", body: .object(body.merging(["version": .number(Double(version))]) { $1 }))
        }
    }
}

/// A queued change that met a newer record.
struct EditConflict: Codable, Identifiable, Equatable {
    let edit: Edit
    let theirs: JSONValue
    var id: String { edit.id }
}

/// Keeps changes to saved items until they reach the service, in order, also over a restart of the app.
@MainActor
@Observable
final class Outbox {
    private(set) var edits: [Edit] = []
    private(set) var conflicts: [EditConflict] = []
    /// Changes the service refused, in words.
    private(set) var refusals: [String] = []

    private let send: (RawCall) async throws -> Data
    private let vault: Vault
    @ObservationIgnored private var sending: String?
    @ObservationIgnored private var isFlushing = false
    /// Called with the answer, before the change leaves the queue.
    @ObservationIgnored var onSent: (Edit, SavedItem?) -> Void = { _, _ in }

    private struct Kept: Codable {
        var edits: [Edit]
        var conflicts: [EditConflict]
    }

    init(vault: Vault, send: @escaping (RawCall) async throws -> Data) {
        self.vault = vault
        self.send = send
    }

    /// Reads what an earlier launch left behind.
    func restore() {
        guard let kept = vault.read(Kept.self, from: "outbox") else { return }
        edits = kept.edits
        conflicts = kept.conflicts
    }

    func reset() {
        edits = []
        conflicts = []
        refusals = []
    }

    /// Joins a change to one that is still waiting where that says the same with less.
    func add(_ edit: Edit) {
        let waiting = edits.lastIndex { $0.target == edit.target && $0.id != sending }
        switch edit.kind {
        case .save:
            edits.append(edit)
        case .unsave:
            let isUnsent = waiting.map { edits[$0].kind == .save } ?? false
            edits.removeAll { $0.target == edit.target && $0.id != sending }
            conflicts.removeAll { $0.edit.target == edit.target }
            if !isUnsent { edits.append(edit) }
        case .change:
            if let waiting, edits[waiting].kind != .unsave {
                edits[waiting].body.merge(edit.body) { $1 }
                if let note = edit.body["note"]?.asString { edits[waiting].preview?.note = note }
            } else {
                edits.append(edit)
            }
        }
        keep()
    }

    /// Sends what waits, oldest first. Stops at the first change that cannot reach the service.
    func flush() async {
        guard !isFlushing else { return }
        isFlushing = true
        defer {
            isFlushing = false
            sending = nil
        }
        while let edit = edits.first {
            sending = edit.id
            do {
                let data = try await send(edit.call)
                // Removing answers only "ok", so there is no record to keep.
                finish(edit, with: try? JSONDecoder().decode(SavedItem.self, from: data))
            } catch let error as APIError {
                guard settle(edit, after: error) else { return }
            } catch {
                return
            }
        }
    }

    /// Returns false when the change should wait for a better moment.
    private func settle(_ edit: Edit, after error: APIError) -> Bool {
        if error.isUnanswered { return false }
        switch error.code {
        case .offline, .unavailable, .rateLimited, .signedOut:
            return false
        case .notFound where edit.kind == .unsave:
            finish(edit, with: nil)
        case .conflict:
            if let theirs = error.current, edit.kind == .change {
                let isAlreadyDone = edit.body.allSatisfy { theirs[$0.key] == $0.value }
                if isAlreadyDone {
                    finish(edit, with: try? theirs.decoded(as: SavedItem.self))
                } else {
                    drop(edit)
                    conflicts.append(EditConflict(edit: edit, theirs: theirs))
                    keep()
                }
            } else {
                drop(edit)
                refusals.append("\(edit.title): \(error.message)")
            }
        default:
            drop(edit)
            refusals.append("\(edit.title): \(error.message)")
        }
        return true
    }

    private func finish(_ edit: Edit, with answer: SavedItem?) {
        onSent(edit, answer)
        if let answer {
            for index in edits.indices where edits[index].target == edit.target && edits[index].id != edit.id {
                edits[index].target = answer.id
                edits[index].version = answer.version
            }
        }
        drop(edit)
    }

    private func drop(_ edit: Edit) {
        edits.removeAll { $0.id == edit.id }
        sending = nil
        keep()
    }

    func keepMine(_ conflict: EditConflict) async {
        conflicts.removeAll { $0.id == conflict.id }
        var edit = conflict.edit
        edit.id = UUID().uuidString.lowercased()
        edit.version = Int(conflict.theirs["version"].asNumber ?? Double(edit.version))
        edits.append(edit)
        keep()
        await flush()
    }

    func useNewer(_ conflict: EditConflict) {
        conflicts.removeAll { $0.id == conflict.id }
        keep()
    }

    func clearRefusals() { refusals = [] }

    private func keep() {
        if edits.isEmpty && conflicts.isEmpty { vault.remove("outbox") } else { vault.write(Kept(edits: edits, conflicts: conflicts), as: "outbox") }
    }
}
