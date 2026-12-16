import SwiftUI

/// Someone changed the same record first. Both versions are offered, and nothing is lost until the person chooses.
struct Conflict: Identifiable {
    let id = UUID()
    let mine: [String: JSONValue]
    let theirs: JSONValue
    let keepMine: () async -> Void
    let useNewer: () -> Void

    struct Difference: Identifiable {
        let field: String
        let mine: String
        let theirs: String
        var id: String { field }
    }

    /// Only the fields that really differ.
    static func differences(mine: [String: JSONValue], theirs: JSONValue) -> [Difference] {
        mine.keys.sorted().compactMap { key in
            guard key != "version", let value = mine[key], value != theirs[key] else { return nil }
            return Difference(field: Words.spoken(key), mine: value.shown, theirs: theirs[key].shown)
        }
    }
}

extension JSONValue {
    /// Short words for a value, good enough to choose between two.
    var shown: String {
        switch self {
        case .null: "Empty"
        case .bool(let value): value ? "Yes" : "No"
        case .number(let value): Measure.plain(value)
        case .string(let value): value.isEmpty ? "Empty" : value
        case .array(let values): values.isEmpty ? "None" : values.map(\.shown).joined(separator: ", ")
        case .object(let fields):
            fields.isEmpty ? "None" : fields.keys.sorted().map { "\(Words.spoken($0)): \(fields[$0]?.shown ?? "")" }.joined(separator: "\n")
        }
    }
}

/// Runs one piece of work for a screen and holds what the screen shows about it.
@MainActor
@Observable
final class Runner {
    private(set) var isBusy = false
    var problem: String?
    var conflict: Conflict?

    /// Returns true when the work succeeded.
    @discardableResult
    func run(_ work: () async throws -> Void) async -> Bool {
        guard !isBusy else { return false }
        isBusy = true
        problem = nil
        defer { isBusy = false }
        do {
            try await work()
            return true
        } catch {
            problem = error.words
            return false
        }
    }

    /// Sends a change that says which version it saw. A newer record on the service brings up both versions.
    func change<Record: Decodable>(
        _ fields: [String: JSONValue], version: Int, send: @escaping (JSONValue) async throws -> Record, done: @escaping (Record) -> Void
    ) async {
        guard !isBusy else { return }
        isBusy = true
        problem = nil
        var body = fields
        body["version"] = .number(Double(version))
        var newer: Conflict?
        do {
            done(try await send(.object(body)))
        } catch let error as APIError where error.code == .conflict && error.current != nil {
            let theirs = error.current ?? .null
            newer = Conflict(
                mine: fields, theirs: theirs,
                keepMine: { [weak self] in
                    await self?.change(fields, version: Int(theirs["version"].asNumber ?? Double(version)), send: send, done: done)
                },
                useNewer: { [weak self] in
                    do { done(try theirs.decoded(as: Record.self)) } catch { self?.problem = "The newer version could not be read. Open the page again." }
                }
            )
        } catch {
            problem = error.words
        }
        isBusy = false
        conflict = newer
    }
}

struct ConflictView: View {
    @Environment(\.dismiss) private var dismiss
    let conflict: Conflict

    var body: some View {
        Page {
            Headline("This was changed somewhere else.", size: .part)
            Text("A newer version was saved while you were editing. Choose which one to keep.")
            ForEach(Conflict.differences(mine: conflict.mine, theirs: conflict.theirs)) { difference in
                VStack(alignment: .leading, spacing: 8) {
                    Hairline()
                    Text(difference.field).font(.body.weight(.medium))
                    Fact("Yours", difference.mine)
                    Fact("Newer", difference.theirs)
                }
            }
            Button("Keep mine") {
                dismiss()
                Task { await conflict.keepMine() }
            }
            .buttonStyle(.inkButton)
            Button("Use the newer one") {
                dismiss()
                conflict.useNewer()
            }
            .buttonStyle(.lineButton)
        }
        .interactiveDismissDisabled()
    }
}

extension View {
    /// Shows both versions when a change meets a newer record.
    func offersBothVersions(_ runner: Runner) -> some View {
        sheet(item: Binding { runner.conflict } set: { runner.conflict = $0 }) { ConflictView(conflict: $0) }
    }
}
