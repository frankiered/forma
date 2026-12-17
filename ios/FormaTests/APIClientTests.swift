import XCTest
@testable import Forma

final class APIClientTests: XCTestCase {
    func testParallelRefusalsRenewTheSignInOnce() async throws {
        let script = Script { request in
            if request.call == "POST /auth/refresh" {
                Thread.sleep(forTimeInterval: 0.1)
                return (200, Fixture.freshTokens)
            }
            if request.token == "Bearer new" { return (200, Fixture.value("preferences")) }
            return (401, Fixture.refusal("signed_out", "Sign in again."))
        }
        let secrets = MemorySecrets(Fixture.tokens)
        let client = script.client(secrets)
        try await withThrowingTaskGroup(of: Preferences.self) { group in
            for _ in 0..<6 { group.addTask { try await client.send(API.preferences()) } }
            for try await found in group { XCTAssertEqual(found.unit, .cm) }
        }
        XCTAssertEqual(script.calls("POST /auth/refresh").count, 1)
        XCTAssertEqual(script.calls("POST /auth/refresh").first?.body["refreshToken"], "refresh-1")
        let data = try XCTUnwrap(secrets.read())
        XCTAssertEqual(try JSONDecoder().decode(Tokens.self, from: data).refreshToken, "refresh-2")
    }

    func testARefusedRenewalEndsTheSession() async throws {
        let script = Script { _ in (401, Fixture.refusal("signed_out", "Sign in again.")) }
        let secrets = MemorySecrets(Fixture.tokens)
        let client = script.client(secrets)
        let ended = expectation(description: "The app hears that the session ended")
        await client.whenSignedOut { ended.fulfill() }
        do {
            _ = try await client.send(API.preferences())
            XCTFail("It should have been refused")
        } catch let error as APIError {
            XCTAssertEqual(error.code, .signedOut)
        }
        await fulfillment(of: [ended], timeout: 2)
        XCTAssertNil(try secrets.read())
    }

    func testBeingOfflineDuringARenewalKeepsTheSignIn() async throws {
        let script = Script { request in
            if request.call == "POST /auth/refresh" { throw URLError(.notConnectedToInternet) }
            return (401, Fixture.refusal("signed_out", "Sign in again."))
        }
        let secrets = MemorySecrets(Fixture.tokens)
        do {
            _ = try await script.client(secrets).send(API.preferences())
            XCTFail("It should have failed")
        } catch let error as APIError {
            XCTAssertTrue(error.isOffline)
        }
        XCTAssertNotNil(try secrets.read())
    }

    func testEveryPostCarriesAKeyAndARepeatUsesTheSameOne() async throws {
        var failures = 2
        let script = Script { _ in
            failures -= 1
            if failures >= 0 { throw URLError(.networkConnectionLost) }
            return (200, Fixture.value("job"))
        }
        _ = try await script.client().send(API.read(link: "https://www.samplehouse.example/tee", via: "paste"))
        let keys = script.requests.compactMap(\.key)
        XCTAssertEqual(keys.count, 3)
        XCTAssertEqual(Set(keys).count, 1)
        XCTAssertNotNil(UUID(uuidString: keys.first ?? ""))
    }

    func testTappingAgainAfterNoAnswerUsesTheKeyOfTheFirstTry() async throws {
        let script = Script { _ in throw URLError(.notConnectedToInternet) }
        let client = script.client()
        let wash: JSONValue = ["washedOn": "2026-12-16", "method": "Cold", "notes": ""]
        _ = try? await client.send(API.addWash(to: "g", wash))
        script.change { _ in (200, Fixture.value("garments")["items"].asArray![0]) }
        _ = try await client.send(API.addWash(to: "g", wash))
        _ = try await client.send(API.addWash(to: "g", wash))
        let keys = script.requests.compactMap(\.key)
        XCTAssertEqual(keys.count, 3)
        XCTAssertEqual(keys[0], keys[1], "The second try is the same request")
        XCTAssertNotEqual(keys[1], keys[2], "Once answered, the same words are a new request")
    }

