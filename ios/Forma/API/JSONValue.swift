import Foundation

/// Any JSON. Used for request bodies, where an unknown value must be sent as null and not left out, and for settings that must survive a round trip.
enum JSONValue: Hashable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    static func optional(_ value: Double?) -> JSONValue { value.map { JSONValue.number($0) } ?? .null }
    static func optional(_ value: String?) -> JSONValue { value.map { JSONValue.string($0) } ?? .null }
    static func strings(_ values: [String]) -> JSONValue { .array(values.map { JSONValue.string($0) }) }
    static func ratings(_ values: [String: Int]) -> JSONValue { .object(values.mapValues { JSONValue.number(Double($0)) }) }

    var asBool: Bool? { if case .bool(let value) = self { value } else { nil } }
    var asNumber: Double? { if case .number(let value) = self { value } else { nil } }
    var asString: String? { if case .string(let value) = self { value } else { nil } }
    var asArray: [JSONValue]? { if case .array(let value) = self { value } else { nil } }
    var asObject: [String: JSONValue]? { if case .object(let value) = self { value } else { nil } }

    /// Reading a field that is not there gives null. Writing to anything but an object starts a new one.
    subscript(key: String) -> JSONValue {
        get { asObject?[key] ?? .null }
        set {
            var fields = asObject ?? [:]
            fields[key] = newValue
            self = .object(fields)
        }
    }

    init(encoding value: some Encodable) throws {
        self = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(value))
    }
    func decoded<T: Decodable>(as type: T.Type = T.self) throws -> T {
        try JSONDecoder().decode(type, from: JSONEncoder().encode(self))
    }
}

extension JSONValue: Codable {
    init(from decoder: Decoder) throws {
        let box = try decoder.singleValueContainer()
        if box.decodeNil() {
            self = .null
        } else if let value = try? box.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? box.decode(Double.self) {
            self = .number(value)
        } else if let value = try? box.decode(String.self) {
            self = .string(value)
        } else if let value = try? box.decode([JSONValue].self) {
            self = .array(value)
        } else {
            self = .object(try box.decode([String: JSONValue].self))
        }
    }

    func encode(to encoder: Encoder) throws {
        var box = encoder.singleValueContainer()
        switch self {
        case .null: try box.encodeNil()
        case .bool(let value): try box.encode(value)
        case .number(let value):
            if let whole = Int(exactly: value) { try box.encode(whole) } else { try box.encode(value) }
        case .string(let value): try box.encode(value)
        case .array(let value): try box.encode(value)
        case .object(let value): try box.encode(value)
        }
    }
}

extension JSONValue: ExpressibleByStringLiteral, ExpressibleByBooleanLiteral, ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral, ExpressibleByArrayLiteral, ExpressibleByDictionaryLiteral {
    init(stringLiteral value: String) { self = .string(value) }
    init(booleanLiteral value: Bool) { self = .bool(value) }
    init(integerLiteral value: Int) { self = .number(Double(value)) }
    init(floatLiteral value: Double) { self = .number(value) }
    init(arrayLiteral elements: JSONValue...) { self = .array(elements) }
    init(dictionaryLiteral elements: (String, JSONValue)...) {
        self = .object(Dictionary(elements, uniquingKeysWith: { _, last in last }))
    }
}
