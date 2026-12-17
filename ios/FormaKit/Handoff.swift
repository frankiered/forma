import Foundation
import UIKit

/// How a page gets from the share sheet to the app.
///
/// The link itself travels in a `forma://import` address. The page text is too large for that, so it waits on the clipboard,
/// on this phone only and for ten minutes. A build with App Groups switched on uses a shared folder instead.
enum Handoff {
    enum Carrier: String {
        case link, clipboard, group
    }
    struct Incoming: Equatable {
        var url: URL
        var carrier: Carrier = .link
        var id: String?
    }

    static let pageType = "app.forma.page"
    static let keepFor: TimeInterval = 600

    static func address(for url: URL, carrier: Carrier = .link, id: String? = nil) -> URL? {
        var parts = URLComponents()
        parts.scheme = AppInfo.scheme
        parts.host = "import"
        parts.queryItems = [URLQueryItem(name: "url", value: url.absoluteString), URLQueryItem(name: "page", value: carrier.rawValue)]
        if let id { parts.queryItems?.append(URLQueryItem(name: "id", value: id)) }
        return parts.url
    }

    static func read(_ address: URL) -> Incoming? {
        guard address.scheme?.lowercased() == AppInfo.scheme.lowercased(),
              let parts = URLComponents(url: address, resolvingAgainstBaseURL: false), parts.host == "import"
        else { return nil }
        let values = parts.queryItems ?? []
        func value(_ name: String) -> String? { values.first { $0.name == name }?.value }
        guard let text = value("url"), let found = URL(string: text), let url = LinkFinder.webAddress(found) else { return nil }
        return Incoming(url: url, carrier: value("page").flatMap { Carrier(rawValue: $0) } ?? .link, id: value("id"))
    }

    // Clipboard -------------------------------------------------------------------

    static func putOnClipboard(_ page: SharedPage) throws {
        let data = try JSONEncoder().encode(page)
        UIPasteboard.general.setItems(
            [[pageType: data, "public.utf8-plain-text": page.url]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(keepFor)]
        )
    }

    // App Group, off by default ---------------------------------------------------

    private static func groupFolder() -> URL? {
        guard let group = AppInfo.appGroup else { return nil }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("Shared", isDirectory: true)
    }

    /// Leaves the page in the shared folder and returns its id. Nil when the build has no App Group.
    static func leaveInGroup(_ page: SharedPage) throws -> String? {
        guard let folder = groupFolder() else { return nil }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let id = UUID().uuidString
        let data = try JSONEncoder().encode(page)
        try data.write(to: folder.appendingPathComponent("\(id).json"), options: [.atomic, .completeFileProtection])
        return id
    }

    /// Takes the page out of the shared folder, so it can be read once.
    static func collectFromGroup(id: String) -> SharedPage? {
        guard UUID(uuidString: id) != nil, let file = groupFolder()?.appendingPathComponent("\(id).json"),
              let data = try? Data(contentsOf: file) else { return nil }
        try? FileManager.default.removeItem(at: file)
        return try? JSONDecoder().decode(SharedPage.self, from: data)
    }

    static func emptyGroup() {
        guard let folder = groupFolder() else { return }
        try? FileManager.default.removeItem(at: folder)
    }
}
