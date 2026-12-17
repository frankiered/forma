import SwiftUI

/// The verdict line, the compromise and the closest tee you own.
struct VerdictPart: View {
    @Environment(AppModel.self) private var model
    let page: ProductModel
    let product: Product
    @State private var tees: [Garment] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
                Text(product.title).font(.body.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                Quiet(origin)
            }
            Headline(product.line(for: page.size), size: .verdict).accessibilityIdentifier("product.verdict")
            if let size = page.current {
                Text("\(size.size): \(size.verdictText)").font(.body.weight(.medium)).foregroundStyle(size.verdict.color(size.likelihood))
                if let basis = size.basis { Quiet("\(basis.words).") }
                if !size.compromise.isEmpty { Text(size.compromise).fixedSize(horizontal: false, vertical: true) }
                if let reason = size.withheldBecause { Quiet(reason) }
                owned(size)
            }
            if product.analysis.provisional { Quiet("This advice is provisional until more numbers are confirmed.") }
            if let guidance = product.analysis.bodyGuidance { Quiet(guidance) }
            ForEach(product.analysis.settle, id: \.self) { Text($0).font(.subheadline).foregroundStyle(.ochre) }
        }
    }

    /// Brand and shop, or one name when a brand sells its own clothes.
    private var origin: String {
        guard let store = product.store?.name, !store.isEmpty, store != product.brand else { return product.brand }
        return product.brand.isEmpty ? store : "\(product.brand), \(store)"
    }

    @ViewBuilder private func owned(_ size: SizeAnalysis) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let nearest = size.nearest {
                Text(nearest.words).font(.subheadline).fixedSize(horizontal: false, vertical: true)
            }
            Menu {
                Picker("Compare with", selection: tee) {
                    Text("The closest one").tag(String?.none)
                    ForEach(tees) { Text($0.name).tag(String?.some($0.id)) }
                }
            } label: {
                Text("Compare with another tee you own").font(.subheadline).underline().multilineTextAlignment(.leading).frame(minHeight: 44)
            }
            .task {
                if let found = try? await model.client.send(API.garments()) { tees = found.items.filter { $0.category == .tshirt } }
            }
        }
    }

    private var tee: Binding<String?> {
        Binding { page.tee } set: { next in Task { await page.compare(with: next) } }
    }
}

extension NearestTee {
    var words: String {
        switch claim {
        case "similar": "Fits like your \(label)."
        case "closest": "Closest to your \(label), with differences."
        default: "There is not enough data to compare it with your \(label)."
        }
    }
}

/// Size and color.
struct ChoicePart: View {
    let page: ProductModel
    let product: Product

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            if !product.sizes.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Size").font(.subheadline).accessibilityAddTraits(.isHeader)
                    Wrap {
                        ForEach(product.sizes, id: \.self) { size in
                            ChoiceButton(text: size, note: note(size), isChosen: size == page.size) { page.size = size }
                                .accessibilityIdentifier("size.\(size)")
                        }
                    }
                }
            }
            if !product.colours.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Color").font(.subheadline).accessibilityAddTraits(.isHeader)
                    Wrap {
                        ForEach(product.colours, id: \.self) { colour in
                            ChoiceButton(text: colour, isChosen: colour == page.colour) { page.colour = colour }
                        }
                    }
                }
            }
        }
    }

    private func note(_ size: String) -> String? {
        if product.offer(colour: page.colour, size: size)?.availability == .outOfStock { return "Sold out" }
        return size == product.analysis.closestSize ? "Closest" : nil
    }
}

/// Price, Save, and the way to the shop.
struct BuyPart: View {
    @Environment(AppModel.self) private var model
    let page: ProductModel
    let product: Product

    private var saved: SavedItem? { model.saved.find(product: product.id, size: page.size, colour: page.colour) }
    private var offer: Variant? { product.offer(colour: page.colour, size: page.size) }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
                Text(price).font(.title3.weight(.medium).monospacedDigit())
                Quiet(checked)
            }
            Button { toggle() } label: {
                HStack(spacing: 12) {
                    SavedMark(isSaved: saved != nil)
                    Text(saved == nil ? "Save" : "Saved")
                }
            }
            .buttonStyle(.lineButton)
            .accessibilityIdentifier("product.save")
            .accessibilityHint(saved == nil ? "Keeps this size and color" : "Removes it from your saved pieces")
            if let saved, model.saved.isWaiting(saved) { Quiet("Kept on this phone. It is sent when you are online.") }
            ForEach(model.saved.outbox.refusals, id: \.self) { Problem($0) }
            if product.url != nil {
                Button("Open at \(product.store?.name ?? Words.host(product.url))") {
                    model.open(.checkout(product: product.id, size: page.size, colour: page.colour))
                }
                .buttonStyle(.inkButton)
                .accessibilityIdentifier("product.shop")
            }
        }
    }

    private var price: String {
        if let offer { return Words.money(offer.price, offer.currency) }
        guard let from = product.priceFrom else { return Words.money(nil, product.currency) }
        guard let to = product.priceTo, to > from else { return Words.money(from, product.currency) }
        return "\(Words.money(from, product.currency)) to \(Words.money(to, product.currency))"
    }
    private var checked: String {
        let stock = (offer?.availability ?? product.availability).words
        guard let read = Moment.ago(offer?.checkedAt ?? product.checkedAt) else { return "\(stock). Nobody has checked the price yet." }
        return product.stale ? "\(stock) when last read, \(read). It may have changed." : "\(stock). Read \(read)."
    }

    private func toggle() {
        Task {
            if let saved { await model.saved.remove(saved) } else { await model.saved.save(product, size: page.size, colour: page.colour) }
        }
    }
}
