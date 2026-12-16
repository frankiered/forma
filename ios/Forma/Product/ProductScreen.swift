import SwiftUI

/// Picture, one sentence of advice, the compromise, the closest tee you own, size, color, price, Save. The rest is folded.
struct ProductScreen: View {
    @Environment(AppModel.self) private var model
    @State private var page: ProductModel?
    let id: String

    var body: some View {
        Group {
            if let page {
                ProductPage(page: page)
            } else {
                Color.paper.ignoresSafeArea()
            }
        }
        .task {
            guard page == nil else { return }
            let next = ProductModel(id: id, client: model.client, vault: model.vault)
            page = next
            await next.load()
        }
    }
}

private struct ProductPage: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var runner = Runner()
    @State private var viewer: Viewer?
    @State private var sheet: ProductSheet?
    @State private var isRemoving = false
    let page: ProductModel

    private struct Viewer: Identifiable {
        let id: Int
    }

    var body: some View {
        Page {
            if let product = page.product {
                pictures(product)
                VerdictPart(page: page, product: product)
                ChoicePart(page: page, product: product)
                BuyPart(page: page, product: product)
                folds(product)
            } else if page.isGone {
                Notice("This product is no longer here.", detail: "It may have been removed on another device.", button: "Go back") { dismiss() }
            } else if let problem = page.problem {
                Notice(problem, button: "Try again") { Task { await page.load() } }
            } else {
                Loading("Opening the product")
            }
        }
        .refreshable { await page.load() }
        .fullScreenCover(item: $viewer) { start in
            PictureViewer(addresses: page.product?.pictures ?? [], description: page.product?.title ?? "", shown: start.id)
        }
        .sheet(item: $sheet) { sheet in
            if let product = page.product { ProductSheetView(sheet: sheet, page: page, product: product) }
        }
        .alert("Remove this product?", isPresented: $isRemoving) {
            Button("Remove", role: .destructive) { remove() }
            Button("Keep it", role: .cancel) {}
        } message: {
            Text("Its numbers, corrections and saved entries go with it. This cannot be undone.")
        }
    }

    private func pictures(_ product: Product) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Button { viewer = Viewer(id: 0) } label: {
                Photograph(address: product.pictures.first, description: "\(product.title). Opens the whole picture")
            }
            .buttonStyle(.plain)
            .disabled(product.pictures.isEmpty)
            .padding(.horizontal, -20)
            .accessibilityIdentifier("product.picture")
            if product.pictures.count > 1 { Quiet("1 of \(product.pictures.count) pictures. Tap to see them whole.") }
            if let copy = page.copyFrom, page.problem != nil {
                Notice("This is the copy on your phone, from \(Moment.ago(copy)).", button: "Try again") { Task { await page.load() } }
            }
        }
    }

    @ViewBuilder private func folds(_ product: Product) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if !product.analysis.sizes.isEmpty { Fold("Sizes side by side") { SizesTable(product: product) } }
            Fold("Measurements") { MeasurementTable(page: page, product: product) }
            if let current = page.current { Fold("How it moves") { MovementPart(size: current, analysis: product.analysis) } }
            Fold("Where each fact came from") { SourcesPart(product: product) }
            Fold("Correct the numbers") {
                Text("Your own numbers win over the shop's, and they stay when the page is read again.")
                Button("Type in numbers for \(page.size.isEmpty ? "a size" : page.size)") { sheet = .numbers }.buttonStyle(.lineButton).accessibilityIdentifier("product.numbers")
                Button("Paste a size chart") { sheet = .chart }.buttonStyle(.lineButton).accessibilityIdentifier("product.chart")
                Button("Correct the description") { sheet = .details }.buttonStyle(.lineButton)
            }
            Fold("Ask the shop") { QuestionPart(text: product.analysis.questionForShop) }
            Fold("More") {
                if product.url != nil {
                    Button("Read the page again") { refresh() }.buttonStyle(.quietButton).disabled(runner.isBusy)
                }
                Button("Remove this product") { isRemoving = true }.buttonStyle(.quietButton)
            }
            Hairline()
            if runner.isBusy { Loading("One moment") }
            Problem(runner.problem)
        }
    }

    private func refresh() {
        Task {
            await runner.run {
                let end = try await model.jobs.end(of: model.jobs.refresh(product: page.id))
                guard end.status == .done else { throw APIError(code: .failed, message: end.message) }
                await page.load()
            }
        }
    }

    private func remove() {
        Task {
            let isRemoved = await runner.run { _ = try await model.client.send(API.remove(product: page.id)) }
            guard isRemoved else { return }
            model.vault.remove("product-\(page.id)")
            await model.saved.refresh()
            dismiss()
        }
    }
}

extension Product {
    /// The first picture is the one shown in lists.
    var pictures: [String] {
        guard let imageUrl, !images.contains(imageUrl) else { return images }
        return [imageUrl] + images
    }
}
