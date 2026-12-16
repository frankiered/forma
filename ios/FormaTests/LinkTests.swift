import JavaScriptCore
import XCTest
@testable import Forma

final class LinkTests: XCTestCase {
    func testFindsTheLinkInSharedText() {
        XCTAssertEqual(LinkFinder.link(in: "Look at this https://www.zara.com/us/en/tee-p01.html?v1=12 so good")?.absoluteString, "https://www.zara.com/us/en/tee-p01.html?v1=12")
        XCTAssertEqual(LinkFinder.link(in: "  https://shop.example/a\n")?.absoluteString, "https://shop.example/a")
        XCTAssertEqual(LinkFinder.link(in: "www.samplehouse.com/tee")?.scheme, "https")
    }

    func testWordsAndOddAddressesAreNotLinks() {
        XCTAssertNil(LinkFinder.link(in: "navy tee with a straight hem under 90 dollars"))
        XCTAssertNil(LinkFinder.link(in: "write to someone@example.com"))
        for text in ["ftp://shop.example/a", "https://user:secret@shop.example/a", "https://shop.example:8080/a", "https://127.0.0.1/a", "https://localhost/a", "javascript:alert(1)"] {
            XCTAssertNil(URL(string: text).flatMap { LinkFinder.webAddress($0) }, text)
        }
    }

    func testTheSamePageHasOneKey() throws {
        let links = ["https://www.shop.example/tee/?utm_source=mail&color=navy", "https://shop.example/tee?color=navy&gclid=1", "https://SHOP.example/tee?color=navy#top"]
        let keys = links.compactMap { URL(string: $0) }.map { LinkFinder.key(for: $0) }
        XCTAssertEqual(keys.count, 3)
        XCTAssertEqual(Set(keys).count, 1)
        let white = try XCTUnwrap(URL(string: "https://shop.example/tee?color=white"))
        XCTAssertNotEqual(keys[0], LinkFinder.key(for: white))
    }

    func testTheHandOffSurvivesTheTrip() throws {
        let url = try XCTUnwrap(URL(string: "https://shop.example/tee?a=1&b=two%20words#c"))
        let address = try XCTUnwrap(Handoff.address(for: url, carrier: .clipboard))
        XCTAssertEqual(address.scheme, AppInfo.scheme)
        XCTAssertEqual(Handoff.read(address), Handoff.Incoming(url: url, carrier: .clipboard))
        let local = try XCTUnwrap(URL(string: "\(AppInfo.scheme)://import?url=file:///etc/passwd"))
        XCTAssertNil(Handoff.read(local))
        let other = try XCTUnwrap(URL(string: "other://import?url=https://shop.example/tee"))
        XCTAssertNil(Handoff.read(other))
    }

    func testTheBuildSettingsArrive() {
        XCTAssertEqual(AppInfo.site?.scheme, "https")
        XCTAssertNotNil(AppInfo.site?.host())
        XCTAssertFalse(AppInfo.name.isEmpty)
        XCTAssertNil(AppInfo.appGroup, "App Groups are off unless a build turns them on")
    }

    /// The same file runs in Safari and in the in-app browser. Here it gets a page made of three fields.
    func testThePageReaderGivesBackThePage() throws {
        let file = try XCTUnwrap(Bundle.main.url(forResource: "ReadPage", withExtension: "js"))
        let script = try String(contentsOf: file, encoding: .utf8)
        let context = try XCTUnwrap(JSContext())
        context.evaluateScript("var document = { URL: 'https://shop.example/tee', title: 'Tee', documentElement: { outerHTML: new Array(4000001).join('x') } };")
        context.evaluateScript(script)
        context.evaluateScript("var got; ExtensionPreprocessingJS.run({ completionFunction: function (page) { got = page; } });")
        XCTAssertNil(context.exception)
        XCTAssertEqual(context.evaluateScript("got.url")?.toString(), "https://shop.example/tee")
        XCTAssertEqual(context.evaluateScript("got.title")?.toString(), "Tee")
        XCTAssertEqual(context.evaluateScript("got.html.length")?.toInt32(), 3_500_000)
    }

    func testALargePageLosesItsStylesBeforeItsFacts() {
        let page = "<style>" + String(repeating: "a", count: 500) + "</style><p>100% cotton</p>"
        XCTAssertEqual(PageText.fit(page), page)
        XCTAssertEqual(PageText.fit(page, characters: 100), "<p>100% cotton</p>")
        XCTAssertEqual(PageText.fit(String(repeating: "b", count: 300), characters: 100).count, 100)
        XCTAssertLessThanOrEqual(PageText.fit(String(repeating: "\"", count: 300), characters: 300, bytes: 200).utf8.count, 100)
    }
}
