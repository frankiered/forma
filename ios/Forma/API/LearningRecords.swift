import Foundation

struct RegionReview: Codable, Hashable {
    let region: String
    let label: String
    let predicted: String
    let felt: Double
    let agrees: Bool
}

struct Outcome: Codable, Hashable, Identifiable {
    let id: String
    let createdAt: String
    let productId: String
    let productTitle: String
    let size: String
    let colour: String
    let decision: Decision
    let happenedOn: String
    let ratings: [String: Int]
    let overall: Double?
    let movement: String
    let rideUp: Int?
    let notes: String
    let garmentId: String?
    let predictedFirst: Bool
    let verdict: Verdict?
    let review: [RegionReview]
}

struct VerdictCount: Codable, Hashable {
    let verdict: Verdict
    let tees: Int
    let kept: Int
    let returned: Int
}

struct OutcomeReport: Codable, Hashable {
    let unseen: Int
    let regionsChecked: Int
    let regionsAgreed: Int
    let byVerdict: [VerdictCount]
}

struct OutcomeList: Codable, Hashable {
    let items: [Outcome]
    let report: OutcomeReport
}

struct Suggestion: Codable, Hashable, Identifiable {
    let id: String
    let field: String
    let label: String
    let fabric: Stretch
    let before: Band
    let after: Band
    let reason: String
}

struct FitHistory: Codable, Hashable {
    let version: Int
    let reason: String
    let createdAt: String
}

/// The settings stay as plain JSON, so a field added by the service later is sent back untouched.
struct FitSettings: Codable, Hashable {
    let version: Int
    let parent: Int?
    var settings: JSONValue
    let history: [FitHistory]
}

struct FitState: Codable, Hashable {
    let current: FitSettings
    let suggestions: [Suggestion]
}

struct Assistant: Codable, Hashable, Identifiable {
    struct Manual: Codable, Hashable {
        let label: String
        let openUrl: String
    }
    struct Automatic: Codable, Hashable {
        let available: Bool
        let reason: String
        let readMore: String
    }
    let id: String
    let name: String
    let manual: Manual
    let automatic: Automatic
}

struct ChatRequest: Codable, Hashable, Identifiable {
    let id: String
    let provider: String
    let prompt: String
    let openUrl: String
    let leftOut: [String]
    let createdAt: String
}

struct ChatAnswer: Codable, Hashable {
    struct Item: Codable, Hashable, Identifiable {
        let key: String
        let productId: String?
        let label: String
        let value: String
        let sourceUrl: String
        let quote: String
        let status: String
        let why: String

        var id: String { key }
    }
    struct Idea: Codable, Hashable {
        let url: String
        let title: String
        let why: String
    }
    let handoffId: String
    let kind: String
    let items: [Item]
    let suggestions: [Idea]
    let note: String
}

struct Added: Decodable { let added: Int }
