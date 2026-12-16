import Foundation

/// The four words of the bottom bar.
enum AppTab: String, CaseIterable, Identifiable {
    case search = "Search", saved = "Saved", wardrobe = "Wardrobe", profile = "Profile"
    var id: String { rawValue }
}

/// Every page that can be opened from another.
enum Route: Hashable {
    case product(String)
    case checkout(product: String, size: String, colour: String)
    case garment(String)
    case bodies, preferences, fit, outcomes, stores, assistants, export, account
}
