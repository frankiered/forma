import CryptoKit
import Foundation

struct Upload: Sendable {
    var data: Data
    var fileName: String
    var mimeType: String
    var fields: [String: String]
}

struct RawCall: Sendable {
    var method: String
    var path: String
    var query: [String: String] = [:]
    var body: JSONValue?
    var upload: Upload?
    var needsSignIn = true
    /// Set when the caller keeps its own key, as the offline queue does.
    var key: String?
    var timeout: TimeInterval = 30

    var isPost: Bool { method == "POST" }
    /// A POST carries a key, so sending it again is safe. A change or a removal is sent once.
    var mayRepeat: Bool { isPost || method == "GET" }

    /// The same request gives the same text, so a second try can find the key of the first.
    var fingerprint: String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let body = self.body.flatMap { try? encoder.encode($0) } ?? upload?.data ?? Data()
        return "\(method) \(path) \(SHA256.hash(data: body))"
    }
}

/// One request and the kind of answer it gives.
struct Call<Answer: Decodable> {
    var raw: RawCall

    static func get(_ path: String, _ query: [String: String] = [:]) -> Call { Call(raw: RawCall(method: "GET", path: path, query: query)) }
    static func post(_ path: String, _ body: JSONValue = [:]) -> Call { Call(raw: RawCall(method: "POST", path: path, body: body)) }
    static func patch(_ path: String, _ body: JSONValue) -> Call { Call(raw: RawCall(method: "PATCH", path: path, body: body)) }
    static func put(_ path: String, _ body: JSONValue) -> Call { Call(raw: RawCall(method: "PUT", path: path, body: body)) }
    static func delete(_ path: String, _ query: [String: String] = [:]) -> Call { Call(raw: RawCall(method: "DELETE", path: path, query: query)) }

    func open() -> Call {
        var call = self
        call.raw.needsSignIn = false
        return call
    }
    func waiting(_ seconds: TimeInterval) -> Call {
        var call = self
        call.raw.timeout = seconds
        return call
    }
}
