---
name: tap-standby
description: Handle TapSDKWeb2 standby - device double-pinch standby by default, or host-only control with a wake path. Use for standby, sleep, wake, double pinch, inactivity timeout, STANDBY_GESTURE_DETECTION, setStandbyState, or getStandbyState.
---

# Standby

**`TapSDKWeb2` only** (framed firmware: TapXR developer firmware and TapBand). `TapSDKWeb` has no standby-state API.

Standby gesture detection (`STANDBY_GESTURE_DETECTION`) controls autonomous standby transitions. It is on by default. When it is on, the device IMU detects a double pinch: a double pinch while the device is active puts it into standby, and a double pinch during standby wakes it. The device changes state on its own. There is no separate double-pinch event; the app receives the resulting state change through `registerStandbyStateEvents`.

- In standby, the camera is off and Bluetooth stays connected. Raw IMU data keeps streaming if that feature is enabled.
- Double pinches are ignored while haptics are playing and for 500 ms after any standby transition.
- The app can get or set the standby state at any time.
- On wake, the device restores the IMU settings, the detectors, the feature flags (which are kept during standby), and the camera with the last operating mode and model set by the app. The app does not need to re-apply anything. An operating mode or model set during standby is applied on wake.
- Default settings return only after a reboot or a wake from hibernation.

API:

- `await sdk.setFeature(DeviceFeatures.STANDBY_GESTURE_DETECTION, true)` or `false`
- `await sdk.getFeature(DeviceFeatures.STANDBY_GESTURE_DETECTION)`
- `await sdk.setStandbyState(true)` or `false`
- `await sdk.getStandbyState()`
- `sdk.registerStandbyStateEvents((identifier, isStandby) => { ... })`

Register the standby callback after `connect()` returns, then enable input. There is no `start()`. Read the current standby state after connecting or reconnecting. Stop any inactivity timer on disconnect.

Ignore vision events until the device is active.

## (a) Default: the device handles double pinch

Leave standby gesture detection on, or turn it back on if the app previously disabled it. Listen for the standby-state callback to keep the UI in sync, pause inactivity timing during standby, and ignore vision events until the device is active. Double pinch wakes the device.

Optionally, the app can also send the device to standby after 10-20 seconds of inactivity or when it recognizes a dedicated vision gesture, such as a fist hold. Reset the inactivity timer on meaningful gestures, not on continuous sensor data. The app implements the timer itself. Serialize calls to enter standby so a timeout and a vision gesture do not send the same transition twice.

```typescript
let standby = false;
let enteringStandby = false;

function onStandby(_identifier: string, isStandby: boolean): void {
    standby = isStandby;
    showStandby(isStandby);
    if (isStandby) {
        stopInactivityTimer();
    } else {
        restartInactivityTimer(); // device restored its settings
    }
}

sdk.registerStandbyStateEvents(onStandby);

async function afterConnect(identifier: string): Promise<void> {
    onStandby(identifier, await sdk.getStandbyState());
}

async function enterStandby(): Promise<void> { // optional: timeout or fist hold
    if (standby || enteringStandby) {
        return;
    }
    enteringStandby = true;
    try {
        await sdk.setStandbyState(true);
        onStandby(sdk.identifier, await sdk.getStandbyState());
    } finally {
        enteringStandby = false;
    }
}
```

## (b) Host-only: the app controls every transition

Turn standby gesture detection off. The device no longer enters or leaves standby on a double pinch, and only the app changes the standby state. The user then has no gesture to wake the device, so the app must provide its own wake path, such as a Wake button, before sending the device to standby. Keep using the standby-state callback and read the current state after connecting.

Read the feature back after you turn it off. Send the device to standby only after `STANDBY_GESTURE_DETECTION` is off.

```typescript
async function useHostOnly(): Promise<void> {
    ensureWakeButton();
    await sdk.setFeature(DeviceFeatures.STANDBY_GESTURE_DETECTION, false);
    const enabled = await sdk.getFeature(DeviceFeatures.STANDBY_GESTURE_DETECTION);
    if (enabled) {
        throw new Error('STANDBY_GESTURE_DETECTION is still on');
    }
}

async function onWakeButton(): Promise<void> { // host-only wake path
    await sdk.setStandbyState(false);
    onStandby(sdk.identifier, await sdk.getStandbyState());
}
```

See also `tap-vision-models` (air gestures), `tap-knob`, `tap-dpad`, and `tap-build-an-app`.
