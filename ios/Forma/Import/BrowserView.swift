import SwiftUI
import WebKit

/// The person browses a store inside the app and decides which page is read. The store sees an ordinary iPhone browser.
struct BrowserView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var browser = Browser()
    @State private var runner = Runner()
    @State private var confirming: SharedPage?
    let start: URL

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 20) {
                Button("Back") { browser.web.goBack() }.disabled(!browser.canGoBack)
                Text(Words.host(browser.address?.absoluteString ?? start.absoluteString))
                    .font(.footnote)
                    .foregroundStyle(.softInk)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity)
                Button("Close") { dismiss() }.accessibilityIdentifier("browser.close")
            }
            .buttonStyle(.quietButton)
            .padding(.horizontal, 20)
            Hairline()
            if let problem = browser.problem {
                Notice(problem, button: "Try again") { browser.open(start) }.padding(20)
            }
            WebPage(web: browser.web)
            Hairline()
            VStack(spacing: 8) {
                Problem(runner.problem)
                Button(browser.isLoading ? "Loading the page" : "Read this page") {
                    Task { await runner.run { confirming = try await browser.read() } }
                }
                .buttonStyle(.inkButton)
                .disabled(browser.isLoading || browser.problem != nil || runner.isBusy)
                .accessibilityIdentifier("browser.read")
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 10)
        }
        .background(Color.paper.ignoresSafeArea())
        .onAppear { browser.open(start) }
        .confirmationDialog("Send this page?", isPresented: isConfirming, titleVisibility: .visible, presenting: confirming) { page in
            Button("Read this page") { send(page) }
            Button("Not now", role: .cancel) {}
        } message: { page in
            Text("\(AppInfo.name) gets the text of \(page.title.isEmpty ? page.url : page.title). Your sign-ins at the store stay on this phone.")
        }
    }

    private var isConfirming: Binding<Bool> {
        Binding { confirming != nil } set: { if !$0 { confirming = nil } }
    }

    private func send(_ page: SharedPage) {
        Task {
            let isSent = await runner.run { try await model.read(page, via: "in_app") }
            if isSent { dismiss() }
        }
    }
}

@MainActor
@Observable
final class Browser: NSObject, WKNavigationDelegate, WKUIDelegate {
    private(set) var isLoading = false
    private(set) var canGoBack = false
    private(set) var address: URL?
    private(set) var problem: String?
    let web: WKWebView

    override init() {
        let setup = WKWebViewConfiguration()
        setup.allowsInlineMediaPlayback = true
        web = WKWebView(frame: .zero, configuration: setup)
        super.init()
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
    }

    func open(_ url: URL) {
        problem = nil
        web.load(URLRequest(url: url))
    }

    /// The page as it stands, read by the same script as the share extension, in a world of its own that the page cannot see.
    func read() async throws -> SharedPage {
        guard let file = Bundle.main.url(forResource: "ReadPage", withExtension: "js"), let script = try? String(contentsOf: file, encoding: .utf8) else {
            throw APIError(code: .failed, message: "The page reader is missing from this build.")
        }
        let answer: Any? = try await withCheckedThrowingContinuation { done in
            // Two underscores mark WebKit's own method. The usual Swift one needs a library that iOS 18 does not carry, and the app would not start.
            web.__evaluateJavaScript("\(script)\nExtensionPreprocessingJS.page();", inFrame: nil, in: .defaultClient) { value, error in
                if let error { done.resume(throwing: error) } else { done.resume(returning: value) }
            }
        }
        guard let fields = answer as? [String: Any], let text = fields["url"] as? String, let url = URL(string: text), let link = LinkFinder.webAddress(url),
              let html = fields["html"] as? String, html.utf8.count >= 50
        else { throw APIError(code: .failed, message: "This page could not be read. Open a product, wait until it shows, then try again.") }
        return SharedPage(url: link.absoluteString, title: fields["title"] as? String ?? "", html: PageText.fit(html))
    }

    private func update(isLoading: Bool) {
        self.isLoading = isLoading
        canGoBack = web.canGoBack
        address = web.url
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        problem = nil
        update(isLoading: true)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { update(isLoading: false) }
    /// The page is on screen already, and only the rest of it did not come. The reader judges whether it is enough.
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { update(isLoading: false) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }

    private func failed(_ error: Error) {
        update(isLoading: false)
        // A link followed before the page was done is not a failure.
        guard (error as? URLError)?.code != .cancelled, (error as NSError).domain != "WebKitErrorDomain" else { return }
        problem = "The page did not open. Check your connection."
    }

    /// A link that asks for a new window opens in the same one.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        webView.load(navigationAction.request)
        return nil
    }

    /// Shops may try to open their own app. Only web pages open here.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        let scheme = navigationAction.request.url?.scheme?.lowercased() ?? ""
        return ["https", "http", "about", "blob", "data"].contains(scheme) ? .allow : .cancel
    }
}

private struct WebPage: UIViewRepresentable {
    let web: WKWebView
    func makeUIView(context: Context) -> WKWebView { web }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
