import SwiftUI

/// What each store allows, with the day it was checked. Nothing is called working that was not.
struct StoresView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    @State private var stores: [Store] = []
    @State private var browsing: StoreAddress?

    private static let groups: [(key: String, title: String)] = [
        ("core", "First choices"), ("premium", "Premium"), ("multibrand", "Many brands"), ("everyday", "Everyday"), ("resale", "Secondhand"),
    ]

    var body: some View {
        Page {
            Headline("Stores")
            if stores.isEmpty, runner.problem == nil { Loading("Opening the list") }
            ForEach(Self.groups, id: \.key) { group in
                let members = stores.filter { $0.group == group.key }
                if !members.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Headline(group.title, size: .part)
                        VStack(alignment: .leading, spacing: 0) {
                            ForEach(members) { store in StoreRow(store: store) { browse(store) } }
                        }
                    }
                }
            }
            ForEach(others) { store in StoreRow(store: store) { browse(store) } }
            Problem(runner.problem)
            if stores.isEmpty, runner.problem != nil { Button("Try again") { Task { await load() } }.buttonStyle(.quietButton) }
        }
        .task { await load() }
        .fullScreenCover(item: $browsing) { BrowserView(start: $0.url) }
    }

    private var others: [Store] { stores.filter { store in !Self.groups.contains { $0.key == store.group } } }
    private func browse(_ store: Store) { browsing = URL(string: store.home).map { StoreAddress(url: $0) } }
    private func load() async {
        await runner.run { stores = try await model.client.send(API.stores()).items }
    }
}

private struct StoreRow: View {
    let store: Store
    let browse: () -> Void

    private var parts: [(name: String, capability: Capability)] {
        let all = store.capabilities
        return [("Search", all.discovery), ("Reading a link", all.reading), ("Sizes", all.sizes), ("Stock", all.availability), ("Measurements", all.measurements)]
    }

    var body: some View {
        Fold(store.name) {
            ForEach(parts, id: \.name) { part in
                VStack(alignment: .leading, spacing: 2) {
                    Fact(part.name, part.capability.status.words)
                    Quiet([part.capability.note, part.capability.checkedAt.map { "Checked \(Moment.day($0))." } ?? ""].filter { !$0.isEmpty }.joined(separator: " "))
                }
            }
            Button("Browse \(store.name) here", action: browse).buttonStyle(.lineButton)
        }
    }
}
