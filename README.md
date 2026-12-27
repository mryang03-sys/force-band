# force-band

Bring the Star Wars Force Band (Sphero) back to life and use it to control a Sphero BB-9E, from an Android phone with Chrome, or an iPhone with the free Bluefy browser (Safari has no Web Bluetooth).

- **Band Explorer** (`index.html`): connects to the band over Web Bluetooth, unlocks it, and shows live tilt, swing and rotation.
- Live page: https://mryang03-sys.github.io/force-band/
- **Install as an app:** open the page in Chrome on Android and tap **Install as app** (or Chrome menu ⋮ → **Add to Home screen** → Install). It gets its own icon, opens full screen, works without internet, and keeps the screen on while a device is connected so Bluetooth doesn't drop.

## Motions

| Motion | Droid |
|---|---|
| Hold still near neutral | Stops |
| Tilt your forearm | Rolls forward or backward; more tilt is faster |
| Twist your wrist | Turns, and keeps turning until you level out |
| Swing hard | Plays an animation (optional) |

Tap **Guided setup** once to teach the app which way you want forward and right to be; it remembers on that phone. **Start Force control** makes your current arm position neutral. "Forward" is the way the droid is heading, not away from you.

How the band talks: it uses Sphero's API v2 packets on characteristic `00010002-574f-4f20-5370-6865726f2121`, after writing `usetheforce...band` to `00020005-574f-4f20-5370-6865726f2121`. Motion data streams as 9 big-endian floats: pitch, roll, yaw, accel x/y/z, gyro x/y/z.

## Android app (APK)

Download on your phone: https://github.com/mryang03-sys/force-band/releases/latest/download/force-band.apk, then open it to install (Android asks once to allow installs from Chrome).

Same page inside a native app shell ([Capacitor](https://capacitorjs.com) + [bluetooth-le](https://github.com/capacitor-community/bluetooth-le)). `native/ble-shim.mjs` gives the page the same Bluetooth calls it uses in Chrome, with its own device list that remembers your band and droid and connects to them automatically next time. The screen stays on while the app is open. GitHub Actions (`.github/workflows/android.yml`) builds and publishes a new APK on every change.

## Tests

`node test/run.js` runs the page's script against a simulated Force Band, BB-9E and BB-8 (fake Web Bluetooth, no hardware needed).
`node test/run-native.mjs` runs the same tests through the Android app's Bluetooth layer.
