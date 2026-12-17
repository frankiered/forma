import Foundation
import UniformTypeIdentifiers

/// Reads what the other app shared. Safari runs `ReadPage.js` first and hands over its answer as a property list.
enum SharedItems {
    static func read(_ items: [NSExtensionItem]) async -> SharedPage? {
        let providers = items.flatMap { $0.attachments ?? [] }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier) {
            if let list = await load(provider, UTType.propertyList) as? NSDictionary, let page = page(from: list) { return page }
        }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            if let url = await load(provider, UTType.url) as? URL, let link = LinkFinder.webAddress(url) {
                return SharedPage(url: link.absoluteString, title: title(of: items), html: nil)
            }
        }
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            if let text = await load(provider, UTType.plainText) as? String, let link = LinkFinder.link(in: text) {
                return SharedPage(url: link.absoluteString, title: title(of: items), html: nil)
            }
        }
        return nil
    }

    private static func page(from list: NSDictionary) -> SharedPage? {
        guard let answer = list[NSExtensionJavaScriptPreprocessingResultsKey] as? NSDictionary,
              let text = answer["url"] as? String, let url = URL(string: text), let link = LinkFinder.webAddress(url)
        else { return nil }
        let html = answer["html"] as? String ?? ""
        return SharedPage(url: link.absoluteString, title: answer["title"] as? String ?? "", html: html.utf8.count < 50 ? nil : PageText.fit(html))
    }

    private static func title(of items: [NSExtensionItem]) -> String {
        items.compactMap { $0.attributedTitle?.string ?? $0.attributedContentText?.string }.first ?? ""
    }

    private static func load(_ provider: NSItemProvider, _ type: UTType) async -> NSSecureCoding? {
        await withCheckedContinuation { done in
            provider.loadItem(forTypeIdentifier: type.identifier, options: nil) { item, _ in done.resume(returning: item) }
        }
    }
}
