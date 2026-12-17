import Foundation

/// A word from the service that may gain members later. An unknown one becomes `fallback` instead of breaking the whole answer.
protocol OpenWord: RawRepresentable, Codable, Hashable, CaseIterable, Sendable where RawValue == String {
    static var fallback: Self { get }
}

extension OpenWord {
    init(from decoder: Decoder) throws {
        let text = try decoder.singleValueContainer().decode(String.self)
        self = Self(rawValue: text) ?? Self.fallback
    }
}

enum LengthUnit: String, OpenWord {
    case cm, inch = "in"
    static let fallback = LengthUnit.cm
}
enum Stretch: String, OpenWord {
    case none, low, medium, high, unknown
    static let fallback = Stretch.unknown
}
enum Hem: String, OpenWord {
    case straight, curved, split, unknown
    static let fallback = Hem.unknown
}
enum Cut: String, OpenWord {
    case standard, unusual
    static let fallback = Cut.standard
}
enum MeasureMethod: String, OpenWord {
    case flatRested = "flat_rested", flatRetailer = "flat_retailer", circumferenceHalved = "circumference_halved", unstated, stretched
    static let fallback = MeasureMethod.unstated
}
enum Landmark: String, OpenWord {
    case same, similar, unknown, different
    static let fallback = Landmark.unknown
}
enum Reliability: String, OpenWord {
    case ownerMeasured = "owner_measured", retailerProduct = "retailer_product", manual, retailerGeneric = "retailer_generic"
    static let fallback = Reliability.manual
}
enum Availability: String, OpenWord {
    case inStock = "in_stock", outOfStock = "out_of_stock", unknown
    static let fallback = Availability.unknown
}
enum Condition: String, OpenWord {
    case new, used, mixed, unknown
    static let fallback = Condition.unknown
}
enum GarmentCategory: String, OpenWord {
    case tshirt, polo, shirt, knitwear, jacket, trousers, jeans, shorts
    static let fallback = GarmentCategory.tshirt
}
enum Verdict: String, OpenWord {
    case strong, tryFirst = "try_first", skip, insufficient
    static let fallback = Verdict.insufficient
}
/// What an answer rests on, the best first.
enum Basis: String, OpenWord {
    case measured, partlyMeasured = "partly_measured", sizeChart = "size_chart", label
    static let fallback = Basis.label
}
enum Level: String, OpenWord {
    case high, medium, low
    static let fallback = Level.low
}
enum Position: String, OpenWord {
    case within, above, below, depends, unknown, notScored = "not_scored"
    static let fallback = Position.unknown
}
enum Severity: String, OpenWord {
    case serious, caution, note
    static let fallback = Severity.note
}
enum Decision: String, OpenWord {
    case ordered, kept, returned, triedInStore = "tried_in_store"
    static let fallback = Decision.triedInStore
}
