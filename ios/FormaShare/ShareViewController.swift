import SwiftUI
import UIKit

final class ShareViewController: UIViewController {
    private let model = ShareModel()

    override func viewDidLoad() {
        super.viewDidLoad()
        model.openApp = { [weak self] url in self?.openApp(url) ?? false }
        model.close = { [weak self] in self?.extensionContext?.completeRequest(returningItems: nil) }

        let host = UIHostingController(rootView: ShareView(model: model))
        addChild(host)
        host.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        host.didMove(toParent: self)

        let items = (extensionContext?.inputItems ?? []).compactMap { $0 as? NSExtensionItem }
        Task { await model.read(items) }
    }

    /// iOS has no official way for a share sheet to open its own app. This asks the host application through the responder chain.
    /// It may stop working in a later iOS, so the caller always has the clipboard as a second way.
    private func openApp(_ url: URL) -> Bool {
        typealias Open = @convention(c) (NSObject, Selector, NSURL, NSDictionary, AnyObject?) -> Void
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var next: UIResponder? = self
        while let responder = next {
            if responder is UIApplication, responder.responds(to: selector), let method = responder.method(for: selector) {
                unsafeBitCast(method, to: Open.self)(responder, selector, url as NSURL, NSDictionary(), nil)
                return true
            }
            next = responder.next
        }
        return false
    }
}
