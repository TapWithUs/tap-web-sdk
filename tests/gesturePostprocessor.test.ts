import { describe, expect, it } from 'vitest';
import { GesturePostprocessor } from '../src/gesturePostprocessor';

function processorAt(clock: { t: number }, aggregatedDoubles = false): GesturePostprocessor {
    return new GesturePostprocessor({
        holdDebounce: true,
        aggregatedDoubles,
        now: () => clock.t,
    });
}

describe('GesturePostprocessor', () => {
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
        expect(post.processCode(102)).toBe(102);
    });

    it('suppresses a second non-idle code until idle arrives', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(101)).toBe(101);
        clock.t = 1.3;
        expect(post.processCode(105)).toBe(100);
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(105)).toBe(105);
    });

    it('latches a hold and ignores other codes until idle', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(110)).toBe(110);
        expect(post.processCode(110)).toBe(110);
        expect(post.processCode(101)).toBe(110);
        expect(post.processCode(105)).toBe(110);
        expect(post.processCode(100)).toBe(100);
        clock.t = 1.1;
        expect(post.processCode(101)).toBe(100);
        clock.t = 1.21;
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(111)).toBe(111);
    });

    it('treats unknown codes as idle', () => {
        const clock = { t: 1 };
        const post = processorAt(clock);
        expect(post.processCode(101)).toBe(101);
        clock.t = 1.3;
        expect(post.processCode(99)).toBe(100);
        expect(post.processCode(100)).toBe(100);
        expect(post.processCode(102)).toBe(102);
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
