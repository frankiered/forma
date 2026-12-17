import Foundation

/// What the build settings say. `Config/Brand.xcconfig` and `Config/Site.xcconfig` set them, and both bundles carry them.
enum AppInfo {
    static let name = text("CFBundleDisplayName") ?? text("CFBundleName") ?? ""
    static let line = text("FormaLine") ?? ""
    static let scheme = text("FormaScheme") ?? "forma"
    static let site = text("FormaSite").flatMap { URL(string: $0) }
    /// Nil unless the build switched App Groups on.
    static let appGroup = text("FormaAppGroup")

    private static func text(_ key: String) -> String? {
        guard let value = Bundle.main.object(forInfoDictionaryKey: key) as? String, !value.isEmpty else { return nil }
        return value
    }
}
