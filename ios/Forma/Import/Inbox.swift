import Foundation
import Observation

/// A shared link that waits for the person to confirm. It survives signing in and a restart of the app.
@MainActor
@Observable
final class Inbox {
    struct Waiting: Codable, Equatable, Identifiable {
        var page: SharedPage
        /// The page text is on the clipboard, and the person has to paste it.
        var isOnClipboard = false
        var id: String { page.url }
    }

    private(set) var waiting: Waiting?
    private let vault: Vault

    init(vault: Vault) {
        self.vault = vault
        waiting = vault.read(Waiting.self, from: "inbox")
    }

    /// Returns false when the address is not a hand-off from the share sheet.
    @discardableResult
    func take(_ address: URL) -> Bool {
        guard let incoming = Handoff.read(address) else { return false }
        if incoming.carrier == .group, let id = incoming.id, let page = Handoff.collectFromGroup(id: id) {
            put(Waiting(page: page))
        } else {
            let page = SharedPage(url: incoming.url.absoluteString, title: "", html: nil)
            put(Waiting(page: page, isOnClipboard: incoming.carrier == .clipboard))
        }
        return true
    }

    func put(_ next: Waiting) {
        waiting = next
        vault.write(next, as: "inbox")
    }

    func clear() {
        waiting = nil
        vault.remove("inbox")
    }
}
