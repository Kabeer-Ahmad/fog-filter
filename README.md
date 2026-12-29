<p align="center">
  <img src="design/logo-mark.png" width="140" alt="Fog Filter logo: a road coming out of fog">
</p>

<h1 align="center">Fog Filter</h1>

<p align="center">
  A clearer live view of a foggy road, on a phone mounted to your dashboard.<br>
  React Native app for iOS and Android. Everything runs on the phone.
</p>

![The same simulated road with the filter off and on](store/app-store/iphone-6.9/2-compare.png)

> [!WARNING]
> **This is an aid, not a safety system.** It can only strengthen what the camera picks up.
> If fog hides a car completely, the app cannot reveal it. Lines and obstacles can be missed
> or misplaced, and no marking does not mean clear. Watch the road, not the phone.

## What it does

- **Reduces fog** in the live camera picture, with High, Medium and Off settings.
- **Marks lane lines** when it can see them.
- **Marks obstacles**: vehicles, bikes, people and animals, with a warning for close ones.
- **Shows how thick the fog is**: light, moderate or dense.
- **Keeps video private.** Pictures are processed on the phone and discarded. There is no
  account and no tracking.
- **Has a demo** with a simulated road, so you can try it without fog or a car.

![Lane lines marked on the simulated road](store/app-store/iphone-6.9/3-lanes.png)

The road in these pictures is the app's built-in demo, not real footage.

## Project status

Early version, not yet in the app stores.

- The live camera has only run on an Android emulator, not yet on a real phone.
- All fog and lane tuning is on simulated roads. It needs real fog footage.
- Obstacle detection has not been measured in real fog. Expect misses.
- Lane lines are drawn straight, so on a bend they are only right close to the car.
- Straight edges that are not lane paint can be marked as lines.

## Try it on Android

Download the APK from the [v1.0.0 test release](https://github.com/Kabeer-Ahmad/fog-filter/releases/tag/v1.0.0)
and open it on a 64-bit phone with Android 8 or newer. Android will ask you to allow installs
from your browser or file app. It is an early test build, so try the demo first.

## Run it from source

You need [Node.js](https://nodejs.org) and either Xcode (iOS) or Android Studio (Android).
Expo Go will not work, because it does not include the camera and GPU libraries.

```bash
git clone https://github.com/Kabeer-Ahmad/fog-filter.git
cd fog-filter
npm install
```

Then, with a phone plugged in:

```bash
npx expo run:ios --device
```

```bash
npx expo run:android --device
```

It needs iOS 16.4 or Android 8, or newer. The iOS Simulator has no camera, so use **Try the
demo** there. The demo uses the same fog and lane processing as the camera, but does not mark
obstacles, because that model is made for real pictures.

## How it works

Every frame goes through [`src/vision/pipeline.ts`](src/vision/pipeline.ts), on the camera
thread:

1. Shrink the frame to 320 px wide for analysis (GPU).
2. Estimate fog thickness across the picture with the dark channel method (GPU).
3. Read back one small image and work out the fog colour, the fog level and the lane lines
   (CPU, [`src/vision/analysis.ts`](src/vision/analysis.ts)).
4. Remove the fog at full resolution and draw the lines on that same frame (GPU).

Obstacles are found separately, so they never hold up the picture. A copy of the cleaned
picture, taken in turn from the whole frame and an enlarged view of the road ahead, goes to
EfficientDet-Lite0 on the phone ([`src/useObstacles.ts`](src/useObstacles.ts),
[`src/vision/obstacles.ts`](src/vision/obstacles.ts)).

### Built-in caution

- A lane line shows only after 4 agreeing detections and goes after 5 misses.
- An obstacle shows only after two sightings. The app never says the road is clear.
- "Close ahead" means large and central in the picture. It is not a measured distance.
- If obstacle detection stops working, the screen says so.
- In the dark the filter fades out and says so, because it would only amplify noise.
- If processing fails, the plain camera picture is shown with a message.
- If the picture stops for a second, a red screen covers it.

### Where things are

| Folder | Contents |
| --- | --- |
| `src/vision` | Fog removal, lane and obstacle logic, demo road |
| `src/screens`, `src/components` | The app's screens and controls |
| `plugins` | Native Android setting applied when the project is generated |
| `tests` | Tests for the vision code |
| `design` | Scripts and sources for the logo and store images |
| `store` | App store listing, images and [release checklist](store/RELEASE.md) |

The `ios` and `android` folders are generated from `app.json`, so they are not in git.

## Tests

```bash
npm test
npm run typecheck
npm run lint
```

The tests run the real shaders on simulated roads where the right answer is known.

## Contributing

Issues and pull requests are welcome. The most useful help right now:

- Dashcam footage of real fog that you are free to share
- Reports from real phones: model, frame rate, heat, and what was marked wrongly
- Lane lines that follow curves

Please run the three checks above before opening a pull request. Do not film or test the app
while you are driving. Have a passenger do it.

## License

[MIT](LICENSE). The obstacle model is Google's EfficientDet-Lite0 from MediaPipe, under the
Apache License 2.0. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
