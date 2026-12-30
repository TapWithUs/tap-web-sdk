---
name: tap-build-an-app
description: Build a complete browser app or interactive experience controlled by a Tap - games, pages, presentations, or creative tools. Use when the user asks to build, make, or create something with their Tap, especially if they are not a developer.
---

# Build an app with a Tap

The user may not be a developer. Keep the project small, explain how to run it in plain words, and test with the real device.

## Workflow

1. **Ask** (only what is missing): device (Tap Strap / Tap Strap 2 / TapXR) and what the app should do. TapBand uses the same BLE API and is coming soon ([waitlist](https://www.tapwithus.com/tapband-waitlist/)). Never call it unsupported or buyable.
2. **Connect first.** Use the `tap-getting-started` quickstart and confirm taps arrive before you build anything else.
3. **Pick the input** (load the matching skill):
   - finger taps and combos: `tap-tapping`
   - swipes, pinches, fist: `tap-vision-models`
   - pointer, tilt, rotation: `tap-imu-motion`
   - twist-to-adjust value: `tap-knob` (`TapSDKWeb2` app recipe)
   - directions + select + drag/rotate: `tap-dpad` (`TapSDKWeb2` app recipe)
   - data recording: `tap-raw-sensors`
   - standby and wake: `tap-standby` (`TapSDKWeb2`)
4. **Put the output on the same page.**
5. **Build one interaction, test it with the user, then add the next.**
6. **Give feedback**: propose a haptics plan (see **Haptics** below), get the human's approval, then wire `sendVibrationSequence`. Also show on-screen state, so the user knows the gesture was seen.
7. **Deliver**: one folder, a `package.json` that depends on `@tapwithus/tapsdk`, one HTML page, and one run command (`npx serve` or `npx vite`, on localhost).

## Core pattern

Call `connect()` from a button click. It starts notifications. There is no `start()`. Register callbacks next, then enable input. Keep callback work short. Update state, then draw.

```typescript
import {
    connect,
    isTapSDKWeb2,
    DeviceFeatures,
    InputModeController,
    ModelTypes,
    VisionSensorOpModes,
} from '@tapwithus/tapsdk';

document.querySelector('#connect')!.addEventListener('click', async () => {
    const sdk = await connect();
    if (isTapSDKWeb2(sdk)) {
        sdk.registerTapEvents((_id, tapcode) => handle('tap', tapcode[0]));
        sdk.registerAirGestureEvents((_id, gesture) => handle('air', gesture[0])); // original codes; `{ filtered: true }` only if the human asks for filtering
        await sdk.setFeature(DeviceFeatures.MODEL_DETECTION, true);
        await sdk.setVisionSensorModel(ModelTypes.TAPPING);
        await sdk.setVisionSensorOpMode(VisionSensorOpModes.TRIGGER);
    } else {
        sdk.registerTapEvents((_id, tapcode) => handle('tap', tapcode));
        sdk.registerAirGestureEvents((_id, gesture) => handle('air', gesture));
        await sdk.setInputMode(new InputModeController());
    }
});
```

If a callback must not draw, push the event onto an array and read that array from `requestAnimationFrame`.

On `TapSDKWeb2`, `registerAirGestureEvents` delivers the original air-gesture codes by default. Ask the human whether they want gesture filtering enabled. Explain briefly: fewer duplicate swipes, steadier holds, and a release about 100 ms later. Enable it only if they say yes, with `{ filtered: true }`. See `tap-vision-models` and the SDK example `examples/gesture-postprocessing.html`.

For standby on `TapSDKWeb2`, load `tap-standby`. By default the device handles double pinch. Listen for `registerStandbyStateEvents`.

## Output on the page

| Output | How |
|--------|-----|
| Status and text | Update the DOM. Show "Click Connect", "Connected", or "Disconnected". |
| Game or visual | Canvas or HTML elements in this page. |
| Sound | Web Audio in this page. |
| Keyboard fallback | `keydown` on this page (arrow keys, space) calls the same functions as taps. |

The browser cannot press keys in other applications and cannot change the OS volume. Keep the interaction inside the page.

## Connect button and reconnect

Use this pattern when the app has its own buttons. It is the reconnect flow the SDK expects: the same page reuses the last Tap without the picker, and "Choose device" always shows the picker.

```typescript
import { connect, getPermittedDevices, isTapSDKWeb2, type ConnectedTapSDK } from '@tapwithus/tapsdk';

const connectBtn = document.querySelector<HTMLButtonElement>('#connect')!;
const chooseBtn = document.querySelector<HTMLButtonElement>('#choose')!;
const statusEl = document.querySelector<HTMLElement>('#status')!;
let sdk: ConnectedTapSDK | null = null;

function setBusy(busy: boolean): void {
    connectBtn.disabled = busy;
    chooseBtn.disabled = busy;
}

async function attach(pending: Promise<ConnectedTapSDK>): Promise<void> {
    setBusy(true); // one connection at a time; a second click would start a second connect()
    try {
        sdk = await pending;
        // Register callbacks, then enable input (see the required order above).
        statusEl.textContent = isTapSDKWeb2(sdk) ? 'Connected (framed firmware)' : 'Connected (classic firmware)';
    } catch (err) {
        statusEl.textContent = `Connection failed: ${(err as Error).message}`;
        setBusy(false);
    }
}

// Connect: reuses the Tap connected earlier in this page (about 3 s), else opens the picker.
connectBtn.addEventListener('click', () => void attach(connect()));

// Choose device: always opens the picker, for adding or switching Taps.
chooseBtn.addEventListener('click', () => void attach(connect({ reuseKnownDevice: false })));

// Optional: list devices the page was granted. Empty unless getDevices() is enabled (see flags).
const granted = await getPermittedDevices();
```

Notes:

- `connect()` does not tell you whether it reused the Tap or opened the picker. If the picker opens after Connect, that is expected: the last Tap did not answer.
- After a page reload, do not show a Reconnect button for granted Taps. Connecting fails with "no longer in range" while the Tap is still held by the OS. Tell the user to disconnect the Tap in system Bluetooth settings, then click Choose device.
- Call `setBusy(false)` again on disconnect, as well as on error.


## Rules

- Do not add dependencies to the SDK. Add them to the app's `package.json`.
- Import `@tapwithus/tapsdk`. Do not copy SDK source into the app.
- Add a keyboard fallback so the user can test the page without the Tap.
- Show connection status on screen.
- Use Chrome or Edge. Serve the page on localhost or HTTPS.
- Call `connect()` from a button click.
- Offer **Connect** (`connect()`, which reuses the last Tap of the session) and **Choose device…** (`connect({ reuseKnownDevice: false })`, always the picker). After a page reload a Tap still held by the OS cannot be reconnected from the page, so do not build a reload-time Reconnect button. Tell the user to disconnect the Tap in system Bluetooth settings, then use the picker.
- If you list `getPermittedDevices()`, feature-detect it. `getDevices()` needs a flag: Chrome `chrome://flags/#enable-experimental-web-platform-features`, Edge `edge://flags/#enable-experimental-web-platform-features`. Without it only this session's Taps are listed.
- If the device does not connect, use the troubleshooting table in `tap-getting-started`.
- Before you add or change any vibration, follow **Haptics** and wait for the human's approval.

## Haptics

Use haptics to tell the user that a gesture has been registered, without overwhelming them.

- **Agree on a plan first.** Before wiring in any haptic, follow the verification instruction in this section: propose which events buzz, with which pattern and duration, and wait for the human's approval.
- **One haptic per registered gesture.** Vibrate once when an actionable gesture is detected. Do not vibrate on repeated packets, every knob step, continuous dragging or cursor movement. If one gesture produces several events, choose one of them.
- **Send the vibration** with `sendVibrationSequence`. Pass alternating on and off durations in milliseconds, starting with on, in 10 ms steps. A sequence can contain up to 18 values. The minimums in this guidance are stricter than the values the SDK technically accepts.

| Device | Motors | Single haptic | Bursts |
|--------|--------|---------------|--------|
| TapXR, Tap Strap, Tap Strap 2 | TapXR: ERM, more prominent vibration | At least 100 ms | At least 50 ms per pulse |
| TapBand | LRA, subtler vibration | 100 ms | 40 ms per pulse |
| TapWB, TapClip | LRA, subtler vibration | 100 ms | 40 ms per pulse |

- **Never go below these minimums.** On TapXR, Tap Strap and Tap Strap 2, a single haptic is at least 100 ms; 50 ms pulses are only for bursts, for example 50 ms on, 100 ms off, 50 ms on. On TapBand, TapWB, and TapClip, use 100 ms for a single haptic and 40 ms per pulse in bursts. Limit bursts to 3 pulses, with at least a 100 ms pause between pulses.
- **Several or unknown devices.** If the app supports several device models, use the longest values: those for TapXR, Tap Strap and Tap Strap 2. If the device is unknown, ask the developer which device the app targets, and use the same longer values until then.
- **Reserve bursts** for less frequent events, such as an error or the end of a mode, so they remain distinct from ordinary confirmations.
- **Follow the approved plan.** Wire in exactly the haptics the human approved. Do not add separate settings to turn individual haptics on or off.

**Verify the haptics plan with the human.** Before adding or changing any vibration code, show the human a haptics plan. For each device the app supports, list every event that will vibrate, why it needs feedback, and the pattern: each vibration and pause in milliseconds, plus the total duration. Also list the main events that will stay silent. Check that every vibration meets the minimum for that device and that a single gesture does not trigger several vibrations. Combine the recommendations from all skills used in the app into one plan. Do not wire in haptics until the human explicitly approves the plan, even when copying a template that already contains vibrations. If the human requests changes, show the revised plan and wait again. Ask again if a later change adds a haptic event or changes a pattern. Wire in only the approved plan, without adding settings to enable or disable individual haptics.

From a callback, do not await: `void sdk.sendVibrationSequence([100])`.
