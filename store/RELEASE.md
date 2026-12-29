# Release checklist

iOS first. Everything here is done from the project folder unless it says otherwise.

## Must be done before submitting

- [ ] Run a Release build on a real iPhone and use the live camera for at least 20 minutes
      in a mount: picture the right way up both ways round, markers line up, no overheating.
      The camera has not been run on an iPhone yet.
      `npx expo run:ios --device --configuration Release`
- [ ] Try it on a real foggy road with a passenger holding the phone. All fog and lane
      tuning so far is on simulated roads.
- [ ] Choose the publisher name and a support email, then make the web pages:
      `node store/build-web.mjs "Publisher name" support@your-domain`
- [ ] Host `store/web/privacy.html` and `store/web/support.html` at public https addresses.
- [ ] Join the Apple Developer Program with the account that will own the app.
- [ ] Confirm the bundle ID `com.fogfilter.app` in `app.json`. It cannot change after the
      first upload. A reverse domain that you own is safest.

## App Store Connect

1. Create the app: iOS, name "Fog Filter", English (U.S.), the bundle ID above. If the name
   is taken, use another and change `title` in `store.config.json` and `name` in `app.json`.
2. Listing text: `store.config.json`. Paste it in, or add the privacy and support addresses
   to it and run `npx eas-cli@latest metadata:push`.
3. Screenshots: `store/app-store/iphone-6.9` (2868 x 1320), in number order. If App Store
   Connect asks for another size, it can be made from `design/build-store-images.py`.
4. App Privacy: "Data Not Collected".
5. Age rating: answer no or none to every content question.
6. Encryption: already declared in the app as exempt.
7. Review notes: `store/app-review-notes.md`, plus a contact name, phone and email.
8. Price, countries, and trader status for the EU.

## Build and upload

With Xcode:

1. Open `ios/FogFilter.xcworkspace` (not the `.xcodeproj`).
2. FogFilter target > Signing & Capabilities: choose your team.
3. Destination "Any iOS Device", then Product > Archive > Distribute App.

Change settings in `app.json`, not in Xcode, then run
`npx expo prebuild --platform ios --clean`. That rebuilds the `ios` folder, so choose the
team again afterwards.

Or with Expo's build service, which handles signing:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Test the build from TestFlight before you send it for review. For every later upload, raise
`ios.buildNumber` in `app.json`.

## Android, later

- `builds/FogFilter-1.0.0-android.apk` is for sharing and testing only. It is signed with a
  test key, so Google Play will not accept it. It needs Android 8 or newer on a 64-bit phone.
- Images: `store/google-play` (icon, feature graphic, screenshots taken from the iPhone
  version of the same screens).
- Build: `npx eas-cli@latest build --platform android --profile production`
- Google Play needs its own data safety form (no data collected) and content rating.
- Raise `android.versionCode` for every later upload.

## Remaking the images

- Logo and icons: `npm run icons`
- Store images: `python3 design/build-store-images.py` (needs Google Chrome and Pillow)
