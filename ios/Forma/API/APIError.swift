import Foundation

/// A refusal in words a person can read. The service writes most of them.
struct APIError: Error, Equatable, LocalizedError {
    enum Code: String, OpenWord {
        case signedOut = "signed_out", forbidden, notFound = "not_found", invalid, conflict, tooLarge = "too_large", rateLimited = "rate_limited", offline, unavailable, failed
        static let fallback = Code.failed
    }
    var code: Code
    var message: String
    var status: Int?
    var retryAfter: Double?
    /// With a conflict: the newer record.
    var current: JSONValue?

    var errorDescription: String? { message }
    /// The service may or may not have done the work, so the same request may be sent again with the same key.
    var isUnanswered: Bool { status == nil || (status ?? 0) >= 500 }
    var isOffline: Bool { code == .offline && status == nil }

    static let offline = APIError(code: .offline, message: "You are offline. This needs a connection.")
    static let signedOut = APIError(code: .signedOut, message: "You were signed out. Sign in again to go on.", status: 401)

    private struct Body: Decodable {
        struct Detail: Decodable {
            let code: Code
            let message: String
            let retryAfter: Double?
            let current: JSONValue?
        }
        let error: Detail
    }

    /// Reads the service's own error. Returns nil when something else answered, such as the host.
    static func read(_ data: Data, status: Int) -> APIError? {
        guard let detail = try? JSONDecoder().decode(Body.self, from: data).error else { return nil }
        return APIError(code: detail.code, message: detail.message, status: status, retryAfter: detail.retryAfter, current: detail.current)
    }

    static func unknown(status: Int) -> APIError {
        switch status {
        case 413: APIError(code: .tooLarge, message: "That was too large to send.", status: status)
        case 429: APIError(code: .rateLimited, message: "That was too many requests at once. Wait a minute, then try again.", status: status)
        case 500...: APIError(code: .unavailable, message: "\(AppInfo.name) is not answering right now. Try again in a moment.", status: status)
        default: APIError(code: .failed, message: "\(AppInfo.name) refused that (\(status)).", status: status)
        }
    }
}

extension Error {
    /// Nil when the person left the screen, because then nothing went wrong.
    var words: String? {
        if self is CancellationError { return nil }
        if let problem = self as? APIError { return problem.message }
        return localizedDescription
    }
}
