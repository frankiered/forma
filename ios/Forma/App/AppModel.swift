import Foundation
import Observation
import WebKit

/// What the app stands on: the real service, or the stand-in that UI tests start with a launch argument.
struct Surroundings {
    var site: URL
    var session: URLSession
    var pictureSession: URLSession
    var secrets: SecretStore
    var vault: Vault
    var watchesNetwork = true

    static var live: Surroundings {
        Surroundings(
            site: AppInfo.site ?? URL(string: "https://invalid.invalid")!, session: APIClient.privateSession(), pictureSession: APIClient.privateSession(),
            secrets: Keychain(), vault: .standard
        )
    }
}

/// The whole app in one place: who is signed in, what is shared between screens, and what is wiped at sign-out.
@MainActor
@Observable
final class AppModel {
    enum Phase: Equatable {
        case starting, signedOut, signedIn
    }

    private(set) var phase = Phase.starting
    private(set) var me: Me?
    private(set) var preferences: Preferences?
    /// Said once on the sign-in screen, such as after the sign-in ran out.
    var farewell: String?
    var tab = AppTab.search
    var paths: [AppTab: [Route]] = [:]
    /// The job that opens its product by itself, while the person waits on the search screen.
    var awaited: String?

    let client: APIClient
    let pictures: Pictures
    let connection = Connection()
    let saved: SavedStore
    let jobs: JobCenter
    let inbox: Inbox
    let search: SearchModel

    let vault: Vault
    private let surroundings: Surroundings
    @ObservationIgnored private var isAway = false

    init(_ surroundings: Surroundings) {
        self.surroundings = surroundings
        vault = surroundings.vault
        client = APIClient(site: surroundings.site, session: surroundings.session, secrets: surroundings.secrets)
        pictures = Pictures(session: surroundings.pictureSession)
        saved = SavedStore(client: client, vault: vault)
        jobs = JobCenter(client: client)
        inbox = Inbox(vault: vault)
        search = SearchModel(client: client)
        jobs.onEnd = { [weak self] job in self?.jobEnded(job) }
        connection.onReturn = { [weak self] in
            Task { await self?.cameBack() }
        }
    }

    var unit: LengthUnit { preferences?.unit ?? .cm }

    // Starting and returning --------------------------------------------------------------

    func start() async {
        guard phase == .starting else { return }
        if surroundings.watchesNetwork { connection.watch() }
        #if DEBUG
        if !surroundings.watchesNetwork { Stub.listen(connection) }
        #endif
        await client.whenSignedOut {
            Task { @MainActor [weak self] in self?.sessionRanOut() }
        }
        me = await client.me
        guard me != nil else {
            phase = .signedOut
            return
        }
        saved.restore()
        preferences = vault.read(Vault.Copy<Preferences>.self, from: "preferences")?.value
        phase = .signedIn
        await cameBack()
    }

    /// In front again, or online again: send what waits and look at what changed.
    func cameBack() async {
        guard phase == .signedIn else { return }
        async let catalog: Void = saved.refresh()
        async let running: Void = jobs.resume()
        async let choices: Void = loadPreferences()
        _ = await (catalog, running, choices)
        search.follow()
    }

    func cameToFront() {
        guard isAway else { return }
        isAway = false
        Task { await cameBack() }
    }

    func wentAway() {
        isAway = true
        jobs.rest()
        search.rest()
    }

    func loadPreferences() async {
        if let found = try? await client.send(API.preferences()), phase == .signedIn { use(found) }
    }

    func use(_ found: Preferences) {
        preferences = found
        vault.write(Vault.Copy(at: .now, value: found), as: "preferences")
    }

    // Signing in and out ------------------------------------------------------------------

    func sendCode(to email: String) async throws {
        _ = try await client.send(API.code(email: email))
    }

    func signIn(email: String, code: String) async throws {
        let answer = try await client.send(API.verify(email: email, code: code))
        guard let tokens = answer.tokens else { throw APIError(code: .failed, message: "The service did not sign this phone in. Ask for a new code.", status: 200) }
        // Copies of another person's records never mix with this sign-in. A link shared before signing in stays.
        if let last = vault.read(String.self, from: "owner"), last != answer.me.id { wipeRecords() }
        do {
            try await client.signIn(with: tokens)
        } catch {
            throw APIError(code: .failed, message: "This phone refused to store the sign-in safely. Restart the phone, then try again.", status: 200)
        }
        vault.write(answer.me.id, as: "owner")
        me = answer.me
        farewell = nil
        saved.restore()
        phase = .signedIn
        await cameBack()
    }

    /// Signing out here works without a connection. Signing out everywhere needs the service.
    func signOut(everywhere: Bool) async throws {
        do {
            _ = try await client.send(API.signOut(everywhere: everywhere))
        } catch {
            if everywhere { throw error }
        }
        await leave()
    }

    func deleteAccount() async throws {
        _ = try await client.send(API.deleteAccount())
        await leave()
        farewell = "Your account and everything in it are gone."
    }

    private func leave() async {
        await client.forget()
        inbox.clear()
        wipeRecords()
        await pictures.wipe()
        await WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast)
        Handoff.emptyGroup()
        signedOut()
    }

    /// The service ended the sign-in. The copies on the phone stay locked away until the same person signs in again.
    private func sessionRanOut() {
        guard phase == .signedIn else { return }
        farewell = "You were signed out. Sign in again to go on."
        signedOut()
    }

    private func signedOut() {
        jobs.reset()
        search.reset()
        saved.reset()
        me = nil
        preferences = nil
        awaited = nil
        paths = [:]
        tab = .search
        phase = .signedOut
    }

    private func wipeRecords() {
        let link = inbox.waiting
        vault.wipe()
        ExportFile.remove()
        if let link { inbox.put(link) }
    }

    // Moving around -----------------------------------------------------------------------

    func open(_ route: Route) { paths[tab, default: []].append(route) }

    func open(_ address: URL) {
        inbox.take(address)
    }

    /// Reads a link, and opens the product by itself when the person stays on the search screen.
    func read(_ link: URL, via: String, fresh: Bool = false) async throws {
        wait(for: try await jobs.read(link: link, via: via, fresh: fresh))
    }
    func read(_ page: SharedPage, via: String) async throws {
        wait(for: try await jobs.read(page: page, via: via))
    }
    private func wait(for job: Job) {
        awaited = job.id
        if !job.isActive { jobEnded(job) }
    }

    private func jobEnded(_ job: Job) {
        guard awaited == job.id else { return }
        awaited = nil
        guard let product = job.productId, phase == .signedIn, tab == .search, paths[.search, default: []].isEmpty else { return }
        jobs.dismiss(job)
        open(.product(product))
    }
}
