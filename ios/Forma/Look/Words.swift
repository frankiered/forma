import Foundation

/// What the contract's words are called on screen. The wording matches `src/domain/words.ts`.
enum Words {
    static let locale = Locale(identifier: "en_US")

    static func money(_ amount: Double?, _ currency: String) -> String {
        guard let amount else { return "Price not confirmed" }
        return amount.formatted(.currency(code: currency.isEmpty ? "USD" : currency).locale(locale))
    }
    /// "sleeveOpening" becomes "Sleeve opening".
    static func spoken(_ key: String) -> String {
        let spaced = key.reduce(into: String()) { text, letter in
            if letter.isUppercase { text += " " }
            text += letter.lowercased()
        }.replacingOccurrences(of: "_", with: " ")
        return spaced.prefix(1).uppercased() + spaced.dropFirst()
    }
    static func host(_ link: String?) -> String {
        guard let link, let host = URL(string: link)?.host() else { return "" }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }
    static func count(_ number: Int, _ one: String, _ many: String) -> String { number == 1 ? "1 \(one)" : "\(number) \(many)" }
}

extension Verdict {
    var words: String {
        switch self {
        case .strong: "Strong match"
        case .tryFirst: "Try it first"
        case .skip: "Skip"
        case .insufficient: "Not enough data"
        }
    }
}
extension Basis {
    /// Nobody should take an estimate for a measurement.
    var words: String {
        switch self {
        case .measured: "Measured on this piece"
        case .partlyMeasured: "Partly measured, the rest estimated"
        case .sizeChart: "Estimated from a size chart"
        case .label: "Estimated from the label alone"
        }
    }
}
extension FieldView {
    /// The measured number, or else the estimate.
    var shownCm: Double? { cm ?? estimate?.cm }
    /// Where the number lies. Without a trial range it is held against what should fit.
    var placeWords: String? {
        guard bands.isEmpty, let aim else { return position.words }
        guard let at = shownCm else { return nil }
        if at >= aim.min, at <= aim.max { return aim.from == "body" ? "Right for your build" : "Like what you wear" }
        return at > aim.max ? "More than should fit" : "Less than should fit"
    }
}
extension Availability {
    var words: String {
        switch self {
        case .inStock: "In stock"
        case .outOfStock: "Sold out"
        case .unknown: "Stock not confirmed"
        }
    }
}
extension Decision {
    var words: String {
        switch self {
        case .ordered: "Ordered"
        case .kept: "Kept"
        case .returned: "Returned"
        case .triedInStore: "Tried in store"
        }
    }
}
extension Stretch {
    var words: String {
        switch self {
        case .unknown: "Not confirmed"
        case .none: "No stretch"
        case .low: "Barely stretches"
        case .medium: "Stretches moderately"
        case .high: "Very stretchy"
        }
    }
}
extension Hem {
    var words: String { self == .unknown ? "Not stated" : rawValue.capitalized }
}
extension Cut {
    var words: String { self == .standard ? "Standard" : "Unusual" }
}
extension MeasureMethod {
    var words: String {
        switch self {
        case .flatRested: "Flat, rested"
        case .flatRetailer: "Flat, by the shop"
        case .circumferenceHalved: "Circumference, halved"
        case .unstated: "Method not stated"
        case .stretched: "Stretched"
        }
    }
}
extension Landmark {
    var words: String {
        switch self {
        case .same: "Same points as yours"
        case .similar: "Similar points"
        case .unknown: "Points not confirmed"
        case .different: "Different points"
        }
    }
}
extension Reliability {
    var words: String {
        switch self {
        case .ownerMeasured: "Your tape"
        case .manual: "Typed in"
        case .retailerProduct: "Product page"
        case .retailerGeneric: "Brand-wide chart"
        }
    }
}
extension Position {
    /// Nil when there is nothing to say.
    var words: String? {
        switch self {
        case .within: "In your range"
        case .above: "Above your range"
        case .below: "Below your range"
        case .depends: "Depends on the stretch"
        case .unknown: "Not published"
        case .notScored: nil
        }
    }
}
extension Level {
    var words: String { rawValue.capitalized }
}
extension Condition {
    var words: String {
        switch self {
        case .new: "New"
        case .used: "Secondhand"
        case .mixed: "New and secondhand"
        case .unknown: "Condition not stated"
        }
    }
}
extension LengthUnit {
    var words: String { self == .cm ? "Centimeters" : "Inches" }
}
extension Capability.Status {
    var words: String {
        switch self {
        case .verified: "Works"
        case .partial: "Works in part"
        case .blocked: "Refused by the store"
        case .unavailable: "Not offered"
        case .untested: "Not checked yet"
        }
    }
}

