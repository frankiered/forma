import XCTest
@testable import Forma

/// Order and choices for what a search found.
final class NarrowingTests: XCTestCase {
    func testOnlyWhatDiffersFromTheUsualIsSent() {
        XCTAssertEqual(Narrowing().query, [:])
        var narrowing = Narrowing()
        narrowing.order = .priceUp
        narrowing.condition = "used"
        narrowing.stores = ["zara", "vince"]
        narrowing.highest = "80"
        narrowing.mySize = true
        narrowing.likely = true
        narrowing.limit = 120
        XCTAssertEqual(narrowing.query, ["sort": "price_up", "condition": "used", "stores": "zara|vince", "max": "80", "mySize": "true", "likely": "true", "limit": "120"])
        XCTAssertEqual(narrowing.count, 6)
        XCTAssertEqual(narrowing.cleared.query, ["sort": "price_up"])
    }

    func testAPriceIsSentWithoutCentsOrSigns() {
        XCTAssertEqual(Narrowing.amount("$80.50"), "80")
        XCTAssertEqual(Narrowing.amount("1,200"), "1200")
        XCTAssertEqual(Narrowing.amount("12345678"), "123456")
        XCTAssertEqual(Narrowing.amount("cheap"), "")
    }

    @MainActor
    func testAChoiceAsksAgainAndStartsAtTheTop() async throws {
        let script = Script { _ in (200, Fixture.value("search-done")) }
        let model = SearchModel(client: script.client())
        model.text = "navy tee"
        await model.run()
        model.showMore()
        XCTAssertEqual(model.narrowing.limit, 120)
        model.change { $0.order = .priceDown }
        XCTAssertEqual(model.narrowing.limit, Narrowing.page)
        await model.settle()
        XCTAssertEqual(script.requests.last?.query, "sort=price_down")
        XCTAssertFalse(model.isNarrowing)
        XCTAssertEqual(model.inOrder.count, 2, "In this order everything stands in one line")
        XCTAssertTrue(model.confirmed.isEmpty)
    }

    @MainActor
    func testNewWordsBeginWithoutTheOldChoices() async throws {
        let script = Script { _ in (200, Fixture.value("search-done")) }
        let model = SearchModel(client: script.client())
        model.text = "navy tee"
        await model.run()
        model.change { $0.condition = "used" }
        model.text = "grey polo"
        await model.run()
        XCTAssertEqual(model.narrowing, Narrowing())
        XCTAssertFalse(model.confirmed.isEmpty)
    }

    @MainActor
    func testAChoiceThatDidNotArriveIsAskedForAgain() async throws {
        let script = Script { _ in (200, Fixture.value("search-done")) }
        let model = SearchModel(client: script.client())
        model.text = "navy tee"
        await model.run()
        script.change { _ in (400, ["error": ["code": "invalid", "message": "That did not work."]]) }
        model.change { $0.inStock = true }
        await model.settle()
        XCTAssertNotNil(model.problem)
        script.change { _ in (200, Fixture.value("search-done")) }
        await model.again()
        XCTAssertNil(model.problem)
        XCTAssertEqual(script.requests.last?.query, "inStock=true")
        XCTAssertEqual(script.calls("POST /search").count, 1)
    }
}
