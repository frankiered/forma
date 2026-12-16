import Foundation

struct BodyPair: Codable, Hashable {
    var left: Double?
    var right: Double?
}

struct BodyData: Codable, Hashable {
    var context: [String: JSONValue]
    var values: [String: Double?]
    var pairs: [String: BodyPair]
    var unknown: [String]

    static let blank = BodyData(context: [:], values: [:], pairs: [:], unknown: [])
}

struct BodySnapshot: Codable, Hashable, Identifiable {
    let id: String
    let version: Int
    let createdAt: String
    let label: String
    let measuredOn: String?
    let notes: String
    let data: BodyData
}

struct GarmentMeasurement: Codable, Hashable, Identifiable {
    let field: String
    let label: String
    let cm: Double
    let originalValue: Double
    let originalUnit: LengthUnit
    let method: MeasureMethod
    let landmark: Landmark
    let reliability: Reliability
    let washState: String
    let source: String

    var id: String { field }
}

struct GarmentPhoto: Codable, Hashable, Identifiable {
    let id: String
    let caption: String
    let url: String
    let expiresAt: String
}

struct Wear: Codable, Hashable, Identifiable {
    let id: String
    let wornOn: String
    let ratings: [String: Int]
    let overall: Double?
    let movement: String
    let rideUp: Int?
    let notes: String
}

struct Wash: Codable, Hashable, Identifiable {
    let id: String
    let washedOn: String
    let method: String
    let notes: String
}

struct Garment: Codable, Hashable, Identifiable {
    let id: String
    let version: Int
    let createdAt: String
    let name: String
    let brand: String
    let reference: String
    let labelSize: String
    let category: GarmentCategory
    let colour: String
    let composition: String
    let stretch: Stretch
    let cut: Cut
    let hemType: Hem
    let washState: String
    let isReference: Bool
    let overall: Double?
    let feedback: [String: Int]
    let currentFeedback: [String: Int]
    let notes: String
    let measurements: [GarmentMeasurement]
    let photos: [GarmentPhoto]
    let wears: [Wear]
    let washes: [Wash]
}
