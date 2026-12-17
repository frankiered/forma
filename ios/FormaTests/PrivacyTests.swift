import XCTest
@testable import Forma

@MainActor
final class PrivacyTests: XCTestCase {
    func testTheWindowIsCoveredWhileTheAppIsNotInFront() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let before = scene.windows.count
        let shield = PrivacyShield()
        shield.watch()
        NotificationCenter.default.post(name: UIScene.willDeactivateNotification, object: scene)
        await eventually("the cover goes up") { shield.isUp }
        XCTAssertEqual(scene.windows.count, before + 1)
        NotificationCenter.default.post(name: UIScene.didActivateNotification, object: scene)
        await eventually("the cover comes down") { !shield.isUp }
    }

    func testPrivateCopiesAreProtectedAndLeftOutOfBackups() throws {
        let vault = Fixture.vault()
        vault.write(["a"], as: "saved")
        XCTAssertEqual(vault.read([String].self, from: "saved"), ["a"])
        XCTAssertEqual(try vault.folder.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true)
        vault.wipe()
        XCTAssertNil(vault.read([String].self, from: "saved"))
    }
}
