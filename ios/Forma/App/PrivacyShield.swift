import SwiftUI
import UIKit

/// Covers the window whenever the app is not in front, so the picture in the app switcher shows only the name.
/// It is a window of its own, because sheets would stay on top of anything inside the app's view.
@MainActor
final class PrivacyShield {
    private var cover: UIWindow?
    private var watchers: [NSObjectProtocol] = []
    var isUp: Bool { cover != nil }

    func watch() {
        guard watchers.isEmpty else { return }
        let center = NotificationCenter.default
        watchers.append(center.addObserver(forName: UIScene.willDeactivateNotification, object: nil, queue: .main) { [weak self] note in
            let scene = note.object as? UIWindowScene
            MainActor.assumeIsolated { self?.raise(in: scene) }
        })
        watchers.append(center.addObserver(forName: UIScene.didActivateNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.lower() }
        })
    }

    func raise(in scene: UIWindowScene?) {
        guard cover == nil, let scene else { return }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert + 1
        let host = UIHostingController(rootView: ShieldView())
        host.view.backgroundColor = UIColor(Color.paper)
        window.rootViewController = host
        window.isUserInteractionEnabled = false
        window.isHidden = false
        cover = window
    }

    func lower() {
        cover?.isHidden = true
        cover = nil
    }
}

private struct ShieldView: View {
    var body: some View {
        Text(AppInfo.name)
            .font(.bodoni(38, .largeTitle))
            .foregroundStyle(.ink)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.paper.ignoresSafeArea())
            .accessibilityHidden(true)
    }
}
