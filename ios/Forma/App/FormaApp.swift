import SwiftUI
import UIKit

@main
struct FormaApp: App {
    @Environment(\.scenePhase) private var scene
    @State private var model: AppModel
    @State private var shield = PrivacyShield()

    init() {
        #if DEBUG
        _model = State(initialValue: AppModel(Stub.surroundings ?? .live))
        #else
        _model = State(initialValue: AppModel(.live))
        #endif
        Self.paintNavigation()
    }

    var body: some Scene {
        WindowGroup {
            content
                .environment(model)
                .tint(.ink)
                .preferredColorScheme(.light)
                .onOpenURL { model.open($0) }
        }
        .onChange(of: scene) { _, now in
            switch now {
            case .active: model.cameToFront()
            case .background: model.wentAway()
            default: break
            }
        }
    }

    @ViewBuilder private var content: some View {
        if Self.isHostingUnitTests {
            Color.paper
        } else {
            RootView().task {
                shield.watch()
                await model.start()
            }
        }
    }

    /// Unit tests run inside the app. It must not sign in or call anything on its own then.
    private static var isHostingUnitTests: Bool {
        #if DEBUG
        return ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
        #else
        return false
        #endif
    }

    private static func paintNavigation() {
        let look = UINavigationBarAppearance()
        look.configureWithOpaqueBackground()
        look.backgroundColor = UIColor(Color.paper)
        look.shadowColor = .clear
        look.titleTextAttributes = [.foregroundColor: UIColor(Color.ink)]
        UINavigationBar.appearance().standardAppearance = look
        UINavigationBar.appearance().scrollEdgeAppearance = look
        UINavigationBar.appearance().compactAppearance = look
    }
}
