import Foundation
import Network
import Observation

/// Whether the phone has a network right now, and a call when it comes back.
@MainActor
@Observable
final class Connection {
    private(set) var isOnline = true
    @ObservationIgnored var onReturn: () -> Void = {}
    private let monitor = NWPathMonitor()

    /// Starts watching the real network. The stand-in service sets the state itself.
    func watch() {
        monitor.pathUpdateHandler = { path in
            let isOnline = path.status != .unsatisfied
            Task { @MainActor [weak self] in self?.change(to: isOnline) }
        }
        monitor.start(queue: DispatchQueue(label: "connection"))
    }

    func change(to isOnline: Bool) {
        guard self.isOnline != isOnline else { return }
        self.isOnline = isOnline
        if isOnline { onReturn() }
    }
}
