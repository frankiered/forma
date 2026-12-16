import XCTest

/// Drives the app against the stand-in service inside it. No test here talks to the real service or to a shop.
@MainActor
class ScreenTest: XCTestCase {
    lazy var app = XCUIApplication()
    static let link = "https://www.samplehouse.example/us/heavy-cotton-tee-p1001.html"

    override func setUp() async throws { continueAfterFailure = false }

    /// `signedOut` and `signedIn` start fresh. `keep` goes on from the last launch.
    func launch(_ mode: String, _ more: [String] = []) {
        app.launchArguments = ["-FormaStub", mode] + more
        app.launch()
    }

    func element(_ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }

    func words(_ text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    @discardableResult
    func see(_ element: XCUIElement, within seconds: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        if !element.waitForExistence(timeout: seconds) {
            shoot("Missing")
            XCTFail("Not on screen: \(element)", file: file, line: line)
        }
        return element
    }

    func gone(_ element: XCUIElement, within seconds: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
        let isGone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        XCTAssertEqual(XCTWaiter().wait(for: [isGone], timeout: seconds), .completed, "Still on screen: \(element)", file: file, line: line)
    }

    /// Scrolls until the element can be touched, then touches it.
    func press(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        see(element, file: file, line: line)
        bring(element, file: file, line: line)
        element.tap()
    }

    func bring(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        var tries = 0
        while !element.isHittable, tries < 14 {
            app.swipeUp(velocity: .slow)
            tries += 1
        }
        XCTAssertTrue(element.isHittable, "Cannot be reached by scrolling: \(element)", file: file, line: line)
    }

    func enter(_ text: String, into id: String) {
        press(element(id))
        element(id).typeText(text)
    }

    func shoot(_ name: String) {
        let picture = XCTAttachment(screenshot: app.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    // Steps that several tests share --------------------------------------------------

    func signIn() {
        enter("owner@example.com", into: "signin.email")
        press(element("signin.send"))
        enter("123456", into: "signin.code")
    }

    /// Pastes the link, waits for the page to be read, and ends on the product.
    func openProduct() {
        enter(Self.link, into: "search.field")
        press(element("search.look"))
        see(element("product.verdict"), within: 20)
    }

    /// The test runs in another process, so the switch travels as a system notification.
    func setNetwork(_ isOnline: Bool) {
        let name = CFNotificationName("app.forma.stub.\(isOnline ? "online" : "offline")" as CFString)
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), name, nil, nil, true)
    }
}
