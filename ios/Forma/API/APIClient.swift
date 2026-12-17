import Foundation

/// Talks to the service. Holds the sign-in, renews it once when several requests find it expired, and repeats only what is safe to repeat.
actor APIClient {
    static let attempts = 3

    private let site: URL
    private let session: URLSession
    private let secrets: SecretStore
    private let pause: @Sendable (Int) async -> Void
    private var tokens: Tokens?
    private var renewal: Task<Tokens, Error>?
    /// Keys of requests that got no answer. The same request sent again by the person uses the same key.
    private var unanswered: [String: String] = [:]
    private var onSignedOut: (@Sendable () -> Void)?

    init(site: URL, session: URLSession, secrets: SecretStore, pause: @escaping @Sendable (Int) async -> Void = APIClient.shortPause) {
        self.site = site
        self.session = session
        self.secrets = secrets
        self.pause = pause
        tokens = (try? secrets.read()).flatMap { try? JSONDecoder().decode(Tokens.self, from: $0) }
    }

    static let shortPause: @Sendable (Int) async -> Void = { attempt in
        try? await Task.sleep(for: .milliseconds(400 * attempt * attempt))
    }

    /// Private answers are never written to the shared web cache.
    static func privateSession(protocols: [AnyClass] = []) -> URLSession {
        let setup = URLSessionConfiguration.ephemeral
        setup.urlCache = nil
        setup.httpCookieStorage = nil
        setup.httpShouldSetCookies = false
        setup.requestCachePolicy = .reloadIgnoringLocalCacheData
        if !protocols.isEmpty { setup.protocolClasses = protocols }
        return URLSession(configuration: setup)
    }

    // Sign-in -----------------------------------------------------------------------

    var me: Me? { tokens?.me }

    func whenSignedOut(_ handler: @escaping @Sendable () -> Void) { onSignedOut = handler }

    func signIn(with tokens: Tokens) throws {
        try secrets.write(JSONEncoder().encode(tokens))
        self.tokens = tokens
    }

    func forget() {
        renewal?.cancel()
        renewal = nil
        tokens = nil
        unanswered = [:]
        try? secrets.delete()
    }

    // Requests ----------------------------------------------------------------------

    func send<Answer: Decodable>(_ call: Call<Answer>) async throws -> Answer {
        let data = try await data(for: call.raw)
        do {
            return try JSONDecoder().decode(Answer.self, from: data)
        } catch {
            throw APIError(code: .failed, message: "\(AppInfo.name) sent an answer this version does not understand. The app may need an update.", status: 200)
        }
    }

    func data(for call: RawCall) async throws -> Data {
        guard call.isPost else { return try await perform(call, key: nil) }
        let fingerprint = call.fingerprint
        let key = call.key ?? unanswered[fingerprint] ?? UUID().uuidString.lowercased()
        do {
            let data = try await perform(call, key: key)
            unanswered[fingerprint] = nil
            return data
        } catch {
            let answered = (error as? APIError).map { !$0.isUnanswered } ?? false
            unanswered[fingerprint] = answered ? nil : key
            throw error
        }
    }

    private func perform(_ call: RawCall, key: String?) async throws -> Data {
        var token = try await currentToken(for: call)
        var renewed = false
        var attempt = 1
        while true {
            let answer: (data: Data, status: Int)
            do {
                answer = try await exchange(call, key: key, token: token)
            } catch let error as URLError {
                if error.code == .cancelled { throw CancellationError() }
                guard call.mayRepeat, attempt < Self.attempts, Self.isPassing(error) else { throw Self.problem(for: error) }
                await pause(attempt)
                attempt += 1
                continue
            }
            if (200..<300).contains(answer.status) { return answer.data }
            if answer.status == 401, call.needsSignIn {
                guard !renewed, let stale = token else { throw endSession() }
                renewed = true
                token = try await renew(replacing: stale)
                continue
            }
            if let refusal = APIError.read(answer.data, status: answer.status) { throw refusal }
            guard [502, 503, 504].contains(answer.status), call.mayRepeat, attempt < Self.attempts else { throw APIError.unknown(status: answer.status) }
            await pause(attempt)
            attempt += 1
        }
    }

    private func exchange(_ call: RawCall, key: String?, token: String?) async throws -> (data: Data, status: Int) {
        let (data, response) = try await session.data(for: request(for: call, key: key, token: token))
        return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
    }

    private func request(for call: RawCall, key: String?, token: String?) throws -> URLRequest {
        var parts = URLComponents(url: site.appendingPathComponent("api/v1\(call.path)"), resolvingAgainstBaseURL: false)
        if !call.query.isEmpty {
            parts?.queryItems = call.query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
            // A plus sign would reach the service as a space.
            let query = parts?.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
            parts?.percentEncodedQuery = query
        }
        guard let url = parts?.url else { throw APIError(code: .failed, message: "The address of the service is not right.") }
        var request = URLRequest(url: url, timeoutInterval: call.timeout)
        request.httpMethod = call.method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let key { request.setValue(key, forHTTPHeaderField: "Idempotency-Key") }
        if let upload = call.upload {
            let form = MultipartForm(upload)
            request.setValue(form.contentType, forHTTPHeaderField: "Content-Type")
            request.httpBody = form.body
        } else if let body = call.body {
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.withoutEscapingSlashes]
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try encoder.encode(body)
        }
        return request
    }

    // Renewal -----------------------------------------------------------------------

    private func currentToken(for call: RawCall) async throws -> String? {
        guard call.needsSignIn else { return nil }
        guard let tokens else { throw APIError.signedOut }
        if tokens.expires.timeIntervalSinceNow < 20 { return try await renew(replacing: tokens.accessToken) }
        return tokens.accessToken
    }

    /// Every request that meets an expired sign-in waits for the same renewal.
    private func renew(replacing stale: String) async throws -> String {
        guard let held = tokens else { throw APIError.signedOut }
        if held.accessToken != stale { return held.accessToken }
        if let renewal { return try await renewal.value.accessToken }
        let task = Task { try await self.fetchTokens(held.refreshToken) }
        renewal = task
        return try await task.value.accessToken
    }

    private func fetchTokens(_ refreshToken: String) async throws -> Tokens {
        defer { renewal = nil }
        do {
            let fresh = try await send(API.refresh(refreshToken))
            // Signing out while waiting must not bring the old sign-in back.
            guard tokens != nil else { throw APIError.signedOut }
            try signIn(with: fresh)
            return fresh
        } catch let error as APIError where Self.endsSession(error) {
            throw endSession()
        }
    }

    /// The service no longer accepts the sign-in. Being offline is not a reason to sign out.
    private static func endsSession(_ error: APIError) -> Bool {
        switch error.code {
        case .signedOut, .forbidden, .invalid, .notFound: true
        default: false
        }
    }

    private func endSession() -> APIError {
        if tokens != nil {
            forget()
            onSignedOut?()
        }
        return .signedOut
    }

    // Network problems ----------------------------------------------------------------

    private static func isPassing(_ error: URLError) -> Bool {
        [.timedOut, .networkConnectionLost, .cannotConnectToHost, .dnsLookupFailed].contains(error.code)
    }

    private static func problem(for error: URLError) -> APIError {
        switch error.code {
        case .notConnectedToInternet, .networkConnectionLost, .dataNotAllowed, .internationalRoamingOff, .cannotFindHost, .dnsLookupFailed: .offline
        case .timedOut: APIError(code: .offline, message: "\(AppInfo.name) took too long to answer. Try again.")
        case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateHasUnknownRoot:
            APIError(code: .failed, message: "The connection to \(AppInfo.name) could not be trusted, so nothing was sent.")
        default: APIError(code: .offline, message: "\(AppInfo.name) could not be reached. Check your connection.")
        }
    }
}

struct MultipartForm {
    let contentType: String
    let body: Data

    init(_ upload: Upload, boundary: String = "forma-\(UUID().uuidString)") {
        contentType = "multipart/form-data; boundary=\(boundary)"
        var data = Data()
        for (name, value) in upload.fields.sorted(by: { $0.key < $1.key }) {
            data.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        data.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(upload.fileName)\"\r\nContent-Type: \(upload.mimeType)\r\n\r\n".utf8))
        data.append(upload.data)
        data.append(Data("\r\n--\(boundary)--\r\n".utf8))
        body = data
    }
}
