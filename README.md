# force-band

Bring the Star Wars Force Band (Sphero) back to life and use it to control a Sphero BB-9E, from an Android phone with Chrome, or an iPhone with the free Bluefy browser (Safari has no Web Bluetooth).

- **Band Explorer** (`index.html`): connects to the band over Web Bluetooth, unlocks it, and shows live tilt, swing and rotation.
- Live page: https://mryang03-sys.github.io/force-band/
- **Install as an app:** open the page in Chrome on Android and tap **Install as app** (or Chrome menu ⋮ → **Add to Home screen** → Install). It gets its own icon, opens full screen, works without internet, and keeps the screen on while a device is connected so Bluetooth doesn't drop.

How the band talks: it uses Sphero's API v2 packets on characteristic `00010002-574f-4f20-5370-6865726f2121`, after writing `usetheforce...band` to `00020005-574f-4f20-5370-6865726f2121`. Motion data streams as 9 big-endian floats: pitch, roll, yaw, accel x/y/z, gyro x/y/z.

## Tests

`node test/run.js` runs the page's script against a simulated Force Band, BB-9E and BB-8 (fake Web Bluetooth, no hardware needed).
