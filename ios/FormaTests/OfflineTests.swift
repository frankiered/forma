import XCTest
@testable import Forma

@MainActor
final class OfflineTests: XCTestCase {
    private let offline: Script.Reply = { _ in throw URLError(.notConnectedToInternet) }
    private let answerID = "11111111-1111-4111-8111-111111111111"

    func testSavingOfflineShowsAtOnceAndIsSentLater() async throws {
        let script = Script(offline)
        let vault = Fixture.vault()
        let product = try Fixture.record(Product.self, "product")
        let store = SavedStore(client: script.client(), vault: vault)
        await store.save(product, size: "M", colour: "Navy")
        XCTAssertEqual(store.items.count, 1)
        XCTAssertTrue(store.isWaiting(store.items[0]))
        XCTAssertEqual(store.items[0].sentence, product.analysis.sentence)

        // The app was closed and opened again, still offline.
        let later = SavedStore(client: script.client(), vault: vault)
        later.restore()
        XCTAssertEqual(later.items.count, 1)
        let key = try XCTUnwrap(later.outbox.edits.first?.id)

        let answer = Fixture.savedItem(answerID, product: Fixture.value("products")["items"].asArray![0])
        script.change { request in
            if request.method == "POST" { return (200, answer) }
            return (200, ["items": [answer]])
        }
        await later.refresh()
        XCTAssertEqual(later.items.map(\.id), [answerID])
        XCTAssertTrue(later.outbox.edits.isEmpty)
        XCTAssertEqual(script.calls("POST /saved").last?.key, key, "The queue keeps its key")
        XCTAssertNotNil(later.updatedAt)
    }

    func testSavingAndRemovingOfflineSendsNothing() async throws {
        let script = Script(offline)
        let store = SavedStore(client: script.client(), vault: Fixture.vault())
        let product = try Fixture.record(Product.self, "product")
        await store.save(product, size: "M", colour: "Navy")
        await store.remove(store.items[0])
        XCTAssertTrue(store.items.isEmpty)
        XCTAssertTrue(store.outbox.edits.isEmpty)
    }

    func testTwoNotesBecomeOneChange() async throws {
        let item = Fixture.savedItem("a")
        let script = Script { _ in (200, ["items": [item]]) }
        let store = SavedStore(client: script.client(), vault: Fixture.vault())
        await store.refresh()
        script.change(offline)
        await store.change(note: "First", on: store.items[0])
        await store.change(note: "Second", on: store.items[0])
        XCTAssertEqual(store.outbox.edits.count, 1)
        XCTAssertEqual(store.items[0].note, "Second")
    }

    func testAQueuedNoteThatMeetsANewerOneOffersBoth() async throws {
        let first = Fixture.savedItem("a", version: 1)
        let theirs = Fixture.savedItem("a", version: 5, note: "Theirs")
        let mine = Fixture.savedItem("a", version: 6, note: "Mine")
        let script = Script { _ in (200, ["items": [first]]) }
        let store = SavedStore(client: script.client(), vault: Fixture.vault())
        await store.refresh()
        script.change { request in
            if request.body["version"].asNumber == 5 { return (200, mine) }
            return (409, Fixture.refusal("conflict", "Someone changed this first.", current: theirs))
        }
        await store.change(note: "Mine", on: store.items[0])
        let conflict = try XCTUnwrap(store.outbox.conflicts.first)
        XCTAssertEqual(conflict.theirs["note"].asString, "Theirs")
        await store.outbox.keepMine(conflict)
        XCTAssertEqual(store.items[0].note, "Mine")
        XCTAssertEqual(store.items[0].version, 6)
        XCTAssertTrue(store.outbox.conflicts.isEmpty)
    }

    func testAnAnswerThatGotLostIsNotAConflict() async throws {
        let first = Fixture.savedItem("a", version: 1)
        let second = Fixture.savedItem("a", version: 2, note: "Mine")
        let script = Script { _ in (200, ["items": [first]]) }
        let store = SavedStore(client: script.client(), vault: Fixture.vault())
        await store.refresh()
        script.change { _ in (409, Fixture.refusal("conflict", "Someone changed this first.", current: second)) }
        await store.change(note: "Mine", on: store.items[0])
        XCTAssertTrue(store.outbox.conflicts.isEmpty)
        XCTAssertEqual(store.items[0].version, 2)
    }

    func testARefusedChangeIsDroppedAndSaid() async throws {
        let script = Script { _ in (400, Fixture.refusal("invalid", "That size is not sold.")) }
        let store = SavedStore(client: script.client(), vault: Fixture.vault())
        let product = try Fixture.record(Product.self, "product")
        await store.save(product, size: "M", colour: "Navy")
        XCTAssertTrue(store.items.isEmpty)
        XCTAssertEqual(store.outbox.refusals, ["Saving Heavy Cotton Tee: That size is not sold."])
    }
}
