import Foundation
import Observation

/// One product on screen: the record, and the size and color being looked at.
@MainActor
@Observable
final class ProductModel {
    let id: String
    private(set) var product: Product?
    /// Set when the copy on this phone is shown instead of the service's answer.
    private(set) var copyFrom: Date?
    private(set) var isLoading = false
    private(set) var problem: String?
    private(set) var isGone = false
    var size = ""
    var colour = ""
    private(set) var tee: String?

    private let client: APIClient
    private let vault: Vault

    init(id: String, client: APIClient, vault: Vault) {
        self.id = id
        self.client = client
        self.vault = vault
    }

    var current: SizeAnalysis? { product?.analysis(for: size) }

    func load() async {
        isLoading = true
        defer { isLoading = false }
        if product == nil, let copy = vault.read(Vault.Copy<Product>.self, from: "product-\(id)") {
            place(copy.value)
            copyFrom = copy.at
        }
        do {
            show(try await client.send(API.product(id, tee: tee)))
            copyFrom = nil
            problem = nil
        } catch let error as APIError where error.code == .notFound {
            isGone = true
            vault.remove("product-\(id)")
        } catch {
            problem = error.words
        }
    }

    func compare(with garment: String?) async {
        tee = garment
        await load()
    }

    /// Shows the service's answer and keeps a copy for when there is no connection.
    func show(_ next: Product) {
        place(next)
        vault.write(Vault.Copy(at: .now, value: next), as: "product-\(id)")
    }

    /// Keeps the size and color on screen when the product still has them. Otherwise the shared link decides, then the closest size.
    private func place(_ next: Product) {
        product = next
        let sizes = [size, next.chosen?.size, next.analysis.closestSize, next.sizes.first].compactMap { $0 }
        size = sizes.first { next.sizes.contains($0) } ?? ""
        let colours = [colour, next.chosen?.colour, next.colours.first].compactMap { $0 }
        colour = colours.first { next.colours.contains($0) } ?? ""
    }
}
