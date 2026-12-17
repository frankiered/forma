import Foundation

/// Finds the shop link in whatever was typed, pasted or shared.
enum LinkFinder {
    /// The first ordinary web address. Shop apps often share "Look at this https://..." as one text.
    static func link(in text: String) -> URL? {
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else { return nil }
        let whole = NSRange(text.startIndex..., in: text)
        for match in detector.matches(in: text, options: [], range: whole) {
            guard let found = match.url, let range = Range(match.range, in: text) else { continue }
            let typedPlain = text[range].lowercased().hasPrefix("http://")
            if let link = webAddress(found, keepsHTTP: typedPlain) { return link }
        }
        return nil
    }

    /// Only a public http or https address with a name for a host. The server checks again.
    static func webAddress(_ url: URL, keepsHTTP: Bool = true) -> URL? {
        guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: true),
              let scheme = parts.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let host = parts.host, host.contains("."), host.rangeOfCharacter(from: .letters) != nil,
              parts.user == nil, parts.password == nil, parts.port == nil
        else { return nil }
        // An address typed without a scheme is detected as http.
        if scheme == "http" && !keepsHTTP { parts.scheme = "https" }
        return parts.url
    }

    /// Two links to the same page give the same key, whatever the tracking says. The server decides in the end.
    static func key(for url: URL) -> String {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: true) else { return url.absoluteString }
        var host = (parts.host ?? "").lowercased()
        if host.hasPrefix("www.") { host.removeFirst(4) }
        var path = parts.path
        while path.hasSuffix("/") { path.removeLast() }
        let query = (parts.queryItems ?? [])
            .filter { !isTracking($0.name) }
            .map { "\($0.name)=\($0.value ?? "")" }
            .sorted()
            .joined(separator: "&")
        return "\(host)\(path)?\(query)"
    }

    private static let tracking: Set<String> = ["gclid", "fbclid", "msclkid", "dclid", "srsltid", "mc_cid", "mc_eid", "igshid", "ref", "referrer", "cmpid"]
    private static func isTracking(_ name: String) -> Bool {
        let name = name.lowercased()
        return name.hasPrefix("utm_") || tracking.contains(name)
    }
}
