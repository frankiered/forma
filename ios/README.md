# The iPhone app

A native app in SwiftUI for iPhone, iOS 17 or later. It has no packages from other people. It talks to the service through
version 1 of the contract in `src/contract/v1.ts` and keeps no logic of its own about fit.

## Where things stand

- It is built and tested on GitHub's Mac runners, in the simulator, against a stand-in service inside the app.
- **Nobody has run it on a real iPhone yet.** The owner has no Mac today, and Apple only lets an app be put on a phone from a
  Mac with Xcode, or through a paid developer account. Until one of those is there, the app cannot be installed.
- The share sheet, the Keychain, the camera roll and the jump to the shop's page in Safari behave a little differently on a real
  phone. Try those first when there is one.

## Put it on your iPhone, once you have a Mac

1. Install Xcode 16 or later and open `ios/Forma.xcodeproj`.
2. In Xcode, Settings, Accounts, sign in with your Apple ID. The free "Personal Team" is enough.
3. Make a file `ios/Config/Local.xcconfig`. Git ignores it. Put your own values in it:

   ```
   FORMA_TEAM = ABCDE12345
   FORMA_BUNDLE_ID = com.example.yourname.forma
   ```

   The team is the ten characters in Xcode under Signing. The bundle id has to be one nobody else has used.
4. Connect the iPhone, switch on Developer Mode on it (Settings, Privacy & Security), choose it in Xcode, and press Run.
5. On the iPhone, trust yourself under Settings, General, VPN & Device Management.

What a free team means:

- **The app stops opening after seven days.** Run it from Xcode again. Your data is on the service, so nothing is lost.
- **At most three apps** signed this way can be on one iPhone at a time. The share extension belongs to the app, but it needs an
  app id of its own, and a free team may make only ten of those in seven days.
- There are no App Groups to rely on, no push messages and no TestFlight.

## Settings

| File | What it holds |
| --- | --- |
| `Config/Brand.xcconfig` | The name, the line under it, the link scheme and the bundle id. The name is written nowhere else. |
| `Config/Site.xcconfig` | The address of the service. Two slashes start a comment there, so it is written `https:/$()/...`. |
| `Config/Base.xcconfig` | Everything together, and the switch for App Groups, which is off. |
| `Config/Local.xcconfig` | Yours alone, never committed. |

## How a shop page gets in

1. **Paste a link** on the Search screen.
2. **Share from Safari** or from a shop's app. From Safari, `Config/ReadPage.js` also takes the page's text, at most 3.5 million
   characters, so shops that refuse servers can still be read.
3. **The browser inside the app**, for a shop that refuses servers. "Read this page" uses the same script.

Nothing is sent until you confirm it in the app. A shared link is kept through signing in and through a restart.

The share extension cannot reach the app directly on a free team, so the link travels in a `forma://import` address. The page's
text is too large for an address, so it waits on the clipboard, on this phone only and for ten minutes, until you tap Paste.
iOS has no official way for a share sheet to open its own app. The extension asks in a way that works today and may stop working;
then it says "Now open Forma" and the clipboard does the rest.

With a paid account you can use an App Group instead, and the clipboard is left alone. Put both lines in `Local.xcconfig`:

```
FORMA_APP_GROUP = group.app.forma.personal
FORMA_ENTITLEMENTS = Config/AppGroup.entitlements
```

## What is kept on the phone

- The sign-in, in the Keychain, readable after the first unlock and only on this device.
- Saved pieces, the wardrobe, opened products, preferences, and changes that wait for a connection. These files cannot be read
  while the phone is locked and are left out of backups.
- All of it is removed when you sign out. Shop pictures are only ever in memory. Nothing private is written to the log, and the
  window is covered in the app switcher.

## Tests

```
xcodebuild test -project ios/Forma.xcodeproj -scheme Forma -destination 'platform=iOS Simulator,name=iPhone 16' CODE_SIGNING_ALLOWED=NO
```

- `FormaTests` covers reading the contract, the API client, the Keychain, finding links, shared pages and the offline queue.
- `FormaUITests` drives the app in the simulator and keeps a picture of every main screen.
- `Fixtures` holds invented records. They were checked against the contract's schemas and are left out of a release build.
- `Forma/Stub` is the stand-in service. It is only in debug builds. To look around with it, switch on the argument
  `-FormaStub signedIn` in the scheme. Any address gets the code `123456`.

`.github/workflows/ios.yml` runs all of this on a push to the branch `ios-build`, or by hand. Private repositories pay ten
minutes for each Mac minute, so push there only when there is something to test. A test that takes longer than two minutes is
stopped, and the pictures and logs of a run stay for three days.
