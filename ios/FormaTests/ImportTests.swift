import ImageIO
import UniformTypeIdentifiers
import XCTest
@testable import Forma

@MainActor
final class ImportTests: XCTestCase {
    private let link = URL(string: "https://www.samplehouse.example/us/heavy-cotton-tee-p1001.html")!

    private func job(_ status: String, product: String? = nil) -> JSONValue {
        var job = Fixture.value("job")
        job["status"] = .string(status)
        job["productId"] = .optional(product)
        return job
    }

    private func model(_ script: Script, _ vault: Vault, _ secrets: SecretStore) -> AppModel {
        let session = APIClient.privateSession(protocols: [ScriptedProtocol.self])
        return AppModel(Surroundings(site: URL(string: "https://service.example")!, session: session, pictureSession: session, secrets: secrets, vault: vault))
    }

    func testTheSameLinkTwiceGivesOneJob() async throws {
        let queued = job("queued")
        let script = Script { _ in
            Thread.sleep(forTimeInterval: 0.05)
            return (200, queued)
        }
        let jobs = JobCenter(client: script.client(), interval: .seconds(60))
        let link = self.link
        let tracked = try XCTUnwrap(URL(string: link.absoluteString + "?utm_source=share"))
        async let first = jobs.read(link: link, via: "share")
        async let second = jobs.read(link: tracked, via: "share")
        let both = try await [first, second]
        XCTAssertEqual(Set(both.map(\.id)).count, 1)
        _ = try await jobs.read(link: link, via: "share")
        XCTAssertEqual(script.calls("POST /imports").count, 1)
        XCTAssertEqual(jobs.jobs.count, 1)
        jobs.reset()
    }

    func testAJobIsFollowedToItsEndAndTakenUpAgain() async throws {
        let queued = job("queued")
        var answers = [job("running"), job("running"), job("done", product: "p")]
        let script = Script { request in
            if request.method == "POST" { return (200, queued) }
            if request.path == "/jobs" { return (200, ["items": []]) }
            return (200, answers.count > 1 ? answers.removeFirst() : answers[0])
        }
        let jobs = JobCenter(client: script.client(), interval: .milliseconds(20))
        var ended: [String?] = []
        jobs.onEnd = { ended.append($0.productId) }
        _ = try await jobs.read(link: link, via: "paste")
        jobs.rest()
        let asked = script.requests.count
        try await Task.sleep(for: .milliseconds(100))
        XCTAssertEqual(script.requests.count, asked, "Nothing is asked while the app is away")
        await jobs.resume()
        await eventually("the job ends") { !ended.isEmpty }
        XCTAssertEqual(ended, ["p"])
        XCTAssertTrue(jobs.active.isEmpty)
    }

    func testASharedLinkSurvivesAColdStartAndSigningIn() async throws {
        let vault = Fixture.vault()
        let script = Script { request in
            switch request.call {
            case "POST /auth/verify": return (200, Fixture.value("verify"))
            case "GET /preferences": return (200, Fixture.value("preferences"))
            default: return (200, ["items": []])
            }
        }
        let secrets = MemorySecrets()
        let address = try XCTUnwrap(Handoff.address(for: link))
        let first = model(script, vault, secrets)
        await first.start()
        XCTAssertEqual(first.phase, .signedOut)
        first.open(address)

        let second = model(script, vault, secrets)
        await second.start()
        try await second.signIn(email: "owner@example.com", code: "123456")
        XCTAssertEqual(second.phase, .signedIn)
        XCTAssertEqual(second.inbox.waiting?.page.url, link.absoluteString)
        XCTAssertTrue(script.calls("POST /imports").isEmpty, "Nothing is sent before the person confirms")
    }

    func testSigningOutLeavesNothingBehind() async throws {
        let vault = Fixture.vault()
        let script = Script { request in
            switch request.call {
            case "GET /preferences": return (200, Fixture.value("preferences"))
            case "GET /saved": return (200, Fixture.value("saved"))
            case "POST /auth/signout": return (200, ["ok": true])
            default: return (200, ["items": []])
            }
        }
        let secrets = MemorySecrets(Fixture.tokens)
        let address = try XCTUnwrap(Handoff.address(for: link))
        let app = model(script, vault, secrets)
        await app.start()
        XCTAssertEqual(app.saved.items.count, 2)
        XCTAssertTrue(FileManager.default.fileExists(atPath: vault.folder.path))
        app.open(address)
        try await app.signOut(everywhere: true)
        XCTAssertEqual(script.calls("POST /auth/signout").first?.body["everywhere"].asBool, true)
        XCTAssertEqual(app.phase, .signedOut)
        XCTAssertTrue(app.saved.items.isEmpty)
        XCTAssertNil(app.inbox.waiting)
        XCTAssertNil(try secrets.read())
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.folder.path))
    }

    func testAPhotoIsMadeSmallerAndLosesItsPlace() throws {
        let photo = try original(width: 3000, height: 2000)
        XCTAssertNotNil(properties(photo)[kCGImagePropertyGPSDictionary as String])
        let small = try XCTUnwrap(PhotoShrinker.shrink(photo))
        let found = properties(small)
        XCTAssertNil(found[kCGImagePropertyGPSDictionary as String])
        XCTAssertEqual(found[kCGImagePropertyPixelWidth as String] as? Int, 2048)
        XCTAssertLessThanOrEqual(small.count, PhotoShrinker.maxBytes)
        XCTAssertNil(PhotoShrinker.shrink(Data("not a photo".utf8)))
    }

    private func properties(_ data: Data) -> [String: Any] {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return [:] }
        return CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any] ?? [:]
    }

    private func original(width: Int, height: Int) throws -> Data {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format).image { context in
            UIColor.brown.setFill()
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
        }
        let data = NSMutableData()
        let target = try XCTUnwrap(CGImageDestinationCreateWithData(data as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil))
        let pixels = try XCTUnwrap(image.cgImage)
        let place: [CFString: Any] = [kCGImagePropertyGPSLatitude: 10.5, kCGImagePropertyGPSLatitudeRef: "N", kCGImagePropertyGPSLongitude: 20.5, kCGImagePropertyGPSLongitudeRef: "E"]
        CGImageDestinationAddImage(target, pixels, [kCGImagePropertyGPSDictionary: place] as CFDictionary)
        XCTAssertTrue(CGImageDestinationFinalize(target))
        return data as Data
    }
}
