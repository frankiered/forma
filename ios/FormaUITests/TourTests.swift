import XCTest

/// Opens every main screen once and keeps a picture of it.
final class TourTests: ScreenTest {
    private static let largestText = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]

    private func goBack() { app.navigationBars.buttons.firstMatch.tap() }

    func testSearchingWithWordsFillsThreeGroups() {
        launch("signedIn")
        enter("navy cotton tee with a clean waist under 90 dollars", into: "search.field")
        press(element("search.look"))
        see(words("Matches every filter"))
        see(words("Might match"), within: 15)
        shoot("20 Search results")
        press(element("fold.What you asked for"))
        shoot("21 Filters")
        press(element("fold.What you asked for"))
        press(element("results.filter"))
        see(element("filter.show"))
        shoot("21b Sort and filter")
        press(element("filter.show"))
        let links = words("Links nobody could check")
        see(links)
        bring(links)
        shoot("22 Search results, lower down")
    }

    func testAStoreThatRefusesServersAsksForThePage() {
        launch("signedIn")
        enter("https://www.closedmill.example/tee/5", into: "search.field")
        press(element("search.look"))
        see(element("job.browse"))
        shoot("23 A store that refuses servers")
        press(element("job.browse"))
        see(element("browser.read"))
        shoot("24 In-app browser")
        press(element("browser.close"))
        see(element("job.browse"))
    }

    func testComparingTwoSavedPieces() {
        launch("signedIn")
        press(element("tab.Saved"))
        press(element("saved.compare"))
        let pieces = app.buttons.matching(identifier: "saved.item")
        see(pieces.element(boundBy: 1))
        pieces.element(boundBy: 0).tap()
        pieces.element(boundBy: 1).tap()
        see(words("The merino tee is closer to you"))
        shoot("25 Compare")
        app.swipeUp()
        shoot("26 Compare, the numbers")
        app.swipeDown()
        press(element("compare.close"))
    }

    func testTheWardrobe() {
        launch("signedIn")
        press(element("tab.Wardrobe"))
        see(words("Alpha Cotton Tee"))
        shoot("27 Wardrobe")
        press(app.buttons.matching(identifier: "wardrobe.item").element(boundBy: 0))
        press(element("garment.wear"))
        see(element("sheet.finish"))
        shoot("28 Log a wear")
        press(element("sheet.finish"))
        gone(element("sheet.finish"))
        see(words("Worn 2 times"))
        shoot("29 One piece")
    }

    func testEveryPageOfTheProfile() {
        launch("signedIn")
        press(element("tab.Profile"))
        see(words("owner@example.com"))
        shoot("30 Profile")
        let pages = [
            ("Body", "Nov 2, 2026"), ("Preferences", "Usual price cap"), ("Trial ranges", "Fabric that barely stretches"), ("Outcomes", "Fine Merino Tee"), ("Stores", "Sample House"),
            ("Claude and ChatGPT", "Which chat?"), ("Export", "Prepare the file"), ("Delete account", "Delete my account"),
        ]
        for (index, page) in pages.enumerated() {
            press(element("profile.\(page.0)"))
            see(words(page.1))
            shoot("\(31 + index) \(page.0)")
            goBack()
        }
    }

    func testTheLargestTextStillWorks() {
        launch("signedIn", Self.largestText)
        see(element("search.field"))
        shoot("40 Search, largest text")
        openProduct()
        shoot("41 Product, largest text")
        bring(element("product.save"))
        shoot("42 Save, largest text")
        press(element("product.shop"))
        bring(see(element("checkout.open")))
        shoot("43 Checkout, largest text")
    }

    func testTheLargestTextFitsEveryTab() {
        launch("signedIn", Self.largestText)
        press(element("tab.Saved"))
        see(words("Fine Merino Tee"))
        shoot("44 Saved, largest text")
        press(element("tab.Wardrobe"))
        see(words("Alpha Cotton Tee"))
        shoot("45 Wardrobe, largest text")
        press(element("tab.Profile"))
        see(words("owner@example.com"))
        shoot("46 Profile, largest text")
        press(element("profile.Body"))
        see(words("Nov 2, 2026"))
        shoot("47 Body, largest text")
    }
}
