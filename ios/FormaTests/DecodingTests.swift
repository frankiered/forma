import XCTest
@testable import Forma

/// The fixtures were checked against the contract's own schemas when they were written. Here the app's types have to read them.
final class DecodingTests: XCTestCase {
    func testEveryFixtureReads() throws {
        XCTAssertEqual(try Fixture.record(SignInAnswer.self, "verify").tokens?.accessToken, "stub-access")
        XCTAssertEqual(try Fixture.record(Tokens.self, "tokens").me.email, "owner@example.com")
        XCTAssertEqual(try Fixture.record(Preferences.self, "preferences").unit, .cm)
        XCTAssertEqual(try Fixture.record(Items<BodySnapshot>.self, "body").items.count, 2)
        XCTAssertEqual(try Fixture.record(Items<Garment>.self, "garments").items.first?.measurements.count, 8)
        XCTAssertEqual(try Fixture.record(Items<ProductSummary>.self, "products").items.count, 3)
        XCTAssertEqual(try Fixture.record(Items<SavedItem>.self, "saved").items.first?.offer?.price, 95)
        XCTAssertTrue(try Fixture.record(Job.self, "job").isActive)
        XCTAssertEqual(try Fixture.record(SearchState.self, "search").understood.colour, "navy")
        XCTAssertEqual(try Fixture.record(SearchState.self, "search-done").live.count, 2)
        XCTAssertEqual(try Fixture.record(SearchState.self, "search-done").facets.price.max, 95)
        XCTAssertEqual(try Fixture.record(Items<PastSearch>.self, "searches").items.count, 2)
        XCTAssertEqual(try Fixture.record(StoreList.self, "stores").items[1].capabilities.reading.status, .blocked)
        XCTAssertEqual(try Fixture.record(Comparison.self, "compare").rows.count, 6)
        XCTAssertTrue(try Fixture.record(Checkout.self, "checkout").stale)
        XCTAssertEqual(try Fixture.record(ChartResult.self, "chart").measurements.count, 3)
        XCTAssertEqual(try Fixture.record(OutcomeList.self, "outcomes").report.regionsAgreed, 2)
        XCTAssertEqual(try Fixture.record(FitState.self, "fit").current.settings["bands"]["low"]["chest"]["min"].asNumber, 50)
        XCTAssertEqual(try Fixture.record(Items<Assistant>.self, "ai").items.first?.manual.label, "Open chat and paste")
        XCTAssertFalse(try Fixture.record(ChatRequest.self, "handoff").leftOut.isEmpty)
        XCTAssertEqual(try Fixture.record(ChatAnswer.self, "answer").items.count, 2)
    }

    func testProductKeepsUnknownApartFromZero() throws {
        let product = try Fixture.record(Product.self, "product")
        XCTAssertEqual(product.analysis.sizes.count, 4)
        let medium = try XCTUnwrap(product.analysis(for: "M"))
        let collar = try XCTUnwrap(medium.fields.first { $0.field == "collar" })
        XCTAssertNil(collar.cm)
        XCTAssertEqual(collar.position, .unknown)
        let length = try XCTUnwrap(medium.fields.first { $0.field == "frontLength" })
        XCTAssertEqual(length.position, .above)
        XCTAssertEqual(product.offer(colour: "Navy", size: "XL")?.availability, .outOfStock)
        XCTAssertEqual(product.line(for: "M"), product.analysis.sentence)
        XCTAssertEqual(product.line(for: "L"), product.analysis(for: "L")?.summary)
    }

    func testNewFieldsAndNewWordsDoNotBreakAnAnswer() throws {
        var job = Fixture.value("job")
        job["somethingNew"] = ["a": 1]
        job["status"] = "thinking"
        job["code"] = "another_reason"
        let read = try job.decoded(as: Job.self)
        XCTAssertEqual(read.status, .running)
        XCTAssertEqual(read.code, .failed)
    }

    func testNullIsSentAsNull() throws {
        let nothing: Double? = nil
        let two: Double? = 2
        let body: JSONValue = ["overall": .optional(nothing), "rideUp": .optional(two), "ratings": .ratings(["chest": -1])]
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        XCTAssertEqual(String(decoding: try encoder.encode(body), as: UTF8.self), #"{"overall":null,"ratings":{"chest":-1},"rideUp":2}"#)
    }

    func testMomentsWithMicrosecondsAndPlainDays() throws {
        let moment = try XCTUnwrap(Moment.date("2026-12-16T15:04:05.123456Z"))
        XCTAssertEqual(moment.timeIntervalSince1970, 1_797_433_445.123456, accuracy: 0.001)
        XCTAssertNotNil(Moment.date("2026-12-16T15:04:05+00:00"))
        XCTAssertNil(Moment.date("yesterday"))
        XCTAssertEqual(Moment.day("2026-01-31"), "Jan 31, 2026")
        XCTAssertEqual(Moment.day(nil), "Undated")
    }

    func testLengthsRoundLikeTheWebsite() {
        XCTAssertEqual(Measure.length(52, .cm), "52 cm")
        XCTAssertEqual(Measure.length(52, .inch), "20.47 in")
        XCTAssertEqual(Measure.difference(1.5, .cm), "+1.5 cm")
        XCTAssertEqual(Measure.difference(-0.01, .cm), "0 cm")
        XCTAssertEqual(Measure.length(nil, .cm), "Not published")
        XCTAssertEqual(Measure.typed("52,5"), 52.5)
        XCTAssertNil(Measure.typed("50-52"))
        XCTAssertNil(Measure.typed("0"))
    }
}
