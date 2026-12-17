import Foundation

struct StoreRef: Codable, Hashable {
    let id: String
    let name: String
}

struct Variant: Codable, Hashable {
    let colour: String
    let size: String
    let price: Double?
    let currency: String
    let availability: Availability
    let note: String
    let url: String
    let checkedAt: String
}

struct Band: Codable, Hashable {
    var min: Double
    var max: Double
}

struct FabricBand: Codable, Hashable {
    let fabric: Stretch
    let min: Double
    let max: Double
}

struct Graded: Codable, Hashable {
    let level: Level
    let reasons: [String]
}

/// A number nobody measured, worked out from size charts and similar pieces. Two thirds of them are nearer than `sd`.
struct Estimate: Codable, Hashable {
    let cm: Double
    let sd: Double
    let why: String
}

/// What should fit, where you have no trial range for it.
struct Aim: Codable, Hashable {
    let min: Double
    let max: Double
    let from: String
}

struct FieldView: Codable, Hashable, Identifiable {
    let field: String
    let label: String
    let cm: Double?
    let bands: [FabricBand]
    let position: Position
    let ownedCm: Double?
    let differenceCm: Double?
    let comparable: Bool
    let landmark: Landmark?
    let estimate: Estimate?
    let aim: Aim?

    var id: String { field }
}

struct NearestTee: Codable, Hashable {
    let garmentId: String
    let label: String
    let claim: String
    let sameFabric: Bool?
}

struct Risk: Codable, Hashable {
    let code: String
    let severity: Severity
    let text: String
}

struct SizeAnalysis: Codable, Hashable, Identifiable {
    let size: String
    let verdict: Verdict
    let verdictText: String
    /// From 0 to 1. Nil where there is no answer.
    let likelihood: Double?
    let basis: Basis?
    let summary: String
    let compromise: String
    let reasons: [String]
    let score: Double?
    let scoreRange: [Double]?
    let withheldBecause: String?
    let coverage: Double
    let evidence: Graded
    let confidence: Graded
    let silhouette: String
    let nearest: NearestTee?
    let fields: [FieldView]
    let risks: [Risk]
    let shape: [String]
    let missing: [String]
    let alterations: [String]

    var id: String { size }
}

struct OwnedRef: Codable, Hashable {
    let garmentId: String
    let label: String
}

/// Sizes that the numbers cannot tell apart, the trimmer first.
struct Between: Codable, Hashable {
    let sizes: [String]
    let text: String
}

struct Analysis: Codable, Hashable {
    let calibrated: Bool
    let engineVersion: String
    let closestSize: String?
    let provisional: Bool
    let goodBuy: Bool
    let headline: String
    let sentence: String
    let verdict: Verdict
    let sizes: [SizeAnalysis]
    let notes: [String]
    let unranked: [String]
    let between: Between?
    let bodyGuidance: String?
    let settle: [String]
    let questionForShop: String
    let owned: OwnedRef?
}

struct ProductSummary: Codable, Hashable, Identifiable {
    let id: String
    let version: Int
    let createdAt: String
    let updatedAt: String
    let title: String
    let brand: String
    let store: StoreRef?
    let url: String?
    let category: GarmentCategory
    let condition: Condition
    let seller: String?
    let imageUrl: String?
    let priceFrom: Double?
    let priceTo: Double?
    let currency: String
    let availability: Availability
    let checkedAt: String?
    let stale: Bool
    let verdict: Verdict
    let likelihood: Double?
    let basis: Basis?
    let closestSize: String?
    let headline: String
}

struct ProductMeasurement: Codable, Hashable, Identifiable {
    let id: String
    let size: String
    let field: String
    let label: String
    let cm: Double
    let originalValue: Double
    let originalUnit: LengthUnit
    let method: MeasureMethod
    let landmark: Landmark
    let reliability: Reliability
    let origin: String
    let chosen: Bool
    let inUse: Bool
    let excerpt: String
    let sourceUrl: String
    let fetchedAt: String
}

struct Disagreement: Codable, Hashable {
    let size: String
    let field: String
    let label: String
    let settled: Bool
    let optionIds: [String]
}

struct Evidence: Codable, Hashable {
    let field: String
    let value: String
    let excerpt: String
    let sourceUrl: String
    let reliability: Reliability
    let fetchedAt: String
    let editedByYou: Bool
}

struct LeftOut: Codable, Hashable {
    let what: String
    let why: String
}

struct Measurable: Codable, Hashable, Identifiable {
    let key: String
    let label: String
    let how: String
    let loop: Bool

    var id: String { key }
}

struct Chosen: Codable, Hashable {
    let colour: String
    let size: String
}

struct Product: Codable, Hashable, Identifiable {
    let id: String
    let version: Int
    let createdAt: String
    let updatedAt: String
    let title: String
    let brand: String
    let store: StoreRef?
    let url: String?
    let category: GarmentCategory
    let condition: Condition
    let seller: String?
    let imageUrl: String?
    let priceFrom: Double?
    let priceTo: Double?
    let currency: String
    let availability: Availability
    let checkedAt: String?
    let stale: Bool
    let reference: String
    let styleCode: String
    let composition: String
    let stretch: Stretch
    let cut: Cut
    let hemType: Hem
    let fitText: String
    let notes: String
    let country: String
    let images: [String]
    let colours: [String]
    let sizes: [String]
    let variants: [Variant]
    let measurements: [ProductMeasurement]
    let disagreements: [Disagreement]
    let evidence: [Evidence]
    let importNotes: [String]
    let leftOut: [LeftOut]
    let measurable: [Measurable]
    let chosen: Chosen?
    let analysis: Analysis

    func analysis(for size: String) -> SizeAnalysis? { analysis.sizes.first { $0.size == size } }

    /// The offer for one color and size. A shop may list a size without naming the color.
    func offer(colour: String, size: String) -> Variant? {
        let sized = variants.filter { $0.size == size }
        return sized.first { $0.colour == colour } ?? (colour.isEmpty ? sized.first : nil)
    }

    var summary: ProductSummary {
        let closest = analysis.closestSize.flatMap { analysis(for: $0) }
        return ProductSummary(
            id: id, version: version, createdAt: createdAt, updatedAt: updatedAt, title: title, brand: brand, store: store, url: url, category: category,
            condition: condition, seller: seller, imageUrl: imageUrl, priceFrom: priceFrom, priceTo: priceTo, currency: currency, availability: availability,
            checkedAt: checkedAt, stale: stale, verdict: analysis.verdict, likelihood: closest?.likelihood, basis: closest?.basis, closestSize: analysis.closestSize, headline: analysis.headline
        )
    }
}
