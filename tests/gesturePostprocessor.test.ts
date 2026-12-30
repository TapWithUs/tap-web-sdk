import { describe, expect, it } from 'vitest';
import {
    GesturePostprocessor,
    HOLD_RELEASE_MS,
    SWIPE_LOCKOUT_MS,
} from '../src/gesturePostprocessor';

function processorAt(clock: { t: number }, aggregatedDoubles = false): GesturePostprocessor {
    return new GesturePostprocessor({
        holdDebounce: true,
        aggregatedDoubles,
        now: () => clock.t,
    });
}

describe('GesturePostprocessor', () => {
    it('uses named time constants', () => {
        expect(HOLD_RELEASE_MS).toBe(150);
        expect(SWIPE_LOCKOUT_MS).toBe(300);
        const post = processorAt({ t: 1 });
        expect(post.holdReleaseMs).toBe(HOLD_RELEASE_MS);
        expect(post.swipeLockoutMs).toBe(SWIPE_LOCKOUT_MS);
    });

    it('passes a swipe, then forces idle during the 200 ms cooldown', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(101)).toBe(101);
        clock.t = 1.05;
        expect(post.processCode(100)).toBe(100);
        clock.t = 1.1;
        expect(post.processCode(102)).toBe(100);
        clock.t = 1.21;
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(102)).toBe(100);
        clock.t = 1.31;
        expect(post.processCode(102)).toBe(102);
    });

    it('suppresses a second non-idle code until idle arrives', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(105)).toBe(105);
        clock.t = 1.3;
        expect(post.processCode(106)).toBe(100);
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(106)).toBe(106);
    });

    it('keeps a hold through a short idle dropout', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(110)).toBe(110);
        clock.t = 1.02;
        expect(post.processCode(100)).toBe(110);
        clock.t = 1.08;
        expect(post.processCode(100)).toBe(110);
        clock.t = 1.1;
        expect(post.processCode(110)).toBe(110);
        clock.t = 1.12;
        expect(post.processCode(101)).toBe(110);
    });

    it('releases a hold after 150 ms of idle, then starts the cooldown', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(110)).toBe(110);
        clock.t = 1.02;
        expect(post.processCode(100)).toBe(110);
        clock.t = 1.16;
        expect(post.processCode(100)).toBe(110);
        clock.t = 1.17;
        expect(post.processCode(100)).toBe(100);
        clock.t = 1.27;
        expect(post.processCode(105)).toBe(100);
        clock.t = 1.38;
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(111)).toBe(111);
    });

    it('collapses slow-swipe repeats to one emission', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(101)).toBe(101);
        clock.t = 1.04;
        expect(post.processCode(101)).toBe(100);
        clock.t = 1.12;
        expect(post.processCode(100)).toBe(100);
        clock.t = 1.18;
        expect(post.processCode(101)).toBe(100);
        clock.t = 1.25;
        expect(post.processCode(102)).toBe(100);
    });

    it('emits two swipes that are more than 300 ms apart', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(101)).toBe(101);
        clock.t = 1.31;
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(104)).toBe(104);
    });

    it('treats unknown codes as idle', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(105)).toBe(105);
        clock.t = 1.3;
        expect(post.processCode(99)).toBe(100);
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(106)).toBe(106);
    });

    it('does not emit double-pinch codes when aggregation is off', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(105)).toBe(105);
        clock.t = 1.05;
        expect(post.processCode(100)).toBe(100);
        clock.t = 1.1;
        expect(post.processCode(105)).toBe(100);
        clock.t = 1.25;
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(105)).toBe(105);
    });

    it('resets hold and cooldown state', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(110)).toBe(110);
        post.reset();
        expect(post.processCode(101)).toBe(101);
    });
});
