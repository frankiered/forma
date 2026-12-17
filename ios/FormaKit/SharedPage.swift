import Foundation

/// One page from the share sheet or the in-app browser. `html` is nil when only a link was shared.
struct SharedPage: Codable, Equatable {
    var url: String
    var title: String
    var html: String?
}

enum PageText {
    /// The contract counts characters. The host refuses a request body over 4.5 MB, so the encoded size has its own limit.
    static let maxCharacters = 3_500_000
    static let maxBytes = 4_200_000

    /// Returns the page, made smaller only when it is too large to send. Styles and drawings go first, because no product facts live there.
    static func fit(_ html: String, characters: Int = maxCharacters, bytes: Int = maxBytes) -> String {
        if fits(html, characters, bytes) { return html }
        var page = html
        for pattern in ["(?s)<style\\b[^>]*>.*?</style>", "(?s)<svg\\b[^>]*>.*?</svg>", "data:image/[^\"')\\s]+"] {
            page = page.replacingOccurrences(of: pattern, with: "", options: [.regularExpression, .caseInsensitive])
            if fits(page, characters, bytes) { return page }
        }
        page = String(decoding: page.utf16.prefix(characters), as: UTF16.self)
        while !fits(page, characters, bytes) {
            page = String(decoding: page.utf16.prefix(page.utf16.count * 9 / 10), as: UTF16.self)
        }
        return page
    }

    private static func fits(_ html: String, _ characters: Int, _ bytes: Int) -> Bool {
        html.utf16.count <= characters && encodedSize(html) <= bytes
    }

    /// The size inside a JSON body, where quotes, backslashes and line breaks take two bytes.
    private static func encodedSize(_ html: String) -> Int {
        html.utf8.reduce(into: 0) { size, byte in
            switch byte {
            case 0x22, 0x5C, 0x0A, 0x0D, 0x09: size += 2
            case 0..<0x20: size += 6
            default: size += 1
            }
        }
    }
}
