import SwiftUI
import UniformTypeIdentifiers

/// A shared link. Nothing is sent until the person says so.
struct IncomingView: View {
    @Environment(AppModel.self) private var model
    @State private var runner = Runner()
    let waiting: Inbox.Waiting

    /// Pasting the page replaces the link while this is open.
    private var current: Inbox.Waiting { model.inbox.waiting ?? waiting }
    private var page: SharedPage { current.page }
    private var host: String { Words.host(page.url) }

    var body: some View {
        Page {
            Headline(page.html == nil ? "Read this link?" : "Read this page?", size: .part)
            VStack(alignment: .leading, spacing: 6) {
                if !page.title.isEmpty { Text(page.title) }
                Quiet(page.url)
            }
            if page.html != nil {
                Text("\(AppInfo.name) gets the text of the page you have open at \(host). Nothing else is sent, and nothing is fetched from the shop.")
                action("Read this page") { try await model.read(page, via: "share") }
            } else {
                if current.isOnClipboard { clipboard }
                action("Read this link") { try await model.read(link(), via: "share") }
            }
            Button("Not now") { model.inbox.clear() }.buttonStyle(.lineButton).accessibilityIdentifier("incoming.no")
            Problem(runner.problem)
        }
        .interactiveDismissDisabled()
        .presentationDetents([.medium, .large])
    }

    private var clipboard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("The page you had open is on the clipboard. Paste it here if \(host) refuses to be read by a server.")
            PastePage { page in model.inbox.put(Inbox.Waiting(page: page)) }
        }
    }

    private func action(_ title: String, _ work: @escaping () async throws -> Void) -> some View {
        Button(runner.isBusy ? "Sending" : title) {
            // The finished product opens on the search screen, so that has to be in front first.
            model.tab = .search
            model.paths[.search] = []
            Task {
                if await runner.run(work) { model.inbox.clear() }
            }
        }
        .buttonStyle(.inkButton)
        .disabled(runner.isBusy)
        .accessibilityIdentifier("incoming.yes")
    }

    private func link() throws -> URL {
        guard let url = URL(string: page.url) else { throw APIError(code: .invalid, message: "That is not a web address.") }
        return url
    }
}

/// The system's paste button. It reads the clipboard only when tapped, so iOS does not ask for permission.
struct PastePage: View {
    let take: (SharedPage) -> Void

    var body: some View {
        PasteButton(supportedContentTypes: [UTType(exportedAs: Handoff.pageType), .url, .plainText]) { providers in
            Task {
                if let page = await Self.read(providers) { take(page) }
            }
        }
        .labelStyle(.titleOnly)
        .buttonBorderShape(.roundedRectangle(radius: 2))
        .tint(.ink)
        .frame(minHeight: 44)
    }

    @MainActor
    private static func read(_ providers: [NSItemProvider]) async -> SharedPage? {
        for provider in providers {
            if let data = await load(provider, Handoff.pageType), let page = try? JSONDecoder().decode(SharedPage.self, from: data) { return page }
            for type in [UTType.url, .plainText] {
                guard let data = await load(provider, type.identifier), let link = LinkFinder.link(in: String(decoding: data, as: UTF8.self)) else { continue }
                return SharedPage(url: link.absoluteString, title: "", html: nil)
            }
        }
        return nil
    }

    private static func load(_ provider: NSItemProvider, _ type: String) async -> Data? {
        guard provider.hasItemConformingToTypeIdentifier(type) else { return nil }
        return await withCheckedContinuation { done in
            _ = provider.loadDataRepresentation(forTypeIdentifier: type) { data, _ in done.resume(returning: data) }
        }
    }
}
