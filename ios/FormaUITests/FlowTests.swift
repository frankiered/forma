import XCTest

final class FlowTests: ScreenTest {
    func testSigningInFromALoggedOutLaunch() {
        launch("signedOut")
        see(element("signin.name"))
        shoot("01 Signed out")
        enter("owner@example.com", into: "signin.email")
        press(element("signin.send"))
        enter("000000", into: "signin.code")
        let refusal = see(words("That code is not right"))
        shoot("02 Wrong code")
        XCTAssertTrue(refusal.isHittable, "The keyboard covers the reason")
        enter("123456", into: "signin.code")
        see(element("tab.Search"))
        shoot("03 Search")
    }

    func testALinkIsReadSavedAndStillThereAfterReopening() {
        launch("signedIn")
        enter(Self.link, into: "search.field")
        press(element("search.look"))
        see(words("Waiting to read the page"))
        shoot("04 Reading a link")
        let verdict = see(element("product.verdict"), within: 20)
        XCTAssertEqual(verdict.label, "Take the medium. The chest is yours; the length runs two centimeters long.")
        shoot("05 Product")

        press(element("size.L"))
        see(words("The sides stand away from you"))
        press(element("size.M"))
        press(element("product.save"))
        see(app.buttons.matching(identifier: "product.save").matching(NSPredicate(format: "label CONTAINS 'Saved'")).firstMatch)
        shoot("06 Product, saved")
        press(element("fold.Sizes side by side"))
        app.swipeUp()
        shoot("07 Sizes side by side")

        app.terminate()
        launch("keep")
        press(element("tab.Saved"))
        see(words("Heavy Cotton Tee"))
        see(element("saved.freshness"))
        shoot("08 Saved")
    }

    func testASharedLinkWaitsThroughAColdStartAndSigningIn() throws {
        launch("signedOut")
        see(element("signin.name"))
        app.terminate()

        // This is how the share sheet opens the app. The system passes no launch arguments then.
        var address = URLComponents()
        address.scheme = "forma"
        address.host = "import"
        address.queryItems = [URLQueryItem(name: "url", value: Self.link), URLQueryItem(name: "page", value: "link")]
        openFromOutside(try XCTUnwrap(address.url))
        see(words("The link you shared is kept"), within: 20)
        shoot("09 Shared link before signing in")
        signIn()
        see(element("incoming.yes"))
        shoot("10 Shared link asks first")
        press(element("incoming.yes"))
        see(element("product.verdict"), within: 20)
    }

    func testSavingOfflineIsSentAfterReconnecting() {
        launch("signedIn")
        openProduct()
        setNetwork(false)
        press(element("product.save"))
        see(words("It is sent when you are online"))
        app.terminate()

        launch("keep", ["-FormaStubOffline", "YES"])
        see(words("You are offline"))
        press(element("tab.Saved"))
        see(words("Waiting to be sent"))
        shoot("11 Saved, offline")
        setNetwork(true)
        gone(words("Waiting to be sent"), within: 15)
        see(words("Heavy Cotton Tee"))
    }

    func testCheckoutReadsTheOldPriceAgainAndOnlyOpensTheShop() {
        launch("signedIn")
        openProduct()
        press(element("product.shop"))
        see(element("checkout.open"))
        see(words("$54.00"), within: 20)
        XCTAssertTrue(words("never buys anything").exists)
        shoot("12 Continue at the shop")
        press(element("checkout.open"))
        let browser = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        XCTAssertTrue(browser.wait(for: .runningForeground, timeout: 30), "The shop opens in the system browser")
        app.activate()
        press(app.alerts.buttons["Yes, I ordered it"])
        see(words("Marked as ordered"))
        shoot("13 Marked as ordered")
    }
}
