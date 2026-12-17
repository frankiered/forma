import Foundation

/// Private copies on this phone. The files cannot be read while the phone is locked, are left out of backups, and are removed at sign-out.
struct Vault: Sendable {
    let folder: URL

    static let standard = Vault(folder: URL.applicationSupportDirectory.appending(path: "Private", directoryHint: .isDirectory))

    /// A value with the time it was true.
    struct Copy<Value: Codable>: Codable {
        var at: Date
        var value: Value
    }

    func write<Value: Encodable>(_ value: Value, as name: String) {
        do {
            if !FileManager.default.fileExists(atPath: folder.path) {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
                var kept = URLResourceValues()
                kept.isExcludedFromBackup = true
                var place = folder
                try place.setResourceValues(kept)
            }
            try JSONEncoder().encode(value).write(to: file(name), options: [.atomic, .completeFileProtection])
        } catch {
            // A copy that cannot be written is only a missing convenience. The service still has the record.
        }
    }

    func read<Value: Decodable>(_ type: Value.Type = Value.self, from name: String) -> Value? {
        guard let data = try? Data(contentsOf: file(name)) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    func remove(_ name: String) { try? FileManager.default.removeItem(at: file(name)) }
    func wipe() { try? FileManager.default.removeItem(at: folder) }

    private func file(_ name: String) -> URL {
        folder.appending(path: name.replacingOccurrences(of: "/", with: "-") + ".json", directoryHint: .notDirectory)
    }
}
