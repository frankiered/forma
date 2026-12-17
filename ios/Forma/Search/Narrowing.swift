import Foundation

/// The order and the choices for what was found. The service does the work, so every piece it knows counts, not only the ones that were sent.
struct Narrowing: Hashable {
    enum Order: String, CaseIterable {
        case best, fit, priceUp = "price_up", priceDown = "price_down", brand

        var words: String {
            switch self {
            case .best: "Best match"
            case .fit: "Best fit"
            case .priceUp: "Lowest price"
            case .priceDown: "Highest price"
            case .brand: "Brand, A to Z"
            }
        }
        /// The headline above pieces that stand in this order.
        var title: String {
            switch self {
            case .best: "Best matches"
            case .fit: "Best fit first"
            case .priceUp: "Lowest price first"
            case .priceDown: "Highest price first"
            case .brand: "By brand"
            }
        }
    }

    static let page = 60
    static let most = 960

    var order = Order.best
    var condition = "any"
    var sizes: [String] = []
    var colours: [String] = []
    var brands: [String] = []
    var stores: [String] = []
    var lowest = ""
    var highest = ""
    var inStock = false
    var mySize = false
    var likely = false
    var limit = Narrowing.page

    /// Only what differs from the usual is sent.
    var query: [String: String] {
        var parts: [String: String] = [:]
        if order != .best { parts["sort"] = order.rawValue }
        if condition != "any" { parts["condition"] = condition }
        for (name, values) in [("sizes", sizes), ("colours", colours), ("brands", brands), ("stores", stores)] where !values.isEmpty {
            parts[name] = values.joined(separator: "|")
        }
        if !lowest.isEmpty { parts["min"] = lowest }
        if !highest.isEmpty { parts["max"] = highest }
        if inStock { parts["inStock"] = "true" }
        if mySize { parts["mySize"] = "true" }
        if likely { parts["likely"] = "true" }
        if limit != Self.page { parts["limit"] = String(limit) }
        return parts
    }

    /// How many choices are on. The order is not one of them.
    var count: Int {
        let single = [condition != "any", !lowest.isEmpty, !highest.isEmpty, inStock, mySize, likely].filter { $0 }.count
        return single + sizes.count + colours.count + brands.count + stores.count
    }

    /// The same order, with nothing chosen.
    var cleared: Narrowing {
        var next = Narrowing()
        next.order = order
        return next
    }

    /// A price without cents, as the service takes it.
    static func amount(_ text: String) -> String {
        var whole = text[...]
        // "80.50" ends in cents. "1,200" does not.
        if let mark = text.lastIndex(where: { $0 == "." || $0 == "," }), text.distance(from: mark, to: text.endIndex) <= 3 { whole = text[..<mark] }
        return String(whole.filter { $0.isASCII && $0.isNumber }.prefix(6))
    }
}
