import Security
import XCTest
@testable import Forma

final class KeychainTests: XCTestCase {
    private let keychain = Keychain(service: "app.forma.tests", account: "session")

    override func setUpWithError() throws {
        do {
            try keychain.delete()
            try keychain.write(Data("probe".utf8))
        } catch let error as KeychainError where error.status == errSecMissingEntitlement {
            throw XCTSkip("This build has no identifier, so the Keychain refuses it. Run the tests from a signed build.")
        }
        try keychain.delete()
    }

    override func tearDownWithError() throws { try? keychain.delete() }

    func testWritesReplacesReadsAndDeletes() throws {
        XCTAssertNil(try keychain.read())
        try keychain.write(Data("one".utf8))
        try keychain.write(Data("two".utf8))
        XCTAssertEqual(try keychain.read(), Data("two".utf8))
        try keychain.delete()
        XCTAssertNil(try keychain.read())
        XCTAssertNoThrow(try keychain.delete())
    }

    func testTheItemStaysOnThisDevice() throws {
        try keychain.write(Data("one".utf8))
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword, kSecAttrService: "app.forma.tests", kSecAttrAccount: "session", kSecReturnAttributes: true, kSecMatchLimit: kSecMatchLimitOne,
        ]
        var found: CFTypeRef?
        XCTAssertEqual(SecItemCopyMatching(query as CFDictionary, &found), errSecSuccess)
        let item = try XCTUnwrap(found as? [String: Any])
        XCTAssertEqual(item[kSecAttrAccessible as String] as? String, kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String)
    }
}
