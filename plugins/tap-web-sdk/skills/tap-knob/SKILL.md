---
name: tap-knob
description: Build a virtual knob with TapSDKWeb2 - hold a pinch and twist the wrist to turn a value up or down (volume, brightness, zoom, scroll, color). Use for knob, dial, twist, rotate-to-adjust, slider, volume control, or continuous value control.
---

# Knob (pinch-hold + twist)

**`TapSDKWeb2` only** (framed firmware: TapXR developer firmware and TapBand). It needs air-gesture holds and IMU roll. This is an **app recipe** on those events. By default, `registerAirGestureEvents` delivers the original codes. Ask the human whether they want gesture filtering. Enable `{ filtered: true }` only if they say yes.

## How it works

1. The user holds a pinch: `AB_HOLD`..`AE_HOLD` (codes 110-113). That **grabs** a knob. Each pinch is a separate knob, so one hand controls 4 values.
2. While the pinch is held, the wrist **roll** from IMU motion turns the knob. The roll at grab time is the reference. Every `stepDeg` of roll away from it is one step (+ or -).
3. Clockwise rotation is a negative change in the roll angle. Counterclockwise rotation is a positive change in the roll angle. This applies to both left and right hands. By default, clockwise increases the value and counterclockwise decreases it, as with volume or brightness. To reverse this, set the knob so that clockwise decreases the value and counterclockwise increases it.
4. The user relaxes the hand. After `releaseAfter` consecutive `NONE` (100) packets, the knob is **released**. Waiting for several packets stops one noisy packet from dropping the grab. If the human enables filtering, a hold ends only after 100 ms of idle, so `releaseAfter = 1` is enough.

```mermaid
stateDiagram-v2
  idle --> grabbed: pinch hold 110-113
  grabbed --> grabbed: roll delta >= stepDeg gives +/- steps
  grabbed --> idle: 4 x NONE (100)
```

## Use the template

Copy [scripts/knob.ts](scripts/knob.ts). `KnobTracker` is pure logic, with no Bluetooth. It is easy to test and reuse.

- `onGesture(code)` returns `"start"`, `"release"`, or `null`.
- `onRoll(roll)` returns signed int steps (0 when idle). Clockwise increases the value by default.
- `active` is the knob index 0-3 (AB, AC, AD, AE) or `null`.

Required device setup after `connect()` and after you register callbacks. `connect()` already started notifications. There is no `start()`.

```typescript
await sdk.setFeature(DeviceFeatures.MODEL_DETECTION, true);
await sdk.setVisionSensorModel(ModelTypes.AIR_GESTURE);
await sdk.setVisionSensorOpMode(VisionSensorOpModes.STREAM);
await sdk.setFeature(DeviceFeatures.IMU_MOTION_DATA, true);
```

If `connect()` returns `TapSDKWeb` (classic firmware), tell the user this recipe needs framed firmware (`TapSDKWeb2`): TapXR developer firmware, or TapBand when it ships. Do not say the device is unsupported.

Read the Haptics section in `tap-build-an-app`, and get the human's approval for the haptics plan before wiring it in. Propose one 100 ms vibration on knob grab. No ticks on turns or steps.

Wiring:

```typescript
const knob = new KnobTracker();
const value = [50, 50, 50, 50];

function onAirGesture(_identifier: string, data: number[]): void {
    const event = knob.onGesture(data[0]);
    if (event === 'start') {
        void sdk.sendVibrationSequence([100]); // only after the human approves the haptics plan
    }
}

function onMotion(_identifier: string, motion: ImuMotionData): void {
    const roll = motion[3][0];
    const steps = knob.onRoll(roll);
    if (steps && knob.active !== null) {
        const i = knob.active;
        value[i] = Math.max(0, Math.min(100, value[i] + steps));
    }
}
```

Pass the default raw codes from `registerAirGestureEvents`. If the human enables filtering, register with `{ filtered: true }` and set `releaseAfter` to 1.

## Tuning

| Setting | Default | Effect |
|---------|---------|--------|
| `stepDeg` | 2 | Degrees of roll per step. Larger = slower, more precise. 1-2 for fine values, 5-10 for menu items. |
| `releaseAfter` | 4 | `NONE` packets before release. Raise it if the knob drops while still pinching. Use 1 with `{ filtered: true }`. |
| `clockwiseIncreases` | `true` | Clockwise increases the value. Set `false` to reverse the direction. |

- Clamp values (`Math.max(0, Math.min(100, v))`).
- Roll wraps at +/-180. `wrapDegrees` handles crossing it.

## Ideas

- Four properties of one object on the page: AB = size, AC = brightness, AD = opacity, AE = roundness.
- Scroll a list: one step = one item, with `stepDeg = 8`.
- The page cannot change the OS volume. Change a value on the page, or play louder Web Audio.

See also `tap-dpad` (pinch-hold that chooses between rotate and drag), `tap-vision-models` (gesture codes), and `tap-standby` (standby and wake).
