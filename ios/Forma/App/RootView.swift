import SwiftUI
import UIKit

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        switch model.phase {
        case .starting: Color.paper.ignoresSafeArea()
        case .signedOut: SignInView()
        case .signedIn: TabsView()
        }
    }
}

/// The four screens stay alive behind each other, so each keeps its place.
private struct TabsView: View {
    @Environment(AppModel.self) private var model
    @State private var visited: Set<AppTab> = []
    @State private var isTyping = false

    /// Only the sheet's own buttons clear the link, so it is never lost by accident.
    private var waiting: Binding<Inbox.Waiting?> {
        Binding { model.inbox.waiting } set: { _ in }
    }

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                ForEach(AppTab.allCases) { tab in
                    if visited.contains(tab) || tab == model.tab {
                        TabScreen(tab: tab)
                            .opacity(tab == model.tab ? 1 : 0)
                            .allowsHitTesting(tab == model.tab)
                            .accessibilityHidden(tab != model.tab)
                    }
                }
            }
            if !isTyping { WordBar() }
        }
        .background(Color.paper.ignoresSafeArea())
        .onChange(of: model.tab, initial: true) { _, tab in visited.insert(tab) }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in isTyping = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in isTyping = false }
        .sheet(item: waiting) { IncomingView(waiting: $0) }
    }
}

private struct TabScreen: View {
    @Environment(AppModel.self) private var model
    let tab: AppTab

    private var path: Binding<[Route]> {
        Binding { model.paths[tab, default: []] } set: { model.paths[tab] = $0 }
    }

    var body: some View {
        NavigationStack(path: path) {
            root
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: Route.self) { RouteView(route: $0) }
        }
    }

    @ViewBuilder private var root: some View {
        switch tab {
        case .search: SearchView()
        case .saved: SavedView()
        case .wardrobe: WardrobeView()
        case .profile: ProfileView()
        }
    }
}

private struct RouteView: View {
    let route: Route

    var body: some View {
        screen.navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder private var screen: some View {
        switch route {
        case .product(let id): ProductScreen(id: id)
        case .checkout(let product, let size, let colour): CheckoutView(product: product, size: size, colour: colour)
        case .garment(let id): GarmentScreen(id: id)
        case .bodies: BodiesView()
        case .preferences: PreferencesView()
        case .fit: FitView()
        case .outcomes: OutcomesView()
        case .stores: StoresView()
        case .assistants: AssistantsView()
        case .export: ExportView()
        case .account: AccountView()
        }
    }
}

/// Four words. Large text sizes show the word in the system's magnifier on a long press, as in the system's own bars.
private struct WordBar: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(spacing: 0) {
            Hairline()
            HStack(spacing: 0) {
                ForEach(AppTab.allCases) { tab in
                    Button {
                        if model.tab == tab { model.paths[tab] = [] }
                        model.tab = tab
                    } label: {
                        Text(tab.rawValue)
                            .font(.subheadline.weight(tab == model.tab ? .semibold : .regular))
                            .foregroundStyle(tab == model.tab ? Color.ink : Color.softInk)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .overlay(alignment: .top) {
                                Rectangle().fill(tab == model.tab ? Color.ink : Color.clear).frame(height: 2)
                            }
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(tab == model.tab ? [.isSelected] : [])
                    .accessibilityIdentifier("tab.\(tab.rawValue)")
                    .accessibilityShowsLargeContentViewer { Text(tab.rawValue) }
                }
            }
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        }
        .background(Color.paper.ignoresSafeArea(edges: .bottom))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Sections")
    }
}