/// The parts of a tee a person can feel, and what each rating is called.
enum Region {
    static let all: [(key: String, label: String)] = [
        ("shoulders", "Shoulders"), ("upperBack", "Upper back"), ("chest", "Chest"), ("waist", "Midsection"), ("hemWidth", "Hem width"),
        ("biceps", "Biceps"), ("opening", "Sleeve opening"), ("sleeveLength", "Sleeve length"), ("bodyLength", "Body length"), ("collar", "Collar"),
    ]
    static func feel(_ region: String, _ rating: Int) -> String {
        if rating == 0 { return "Just right" }
        let isLength = region == "sleeveLength" || region == "bodyLength"
        let word = isLength ? (rating > 0 ? "long" : "short") : (rating > 0 ? "loose" : "tight")
        let degree = ["", "Slightly", "Clearly", "Far too"][min(3, abs(rating))]
        return "\(degree) \(word)"
    }
    static let rideUp = ["Stayed put", "Rode up a little", "Rode up often", "Would not stay down"]
}

/// The measurements each kind of garment has. The same list as `src/domain/categories.ts`.
extension GarmentCategory {
    var words: String {
        switch self {
        case .tshirt: "T-shirt"
        case .polo: "Polo"
        case .shirt: "Shirt"
        case .knitwear: "Knitwear"
        case .jacket: "Jacket"
        case .trousers: "Trousers"
        case .jeans: "Jeans"
        case .shorts: "Shorts"
        }
    }

    var fields: [Measurable] {
        let keys: [String]
        switch self {
        case .tshirt:
            keys = ["shoulder", "chest", "waist", "hem", "frontLength", "sleeveLength", "sleeveOpening", "collar", "backLength", "upperSleeve", "armhole", "centerFrontLength", "sideLength", "scoopDepth", "acrossBack"]
        case .polo: keys = ["shoulder", "chest", "waist", "hem", "frontLength", "backLength", "sleeveLength", "sleeveOpening", "collar"]
        case .shirt: keys = ["shoulder", "chest", "waist", "hem", "backLength", "sleeveLength", "upperSleeve", "neck", "cuff"]
        case .knitwear: keys = ["shoulder", "chest", "waist", "hem", "frontLength", "sleeveLength", "upperSleeve"]
        case .jacket: keys = ["shoulder", "chest", "waist", "hem", "backLength", "sleeveLength", "lapel"]
        case .trousers, .shorts: keys = ["trouserWaistband", "hip", "thigh", "frontRise", "inseam", "legOpening"]
        case .jeans: keys = ["trouserWaistband", "hip", "thigh", "frontRise", "inseam", "legOpening", "knee"]
        }
        return keys.map { key in
            let known = Self.known[key]
            return Measurable(key: key, label: known?.0 ?? Words.spoken(key), how: known?.1 ?? "", loop: false)
        }
    }

    private static let known: [String: (String, String)] = [
        "shoulder": ("Shoulder", "Across the back, shoulder seam to shoulder seam."),
        "chest": ("Chest", "Pit to pit, flat."),
        "waist": ("Midsection", "Across the body, 20 cm below the pits."),
        "hem": ("Hem", "Across the bottom edge."),
        "frontLength": ("Front length", "High shoulder beside the collar, down to the bottom."),
        "sleeveLength": ("Sleeve length", "Outer seam, shoulder to sleeve edge."),
        "sleeveOpening": ("Sleeve opening", "Across the sleeve edge, flat."),
        "collar": ("Collar", "Inside width of the collar."),
        "backLength": ("Back length", "Center back collar base to the bottom."),
        "upperSleeve": ("Upper sleeve", "Across the sleeve, 2.5 cm below the underarm."),
        "armhole": ("Armhole depth", "Straight down from shoulder to underarm."),
        "centerFrontLength": ("Center front length", "Center front collar base to the bottom."),
        "sideLength": ("Side length", "Underarm to the bottom at the side."),
        "scoopDepth": ("Scoop depth", "How far the curve drops below the side."),
        "acrossBack": ("Across back", "Armhole seam to armhole seam, halfway down the armhole."),
        "neck": ("Neck", "Button to buttonhole."),
        "cuff": ("Cuff", "Across the buttoned cuff."),
        "lapel": ("Lapel", "Widest point, straight across."),
        "trouserWaistband": ("Waistband", "Across the waistband, flat."),
        "hip": ("Hip", "Across the widest part of the seat."),
        "thigh": ("Thigh", "Across the leg at the crotch."),
        "frontRise": ("Front rise", "Crotch seam to the top of the waistband."),
        "inseam": ("Inseam", "Crotch seam to the hem."),
        "legOpening": ("Leg opening", "Across the hem, flat."),
        "knee": ("Knee", "Across the leg, halfway down the inseam."),
    ]
}
