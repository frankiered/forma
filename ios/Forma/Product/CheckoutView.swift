import SwiftUI

/// What was chosen, at today's price, then the shop's own page in the system browser. Nothing is ever bought from here.
struct CheckoutView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scene
    @Environment(\.openURL) private var openURL
    @State private var runner = Runner()
    @State private var checkout: Checkout?
    @State private var title = ""
    @State private var picture: String?
    @State private var store = "the shop"
    @State private var isRefreshing = false
    @State private var refreshProblem: String?
    @State private var hasLeft = false
    @State private var isAsking = false
    @State private var isOrdered = false
    let product: String
    let size: String
    let colour: String

    var body: some View {
        Page {
            Headline("Continue at \(store)", size: .part)
            if let checkout { details(checkout) } else if runner.isBusy { Loading("Checking the link") }
            Problem(runner.problem)
            if checkout == nil, !runner.isBusy { Button("Try again") { Task { await load() } }.buttonStyle(.quietButton) }
            if isOrdered {
                Notice("Marked as ordered.", detail: "When it arrives, say in Outcomes whether you kept it.", button: "Open outcomes") { model.open(.outcomes) }
            } else if hasLeft {
                Button("I ordered it") { markOrdered() }.buttonStyle(.lineButton).accessibilityIdentifier("checkout.ordered")
            }
        }
        .task { await load() }
        .onChange(of: scene) { _, now in
            if now == .active, hasLeft, !isOrdered { isAsking = true }
        }
        .alert("Did you order it?", isPresented: $isAsking) {
            Button("Yes, I ordered it") { markOrdered() }
            Button("Not yet", role: .cancel) {}
        } message: {
            Text("\(title), \(chosen)")
        }
    }

    private var chosen: String {
        let parts = [checkout?.size ?? size, checkout?.colour ?? colour].filter { !$0.isEmpty }
        return parts.isEmpty ? "no size chosen" : parts.joined(separator: ", ")
    }

    @ViewBuilder private func details(_ checkout: Checkout) -> some View {
        Beside {
            Photograph(address: picture, description: title, longestSide: 500).frame(width: 110)
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.body.weight(.medium)).fixedSize(horizontal: false, vertical: true)
                Quiet(chosen)
            }
        }
        VStack(alignment: .leading, spacing: 10) {
            Fact("Size", checkout.size.isEmpty ? "Choose it there" : checkout.size)
            Fact("Color", checkout.colour.isEmpty ? "Choose it there" : checkout.colour)
            Fact("Price", Words.money(checkout.price, checkout.currency))
            Fact("Stock", checkout.availability.words, color: checkout.availability == .inStock ? .olive : .ochre)
            if isRefreshing {
                Loading("Reading the price again")
            } else if let read = Moment.ago(checkout.checkedAt) {
                Quiet(checkout.stale ? "Read \(read). The price may have changed." : "Read \(read).")
            }
            if let refreshProblem { Quiet(refreshProblem) }
        }
        Text(checkout.message.isEmpty ? selects(checkout) : checkout.message).fixedSize(horizontal: false, vertical: true)
        Button("Open \(store) in the browser") { leave(to: checkout) }
            .buttonStyle(.inkButton)
            .accessibilityIdentifier("checkout.open")
        Quiet("You order and pay there. \(AppInfo.name) never buys anything.")
    }

    private func selects(_ checkout: Checkout) -> String {
        switch checkout.selects {
        case "color_and_size": "The link opens your color and size."
        case "color": "The link opens your color. Choose the size there."
        default: "Choose the color and size there."
        }
    }

    private func load() async {
        if let copy = model.vault.read(Vault.Copy<Product>.self, from: "product-\(product)")?.value {
            title = copy.title
            picture = copy.pictures.first
            store = copy.store?.name ?? Words.host(copy.url)
        }
        await ask()
        guard let first = checkout, first.stale else { return }
        // An old price is read again before anyone relies on it.
        isRefreshing = true
        defer { isRefreshing = false }
        do {
            let end = try await model.jobs.end(of: model.jobs.refresh(product: product))
            if end.status == .done { await ask() } else { refreshProblem = end.message }
        } catch {
            refreshProblem = error.words
        }
    }

    private func ask() async {
        await runner.run { checkout = try await model.client.send(API.checkout(product: product, colour: colour, size: size)) }
    }

    private func leave(to checkout: Checkout) {
        guard let url = URL(string: checkout.url), let link = LinkFinder.webAddress(url) else {
            runner.problem = "The shop's address is not an ordinary web address, so it was not opened."
            return
        }
        openURL(link)
        hasLeft = true
    }

    private func markOrdered() {
        Task {
            await runner.run {
                _ = try await model.client.send(API.add(outcome: [
                    "productId": .string(product), "size": .string(checkout?.size ?? size), "colour": .string(checkout?.colour ?? colour), "decision": "ordered",
                    "happenedOn": .string(Day.today), "ratings": [:], "overall": .null, "movement": "", "rideUp": .null, "notes": "",
                ]))
                isOrdered = true
            }
        }
    }
}
