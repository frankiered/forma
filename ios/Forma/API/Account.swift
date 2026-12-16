import Foundation

struct Done: Decodable { let ok: Bool }
struct Items<Item: Decodable>: Decodable { let items: [Item] }

struct Me: Codable, Hashable {
    let id: String
    let email: String
    let empty: Bool
}

struct Tokens: Codable, Equatable {
    let accessToken: String
    let refreshToken: String
    /// Seconds since 1970. Milliseconds are understood too.
    let expiresAt: Double
    let me: Me

    var expires: Date { Date(timeIntervalSince1970: expiresAt > 100_000_000_000 ? expiresAt / 1000 : expiresAt) }
}

struct SignInAnswer: Decodable {
    let me: Me
    let tokens: Tokens?
}

struct Preferences: Codable, Hashable {
    var unit: LengthUnit
    var country: String
    var currency: String
    var priceCap: Double?
    var hem: Hem
    var brands: [String]
    var usualSize: String
    var minimalBranding: Bool
    var styleGoal: String
    var offline: Bool
    var version: Int
}
