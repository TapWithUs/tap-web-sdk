import { describe, expect, it, vi } from 'vitest';
import { DeviceFeatures } from '../src/enumerations';
import { IncCommandType, IncSubCommandType1 } from '../src/parsers';
import { TapSDKWeb } from '../src/TapSDKWeb';
import { TapSDKWeb2 } from '../src/TapSDKWeb2';

function deviceWithFailingGatt(): { device: BluetoothDevice; listeners: Set<() => void> } {
    const listeners = new Set<() => void>();
    const device = {
        id: 'failing',
        name: 'Tap_1',
        gatt: {
            connected: false,
            connect: () => Promise.reject(new Error('link failed')),
            disconnect: () => {},
        },
        addEventListener: (_type: string, l: () => void) => listeners.add(l),
        removeEventListener: (_type: string, l: () => void) => listeners.delete(l),
    } as unknown as BluetoothDevice;
    return { device, listeners };
}

describe('disconnect listener cleanup', () => {
    it('TapSDKWeb removes its gattserverdisconnected listener when the connection fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { device, listeners } = deviceWithFailingGatt();
        expect(await new TapSDKWeb().connectToDevice(device)).toBe(false);
        expect(listeners.size).toBe(0);
    });

    it('TapSDKWeb2 removes its gattserverdisconnected listener when the connection fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { device, listeners } = deviceWithFailingGatt();
        expect(await new TapSDKWeb2({}).connectToDevice(device)).toBe(false);
        expect(listeners.size).toBe(0);
    });
});

describe('TapSDKWeb2 write queue', () => {
    it('reports a failed write and still sends later writes in order', async () => {
        const sent: number[] = [];
        const writeValueWithResponse = vi.fn(async (buffer: ArrayBuffer) => {
            if (writeValueWithResponse.mock.calls.length === 1) {
                throw new Error('write failed');
            }
            sent.push(new Uint8Array(buffer)[4]);
        });
        const sdk = new TapSDKWeb2({});
        Object.assign(sdk, { tapDataWriteChar: { writeValueWithResponse } });

        const results = await Promise.allSettled([
            sdk.setFeature(DeviceFeatures.MODEL_DETECTION, true),
            sdk.setFeature(DeviceFeatures.IMU_MOTION_DATA, true),
            sdk.setFeature(DeviceFeatures.STANDBY_GESTURE_DETECTION, true),
        ]);

        expect(results.map((result) => result.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
        expect(sent).toEqual([DeviceFeatures.IMU_MOTION_DATA, DeviceFeatures.STANDBY_GESTURE_DETECTION]);
    });
});

describe('TapSDKWeb2 gesture filter and standby reports', () => {
    function filteredSdk(): { codes: number[]; gesture: (code: number) => void; standby: (on: boolean) => void } {
        const sdk = new TapSDKWeb2({});
        const codes: number[] = [];
        sdk.registerAirGestureEvents((_id, data) => codes.push(data[0]), { filtered: true });
        const receive = (bytes: number[]): void => {
            const target = sdk as unknown as { onIncMsg(id: string, data: DataView): void };
            target.onIncMsg('tap', new DataView(new Uint8Array(bytes).buffer));
        };
        return {
            codes,
            gesture: (code) => receive([IncCommandType.MODEL_DETECTION, IncSubCommandType1.AIR_GESTURE, 0, 0, code]),
            standby: (on) => receive([IncCommandType.STANDBY_STATE, 0, 0, 0, on ? 1 : 0]),
        };
    }

    it('does not repeat a swipe when an unchanged standby state arrives', () => {
        const { codes, gesture, standby } = filteredSdk();
        gesture(101);
        standby(false);
        gesture(101);
        expect(codes).toEqual([101, 100]);
    });

    it('keeps a hold when an unchanged standby state arrives before a stray idle code', () => {
        const { codes, gesture, standby } = filteredSdk();
        gesture(110);
        standby(false);
        gesture(100);
        gesture(110);
        expect(codes).toEqual([110, 110, 110]);
    });

    it('delivers original codes by default and with { raw: true }', () => {
        const sdk = new TapSDKWeb2({});
        const codes: number[] = [];
        const receive = (code: number): void => {
            const target = sdk as unknown as { onIncMsg(id: string, data: DataView): void };
            target.onIncMsg(
                'tap',
                new DataView(new Uint8Array([IncCommandType.MODEL_DETECTION, IncSubCommandType1.AIR_GESTURE, 0, 0, code]).buffer),
            );
        };

        sdk.registerAirGestureEvents((_id, data) => codes.push(data[0]));
        receive(101);
        receive(101);
        expect(codes).toEqual([101, 101]);

        codes.length = 0;
        sdk.registerAirGestureEvents((_id, data) => codes.push(data[0]), { raw: true });
        receive(101);
        receive(101);
        expect(codes).toEqual([101, 101]);
    });

    it('still resets when the standby state changes', () => {
        const { codes, gesture, standby } = filteredSdk();
        gesture(110);
        standby(true);
        gesture(100);
        gesture(110);
        standby(true);
        gesture(100);
        standby(false);
        gesture(100);
        expect(codes).toEqual([110, 100, 110, 110, 100]);
    });
});