    func testAChangeIsSentOnlyOnce() async throws {
        let script = Script { _ in throw URLError(.networkConnectionLost) }
        _ = try? await script.client().send(API.change(preferences: ["version": 1]))
        XCTAssertEqual(script.requests.count, 1)
        XCTAssertNil(script.requests.first?.key)
    }

    func testAConflictCarriesTheNewerRecord() async throws {
        let script = Script { _ in (409, Fixture.value("conflict")) }
        do {
            _ = try await script.client().send(API.change(garment: "g", ["notes": "Mine", "version": 1]))
            XCTFail("It should have been refused")
        } catch let error as APIError {
            XCTAssertEqual(error.code, .conflict)
            XCTAssertEqual(error.current?["version"].asNumber, 4)
            XCTAssertEqual(error.message, "Someone changed this first.")
        }
    }

    @MainActor
    func testBothVersionsAreOfferedAndKeepingMineUsesTheNewVersion() async throws {
        let script = Script { request in
            if request.body["version"].asNumber == 1 { return (409, Fixture.value("conflict")) }
            var garment = Fixture.value("garments")["items"].asArray![0]
            garment["notes"] = request.body["notes"]
            return (200, garment)
        }
        let client = script.client()
        let runner = Runner()
        var saved: Garment?
        await runner.change(["notes": "Mine"], version: 1) {
            try await client.send(API.change(garment: "g", $0))
        } done: {
            saved = $0
        }
        let conflict = try XCTUnwrap(runner.conflict)
        let difference = try XCTUnwrap(Conflict.differences(mine: conflict.mine, theirs: conflict.theirs).first)
        XCTAssertEqual(difference.mine, "Mine")
        XCTAssertEqual(difference.theirs, "Changed on the website.")
        await conflict.keepMine()
        XCTAssertEqual(saved?.notes, "Mine")
        XCTAssertEqual(script.requests.last?.body["version"].asNumber, 4)
        XCTAssertNil(runner.conflict)
        conflict.useNewer()
        XCTAssertEqual(saved?.notes, "Changed on the website.")
    }

    func testTheServicesOwnWordsAreShown() async throws {
        let script = Script { _ in (429, Fixture.refusal("rate_limited", "Wait two minutes before asking for another code.")) }
        do {
            _ = try await script.client(MemorySecrets()).send(API.code(email: "a@example.com"))
            XCTFail("It should have been refused")
        } catch {
            XCTAssertEqual(error.words, "Wait two minutes before asking for another code.")
        }
        XCTAssertEqual(script.requests.count, 1)
        XCTAssertNil(script.requests.first?.token, "Asking for a code needs no sign-in")
    }

    func testAnErrorPageOfTheHostIsRepeatedAndThenExplained() async throws {
        let script = Script { _ in (503, "not our error") }
        do {
            _ = try await script.client().send(API.saved())
            XCTFail("It should have failed")
        } catch let error as APIError {
            XCTAssertEqual(error.code, .unavailable)
        }
        XCTAssertEqual(script.requests.count, APIClient.attempts)
    }

    func testAPlusSignSurvivesInAQuery() async throws {
        let script = Script { _ in (200, ["items": []]) }
        _ = try await script.client().send(Call<Items<Job>>.get("/jobs", ["size": "M+ L"]))
        XCTAssertEqual(script.requests.first?.query, "size=M%2B%20L")
    }

    func testAPhotoIsSentAsAForm() throws {
        let form = MultipartForm(Upload(data: Data("pixels".utf8), fileName: "photo.jpg", mimeType: "image/jpeg", fields: ["caption": "Front"]), boundary: "b")
        XCTAssertEqual(form.contentType, "multipart/form-data; boundary=b")
        let text = String(decoding: form.body, as: UTF8.self)
        XCTAssertTrue(text.contains("name=\"caption\"\r\n\r\nFront\r\n"))
        XCTAssertTrue(text.contains("name=\"file\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\npixels\r\n--b--"))
    }
}
