import Foundation

struct Job: Codable, Hashable, Identifiable {
    enum Status: String, OpenWord {
        case queued, running, waiting, done, failed, cancelled
        static let fallback = Status.running
    }
    enum Code: String, OpenWord {
        case ok, needsPage = "needs_page", blocked, robots, notAProduct = "not_a_product", notFound = "not_found", rateLimited = "rate_limited", network, paused, cancelled, failed
        static let fallback = Code.failed
    }
    let id: String
    let kind: String
    let status: Status
    let message: String
    let code: Code
    /// The page waits for the reader on the owner's computer. If that opens it, this same job ends with a product.
    let atHome: Bool
    let url: String?
    let store: StoreRef?
    let productId: String?
    let attempts: Int
    let retryAt: String?
    let createdAt: String
    let updatedAt: String

    var isActive: Bool { status == .queued || status == .running || status == .waiting }
    /// The shop answers only a person's own browser, so the page the person has open is the way in.
    var wantsPage: Bool { !isActive && productId == nil && [.needsPage, .blocked, .robots].contains(code) }
}

struct SearchFilters: Codable, Hashable {
    var brand = ""
    var colour = ""
    var composition = ""
    var hem = ""
    var size = ""
    var maxPrice = ""
    var currency = "USD"
    var inStockOnly = false
    var condition = "any"
    var stores: [String] = []
}

struct SearchHit: Codable, Hashable {
    let productId: String?
    let url: String
    let title: String
    let brand: String
    let store: StoreRef?
    let imageUrl: String?
    let composition: String
    let hemType: Hem
    let condition: Condition
    let priceFrom: Double?
    let currency: String
    let colours: [String]
    let sizesInStock: [String]
    let availability: Availability
    let checkedAt: String?
    let match: String
    let notConfirmed: [String]
    let verdict: Verdict?
    let closestSize: String?
    /// The size to try, how likely it fits and why.
    let fit: LikelyFit?
}

struct LikelyFit: Codable, Hashable {
    /// For reading: it may be two sizes, or a waist without its length.
    let size: String
    let likelihood: Double
    let basis: Basis
    /// The answer in a sentence, and what it rests on.
    let text: String
    let rests: String
    let why: String
    let soldOut: Bool
}

struct UncheckedLink: Codable, Hashable {
    let url: String
    let title: String
    let reason: String
    let store: StoreRef?
}

struct StoreSearch: Codable, Hashable {
    let store: StoreRef
    let url: String
}

struct SearchState: Codable, Hashable {
    let job: Job
    let understood: SearchFilters
    let saved: [SearchHit]
    let live: [SearchHit]
    let unverified: [UncheckedLink]
    let openAtStore: [StoreSearch]
    let messages: [String]
    /// Pieces before and after narrowing. `live` holds the first of them.
    let found: Int
    let total: Int
    let facets: Facets
}

/// One thing to choose, and how many pieces it would show with the other choices as they are.
struct FacetChoice: Codable, Hashable, Identifiable {
    let value: String
    let label: String
    let count: Int

    var id: String { value }
}

struct PriceSpan: Codable, Hashable {
    let min: Double?
    let max: Double?
}

struct Facets: Codable, Hashable {
    let stores: [FacetChoice]
    let brands: [FacetChoice]
    let colours: [FacetChoice]
    let sizes: [FacetChoice]
    let conditions: [FacetChoice]
    let inStock: Int
    let mySize: Int
    let likely: Int
    let price: PriceSpan
}

struct PastSearch: Codable, Hashable, Identifiable {
    let id: String
    let text: String
    let createdAt: String
}

struct Capability: Codable, Hashable {
    enum Status: String, OpenWord {
        case verified, partial, blocked, unavailable, untested
        static let fallback = Status.untested
    }
    let status: Status
    let note: String
    let checkedAt: String?
}

struct Capabilities: Codable, Hashable {
    let discovery: Capability
    let reading: Capability
    let sizes: Capability
    let availability: Capability
    let measurements: Capability

    enum CodingKeys: String, CodingKey {
        case discovery, reading = "import", sizes, availability, measurements
    }
}

struct Store: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    let group: String
    let home: String
    let condition: Condition
    let searchUrl: String?
    let capabilities: Capabilities
}

struct StoreList: Decodable {
    let items: [Store]
    let totals: [String: Double]
}

struct Offer: Codable, Hashable {
    let price: Double?
    let currency: String
    let availability: Availability
    let checkedAt: String?
    let stale: Bool
    let url: String
}

struct SavedItem: Codable, Hashable, Identifiable {
    let id: String
    let version: Int
    let createdAt: String
    let product: ProductSummary
    let size: String
    let colour: String
    var note: String
    let verdict: Verdict
    let sentence: String
    let predictedAt: String
    let offer: Offer?
}

struct ComparisonSide: Codable, Hashable {
    let product: ProductSummary
    let size: String
    let analysis: SizeAnalysis
}

struct ComparisonRow: Codable, Hashable, Identifiable {
    let field: String
    let label: String
    let aCm: Double?
    let bCm: Double?
    let ownedCm: Double?
    let differenceCm: Double?
    let comparable: Bool

    var id: String { field }
}

struct Comparison: Codable, Hashable {
    let a: ComparisonSide
    let b: ComparisonSide
    let owned: OwnedRef?
    let better: String
    let why: String
    let rows: [ComparisonRow]
}

struct Checkout: Codable, Hashable {
    let url: String
    let selects: String
    let colour: String
    let size: String
    let price: Double?
    let currency: String
    let availability: Availability
    let checkedAt: String?
    let stale: Bool
    let message: String
}

struct ChartNumber: Codable, Hashable {
    let size: String
    let field: String
    let label: String
    let cm: Double
    let originalValue: Double
    let originalUnit: LengthUnit
    let method: MeasureMethod
    let landmark: Landmark
    let excerpt: String
}

struct BodyRange: Codable, Hashable {
    let size: String
    let measure: String
    let minCm: Double
    let maxCm: Double
    let original: String
}

struct ChartResult: Codable, Hashable {
    let questions: [String]
    let measurements: [ChartNumber]
    let bodyRanges: [BodyRange]
    let leftOut: [LeftOut]
}
