import Foundation
import Observation

/// Nothing leaves the phone from here. The person confirms, and the app takes over.
@MainActor
@Observable
final class ShareModel {
    enum Step: Equatable {
        case reading
        case ready(SharedPage)
        case nothing
        /// The app did not open by itself, so the person opens it.
        case openYourself
    }

    private(set) var step: Step = .reading
    @ObservationIgnored var openApp: (URL) -> Bool = { _ in false }
    @ObservationIgnored var close: () -> Void = {}

    func read(_ items: [NSExtensionItem]) async {
        guard let page = await SharedItems.read(items) else {
            step = .nothing
            return
        }
        step = .ready(page)
    }

    func handOver(_ page: SharedPage) {
        guard let url = URL(string: page.url) else { return }
        var carrier = Handoff.Carrier.link
        var id: String?
        if page.html != nil {
            if let left = try? Handoff.leaveInGroup(page) {
                carrier = .group
                id = left
            } else if (try? Handoff.putOnClipboard(page)) != nil {
                carrier = .clipboard
            }
        }
        if let address = Handoff.address(for: url, carrier: carrier, id: id), openApp(address) {
            close()
        } else {
            try? Handoff.putOnClipboard(page)
            step = .openYourself
        }
    }
}
