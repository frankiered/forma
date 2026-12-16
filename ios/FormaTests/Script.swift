import Foundation
import XCTest
@testable import Forma

/// Plays the service for one test. Each request is recorded, and the reply is a closure.
final class Script: @unchecked Sendable {
    struct Request {
        let method: String
        let path: String
        let query: String
        let headers: [String: String]
        let body: JSONValue
        var key: String? { headers["Idempotency-Key"] }
        var token: String? { headers["Authorization"] }
        var call: String { "\(method) \(path)" }
    }
    typealias Reply = (Request) throws -> (status: Int, body: JSONValue)

    private let lock = NSLock()
    private var seen: [Request] = []
    private var reply: Reply

    init(_ reply: @escaping Reply) {
        self.reply = reply
        ScriptedProtocol.script = self
    }

    var requests: [Request] { lock.withLock { seen } }
    func calls(_ call: String) -> [Request] { requests.filter { $0.call == call } }
    func change(_ reply: @escaping Reply) { lock.withLock { self.reply = reply } }

    fileprivate func answer(_ request: URLRequest) throws -> (status: Int, body: JSONValue) {
        let path = (request.url?.path() ?? "").replacingOccurrences(of: "/api/v1", with: "")
        let body = (try? JSONDecoder().decode(JSONValue.self, from: request.wholeBody)) ?? .null
        let record = Request(method: request.httpMethod ?? "", path: path, query: request.url?.query() ?? "", headers: request.allHTTPHeaderFields ?? [:], body: body)
        lock.lock()
        seen.append(record)
        let reply = self.reply
        lock.unlock()
        return try reply(record)
    }

    func client(_ secrets: SecretStore = MemorySecrets(Fixture.tokens)) -> APIClient {
        APIClient(site: URL(string: "https://service.example")!, session: APIClient.privateSession(protocols: [ScriptedProtocol.self]), secrets: secrets, pause: { _ in })
    }
}

final class ScriptedProtocol: URLProtocol {
    nonisolated(unsafe) static var script: Script?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        do {
            guard let url = request.url, let script = Self.script else { throw URLError(.badURL) }
            let answer = try script.answer(request)
            let data = try JSONEncoder().encode(answer.body)
            let response = HTTPURLResponse(url: url, statusCode: answer.status, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "application/json"])!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }
}

/// Stands in for the Keychain where a test is about something else.
final class MemorySecrets: SecretStore, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?
    init(_ tokens: Tokens? = nil) { data = tokens.flatMap { try? JSONEncoder().encode($0) } }
    func read() throws -> Data? { lock.withLock { data } }
    func write(_ data: Data) throws { lock.withLock { self.data = data } }
    func delete() throws { lock.withLock { data = nil } }
}

enum Fixture {
    static func value(_ name: String) -> JSONValue { StubServer.fixture(name) }
    static func record<T: Decodable>(_ type: T.Type, _ name: String) throws -> T { try JSONDecoder().decode(type, from: StubServer.fixtureData(name)) }

    static let me = Me(id: "00000000-0000-4000-8000-000900000001", email: "owner@example.com", empty: false)
    static let tokens = Tokens(accessToken: "old", refreshToken: "refresh-1", expiresAt: 4_102_444_800, me: me)
    static var freshTokens: JSONValue {
        [
            "accessToken": "new", "refreshToken": "refresh-2", "expiresAt": 4_102_444_800,
            "me": ["id": .string(me.id), "email": .string(me.email), "role": "owner", "empty": false],
        ]
    }

    static func refusal(_ code: String, _ message: String, current: JSONValue? = nil) -> JSONValue {
        var error: JSONValue = ["code": .string(code), "message": .string(message)]
        if let current { error["current"] = current }
        return ["error": error]
    }

    static func savedItem(_ id: String, version: Int = 1, note: String = "", product: JSONValue? = nil) -> JSONValue {
        var item = value("saved")["items"].asArray![0]
        item["id"] = .string(id)
        item["version"] = .number(Double(version))
        item["note"] = .string(note)
        if let product { item["product"] = product }
        return item
    }

    static func vault() -> Vault {
        Vault(folder: URL.temporaryDirectory.appending(path: "test-\(UUID().uuidString)", directoryHint: .isDirectory))
    }
}

/// Waits for something that happens on its own soon.
@MainActor
func eventually(_ what: String, within seconds: Double = 5, file: StaticString = #filePath, line: UInt = #line, _ isTrue: () -> Bool) async {
    let end = Date.now.addingTimeInterval(seconds)
    while !isTrue() {
        guard Date.now < end else { return XCTFail("Never happened: \(what)", file: file, line: line) }
        try? await Task.sleep(for: .milliseconds(10))
    }
}
