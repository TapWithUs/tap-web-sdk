---
name: tap-vision-models
description: Switch the TapSDKWeb2 vision model between TAPPING and AIR_GESTURE, set the op mode, and decode UnifiedAirGestures (swipes, pinches, holds, fist). Use for air gestures, pinch, swipe, fist, model switching, or AirGestures on TapSDKWeb.
---

# Vision models and air gestures

TapXR developer firmware and TapBand use the same BLE API and the full set: taps, thumb swipes up/down/left/right, thumb-to-finger pinches with hold, fist with hold. TapBand is coming soon ([waitlist](https://www.tapwithus.com/tapband-waitlist/)). Do not invent a firmware version number.

**`TapSDKWeb2`** (framed firmware) for model switching. `TapSDKWeb` air gestures are at the end of this page.

The framed-firmware device runs one vision model at a time:

| `ModelTypes` | Output | Callback |
|--------------|--------|----------|
| `TAPPING` | finger taps | `registerTapEvents`: `cb(id, [tapcode])` |
| `AIR_GESTURE` | swipes, pinches, holds, fist | `registerAirGestureEvents`: `cb(id, [code])` |

| `VisionSensorOpModes` | Meaning | Use with |
|-----------------------|---------|----------|
| `TRIGGER` | Run the model when a tap-like trigger occurs | `TAPPING` |
| `STREAM` | Run the model all the time | `AIR_GESTURE` |
| `STREAM_ON_TRIGGER` | Start streaming after a trigger | experiments |

## Enable and switch

```typescript
import {
    DeviceFeatures,
    ModelTypes,
    TapSDKWeb2,
    UnifiedAirGestures,
    VisionSensorOpModes,
} from '@tapwithus/tapsdk';

async function useAirGestures(sdk: TapSDKWeb2): Promise<void> {
    await sdk.setFeature(DeviceFeatures.MODEL_DETECTION, true);
    await sdk.setVisionSensorModel(ModelTypes.AIR_GESTURE);
    await sdk.setVisionSensorOpMode(VisionSensorOpModes.STREAM);
}

async function useTapping(sdk: TapSDKWeb2): Promise<void> {
    await sdk.setFeature(DeviceFeatures.MODEL_DETECTION, true);
    await sdk.setVisionSensorModel(ModelTypes.TAPPING);
    await sdk.setVisionSensorOpMode(VisionSensorOpModes.TRIGGER);
}
```

Call these after `connect()` returns and after you register callbacks. `connect()` already started notifications. There is no `start()`. You can switch at runtime, as often as needed. Read the current state with `await sdk.getVisionSensorModel()` and `await sdk.getVisionSensorOpMode()`. Each call times out after 2 s if the device does not answer. The SDK resets the air-gesture filter when you switch models.

To start from a clean state, turn each feature off. Do not loop `Object.values(DeviceFeatures)` — a numeric enum also lists names.

```typescript
await sdk.setFeature(DeviceFeatures.RAW_IMU_DATA, false);
await sdk.setFeature(DeviceFeatures.MODEL_DETECTION, false);
await sdk.setFeature(DeviceFeatures.IMU_MOTION_DATA, false);
await sdk.setFeature(DeviceFeatures.TRIGGER_DETECTIONS, false);
await sdk.setFeature(DeviceFeatures.STANDBY_GESTURE_DETECTION, false);
```

## UnifiedAirGestures codes

Letters: A = thumb, B = index, C = middle, D = ring, E = pinky. "AB" = thumb touches index (pinch).

Verified: `tapIncMsg` parses `MODEL_DETECTION` + `AIR_GESTURE` into `{ type: 'air_gesture', data: [code] }`. `TapSDKWeb2` calls `registerAirGestureEvents` with that array. By default the codes are the original device codes.

| Code | Name | Meaning |
|------|------|---------|
| 100 | `COMBINED_GESTURE_NONE` | No gesture / hand relaxed. Use it as "release" after a hold. |
| 101 | `COMBINED_GESTURE_LEFT` | Thumb swipe left |
| 102 | `COMBINED_GESTURE_RIGHT` | Thumb swipe right |
| 103 | `COMBINED_GESTURE_UP` | Thumb swipe up |
| 104 | `COMBINED_GESTURE_DOWN` | Thumb swipe down |
| 105-108 | `COMBINED_GESTURE_AB` / `AC` / `AD` / `AE` | Short pinch: thumb + index / middle / ring / pinky |
| 109 | `COMBINED_GESTURE_FIST` | Fist |
| 110-113 | `COMBINED_GESTURE_AB_HOLD` ... `AE_HOLD` | Pinch held |
| 114 | `COMBINED_GESTURE_FIST_HOLD` | Fist held |

```typescript
sdk.registerAirGestureEvents((_identifier, data) => {
    if (data[0] === UnifiedAirGestures.COMBINED_GESTURE_LEFT) {
        goBack();
    }
});

// Opt in to filtering, only after the human says yes:
// sdk.registerAirGestureEvents((_identifier, data) => handleFiltered(data[0]), { filtered: true });
```

Ask the human whether they want gesture filtering enabled. Explain briefly: filtering gives fewer duplicate swipes, steadier holds, and a release about 100 ms later. Enable it only if they say yes. Pass `{ filtered: true }` to `registerAirGestureEvents`. The default callback delivers the original codes. `{ raw: true }` also delivers the original codes.

When filtering is on, the SDK:

- suppresses a new non-swipe, non-idle code until an idle code (100) arrives
- latches the first hold code (110-114) and ignores other non-idle codes while the hold stays latched
- releases a latched hold only after idle frames have lasted at least 100 ms (`HOLD_RELEASE_MS`), measured by time. A non-idle frame in that window cancels the release. The filter keeps emitting the held code while it waits
- emits at most one swipe of any direction in 300 ms (`SWIPE_LOCKOUT_MS`), measured from the previously emitted swipe. This replaces idle-gating for swipes
- forces idle for 200 ms after a non-hold gesture or a confirmed hold release

The filter still delivers idle codes, so hold recipes can wait for `NONE`. See `examples/gesture-postprocessing.html` in this repository.

The device sends gesture packets continuously in `STREAM` mode, so the same raw code repeats. To act once per gesture, act when the code **changes**, or ignore repeats within about 40 ms. Holds repeat until the hand relaxes and `NONE` (100) arrives. Wait for a few `NONE` packets in a row before you treat a hold as released (see `tap-dpad`).

`tap-knob` and `tap-dpad` are **app recipes** that build click / drag / drop in the page from these codes.

Read the Haptics section in `tap-build-an-app`, and get the human's approval for the haptics plan before wiring it in. Propose one 100 ms vibration when a swipe, fist, or mode switch is registered, unless another skill already gives that event a haptic. Propose haptics for entering or leaving standby only if the app needs them.

## Example: switch models with a gesture

Fist-hold switches to tapping; all-five-finger tap (31) switches back:

```typescript
function onAirGesture(_identifier: string, data: number[]): void {
    if (data[0] === UnifiedAirGestures.COMBINED_GESTURE_FIST_HOLD) {
        void useTapping(sdk);
    }
}

function onTap(_identifier: string, data: number[]): void {
    if (data[0] === 31) {
        void useAirGestures(sdk);
    }
}
```

## Standby

See `tap-standby`. Keep the feature name `STANDBY_GESTURE_DETECTION`. By default the device enters and leaves standby on a double pinch. The app listens with `registerStandbyStateEvents`.

## TapSDKWeb air gestures (classic firmware)

`TapSDKWeb` has no model switching. In `InputModeController()`, `registerAirGestureEvents` gives `cb(id, gesture: number)` that matches `AirGestures` (for example `UP_ONE_FINGER`, `LEFT_TWO_FINGERS`, `PINCH`, `THUMB_FINGER`, `STATE_FIST`). `registerAirGestureStateEvents` gives `cb(id, MouseModes)` when the air-mouse state changes. The framed-firmware filter does not apply to these codes.

## Docs

- Enumerations: `src/enumerations.ts` in this repository
- Demo: https://tapwithus.github.io/tap-web-sdk/
- Filter example: `examples/gesture-postprocessing.html`
