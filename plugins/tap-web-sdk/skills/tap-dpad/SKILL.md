---
name: tap-dpad
description: Build a D-Pad style controller with TapSDKWeb2 - swipes for directions, short pinches to select, pinch-hold that locks into rotate (twist) or drag (move) mode, fist-hold to hide. Use for D-Pad, menu navigation, select and move, drag and drop, rotate objects, or game controls with gestures.
---

# D-Pad (swipe, pinch, hold to rotate or drag)

**`TapSDKWeb2` only** (framed firmware: TapXR developer firmware and TapBand). It needs air gestures and IMU motion. This is an **app recipe** that builds click / drag / drop in the page from those codes. By default, `registerAirGestureEvents` delivers the original codes. Ask the human whether they want gesture filtering. Enable `{ filtered: true }` only if they say yes.

This is the same interaction as the D-Pad page in the TAP_EV sandbox (https://tapwithus.github.io/TAP_EV/).

## Interaction

| User does | Codes | Event |
|-----------|-------|-------|
| Swipe left / right / up / down | 101-104 | `["direction", "left"]` ... |
| Short pinch thumb + index / middle / ring / pinky | 105-108 (AB-AE) | `["pinch", 0..3]` (only when nothing is held) |
| Hold a pinch | 110-113 | `["hold", i]`, mode `pending` |
| ...and twist 25° or more within 1 s | IMU roll | `["mode", "rotate"]`, then `["rotate", degrees]` |
| ...and do not twist | - | after 1 s `["mode", "drag"]`, then `["drag", dx, dy]` |
| Relax the hand | 4 x 100 (NONE) | `["release", i]`: snap back or drop the item |
| Hold a fist | 114 | `["hide"]`; then 2 x NONE gives `["show"]` |

Repeats of the same raw code within 40 ms are ignored (gesture packets stream continuously). If the human enables filtering, the callback already reduces repeats.

```mermaid
stateDiagram-v2
  idle --> pending: pinch hold
  pending --> rotate: roll travel >= 25 deg
  pending --> drag: 1 s without enough roll
  rotate --> idle: 4 x NONE
  drag --> idle: 4 x NONE
  idle --> hidden: fist hold
  hidden --> idle: 2 x NONE
```

## Use the template

Copy [scripts/dpad.ts](scripts/dpad.ts). `DpadStateMachine` is pure logic, with no Bluetooth. All methods take `now` in seconds (`performance.now() / 1000`) and return a list of event arrays.

- `onGesture(code, now)`: feed air-gesture codes.
- `onMotion(dx, dy, roll, now)`: feed IMU motion.
- `tick(now)`: optional. It locks drag mode on time if motion packets stop.
- `held`, `mode`, `hidden`: current state for drawing the UI.

Required device setup after `connect()` and after you register callbacks. `connect()` already started notifications. There is no `start()`.

```typescript
await sdk.setFeature(DeviceFeatures.MODEL_DETECTION, true);
await sdk.setVisionSensorModel(ModelTypes.AIR_GESTURE);
await sdk.setVisionSensorOpMode(VisionSensorOpModes.STREAM);
await sdk.setFeature(DeviceFeatures.IMU_MOTION_DATA, true);
```

If `connect()` returns `TapSDKWeb` (classic firmware), tell the user this recipe needs framed firmware (`TapSDKWeb2`): TapXR developer firmware, or TapBand when it ships. Do not say the device is unsupported.

Read the Haptics section in `tap-build-an-app`, and get the human's approval for the haptics plan before wiring it in. Propose one 100 ms vibration when a pinch or hold is registered. Do not vibrate a second time on mode lock, and do not vibrate during dragging or rotating. Also propose swipes if the user needs feedback for navigation.

```typescript
const dpad = new DpadStateMachine();

function onAirGesture(_identifier: string, data: number[]): void {
    const events = dpad.onGesture(data[0], performance.now() / 1000);
    for (const event of events) {
        if (event[0] === 'hold' || event[0] === 'pinch') {
            void sdk.sendVibrationSequence([100]); // only after the human approves the haptics plan
        }
    }
}

function onMotion(_identifier: string, motion: ImuMotionData): void {
    const [dx, dy, , [roll]] = motion;
    const events = dpad.onMotion(dx, dy, roll, performance.now() / 1000);
    draw(events);
}
```

## Tuning

| Argument | Default | Effect |
|----------|---------|--------|
| `rotateLockDeg` | 25 | Roll travel needed to choose rotate. Raise it if drag is chosen too rarely. |
| `lockWindowS` | 1 | Time to decide between rotate and drag. |
| `releaseAfter` | 4 | `NONE` packets before release. Use 1 with `{ filtered: true }`. |
| `showAfter` | 2 | `NONE` packets after a fist before showing again. |
| `debounceS` | 0.04 | Ignore repeats of the same code in this window. |

- `drag` deltas are raw device units. Multiply by a gain (TAP_EV uses about 0.45 px per unit) and clamp to the screen.
- `rotate` gives degrees relative to the start of the hold. TAP_EV multiplies by 1.8 for a stronger visual turn.
- If a drag should not stay after release, snap the item back on `["release", i]` (TAP_EV does this).

## Ideas

- Browser game in the same page: 4 shapes, each selected by its pinch. Hold to rotate or move it.
- Menu: swipes move focus in a grid, pinch AB = OK, pinch AC = back, fist = close.
- Photo viewer: swipes = next / previous, hold + twist = rotate, hold + drag = pan.

See also `tap-knob` (hold + twist for values), `tap-vision-models` (gesture codes), and `tap-standby` (standby and wake).
