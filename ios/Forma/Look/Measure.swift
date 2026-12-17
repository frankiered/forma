import Foundation

/// Lengths are kept in centimeters and shown in the unit the person chose. The rounding matches the website.
enum Measure {
    static func value(_ cm: Double, _ unit: LengthUnit) -> Double { unit == .inch ? cm / 2.54 : cm }
    static func cm(_ value: Double, _ unit: LengthUnit) -> Double { unit == .inch ? value * 2.54 : value }

    static func number(_ cm: Double, _ unit: LengthUnit) -> String {
        let factor = unit == .inch ? 100.0 : 10.0
        let steady = (value(cm, unit) * 1_000_000).rounded() / 1_000_000
        return plain((steady * factor).rounded() / factor)
    }
    static func length(_ cm: Double?, _ unit: LengthUnit, orElse missing: String = "Not published") -> String {
        cm.map { "\(number($0, unit)) \(unit.rawValue)" } ?? missing
    }
    static func range(_ min: Double, _ max: Double, _ unit: LengthUnit) -> String {
        "\(number(min, unit))–\(number(max, unit)) \(unit.rawValue)"
    }
    static func difference(_ cm: Double, _ unit: LengthUnit) -> String {
        let text = number(abs(cm), unit)
        if Double(text) == 0 { return "0 \(unit.rawValue)" }
        return "\(cm > 0 ? "+" : "−")\(text) \(unit.rawValue)"
    }
    /// 52 and not 52.0.
    static func plain(_ value: Double) -> String {
        Int(exactly: value).map { String($0) } ?? String(value)
    }

    /// Reads a typed length. A comma works as a decimal point. Anything else gives nil, never zero.
    static func typed(_ text: String) -> Double? {
        let clean = text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        guard let value = Double(clean), value.isFinite, value > 0, value <= 1000 else { return nil }
        return value
    }
}
