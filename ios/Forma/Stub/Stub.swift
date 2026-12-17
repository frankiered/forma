#if DEBUG
import Foundation

/// A stand-in for the service, for UI tests and for looking around without one. It is never part of a release build.
///
/// `-FormaStub signedOut` and `-FormaStub signedIn` start fresh. `-FormaStub keep` goes on from the last launch.
/// A launch by link carries no arguments, so the last mode holds for ten minutes. `-FormaStub off` ends it.
/// `-FormaStubOffline YES` starts without a network.
enum Stub {
    private static let folder = URL.temporaryDirectory.appending(path: "Stub", directoryHint: .isDirectory)
    private static let holdKey = "FormaStubUntil"
    @MainActor private static weak var connection: Connection?

    @MainActor static var surroundings: Surroundings? {
        let defaults = UserDefaults.standard
        var mode = defaults.string(forKey: "FormaStub")
        if mode == nil, let until = defaults.object(forKey: holdKey) as? Date, until > .now { mode = "keep" }
        guard let mode, mode != "off" else {
            defaults.removeObject(forKey: holdKey)
            return nil
        }
        defaults.set(Date.now.addingTimeInterval(600), forKey: holdKey)

        let vault = Vault(folder: folder.appending(path: "Vault", directoryHint: .isDirectory))
        let secrets = FileSecrets(file: folder.appending(path: "tokens.json", directoryHint: .notDirectory))
        if mode != "keep" {
            try? FileManager.default.removeItem(at: folder)
            if mode == "signedIn" { try? secrets.write(StubServer.fixtureData("tokens")) }
        }
        StubServer.shared.start(in: folder)
        StubServer.shared.setOnline(!defaults.bool(forKey: "FormaStubOffline"))
        let session = APIClient.privateSession(protocols: [StubProtocol.self])
        return Surroundings(site: URL(string: "https://service.example")!, session: session, pictureSession: session, secrets: secrets, vault: vault, watchesNetwork: false)
    }

    /// UI tests switch the network off and on from their own process.
    @MainActor static func listen(_ connection: Connection) {
        self.connection = connection
        connection.change(to: StubServer.shared.isOnline)
        for name in ["offline", "online"] {
            CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, name, _, _ in
                let text = name.map { $0.rawValue as String } ?? ""
                let isOnline = text.hasSuffix(".online")
                StubServer.shared.setOnline(isOnline)
                Task { @MainActor in Stub.connection?.change(to: isOnline) }
            }, "app.forma.stub.\(name)" as CFString, nil, .deliverImmediately)
        }
    }
}

/// The stand-in's made-up tokens. Real ones are only ever in the Keychain.
private struct FileSecrets: SecretStore {
    let file: URL
    func read() throws -> Data? { try? Data(contentsOf: file) }
    func write(_ data: Data) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: file)
    }
    func delete() throws { try? FileManager.default.removeItem(at: file) }
}

/// Answers every request from inside the app.
final class StubProtocol: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        guard let url = request.url, StubServer.shared.isOnline else {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            return
        }
        let answer = StubServer.shared.answer(request, at: url)
        guard let response = HTTPURLResponse(url: url, statusCode: answer.status, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": answer.type]) else { return }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: answer.data)
        client?.urlProtocolDidFinishLoading(self)
    }
}
#endif
