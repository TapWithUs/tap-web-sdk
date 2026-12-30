// Gesture stream post-processor for framed-firmware air-gesture codes.
// Filters repeats, latches holds, and applies time-based release and lockout.

const LBL_IDX: Record<string, number> = {
    NONE: 100,
    LEFT: 101,
    RIGHT: 102,
    UP: 103,
    DOWN: 104,
    AB: 105,
    AC: 106,
    AD: 107,
    AE: 108,
    FIST: 109,
    AB_HOLD: 110,
    AC_HOLD: 111,
    AD_HOLD: 112,
    AE_HOLD: 113,
    FIST_HOLD: 114,
    DOUBLE_AB: 115,
    DOUBLE_AC: 116,
    DOUBLE_AD: 117,
    DOUBLE_AE: 118,
};

const IDX_LBL: Record<number, string> = {};
for (const [name, index] of Object.entries(LBL_IDX)) {
    IDX_LBL[index] = name;
}

const PINCHES = new Set(['AB', 'AC', 'AD', 'AE', 'FIST']);
const HOLDS = new Set(['AB_HOLD', 'AC_HOLD', 'AD_HOLD', 'AE_HOLD', 'FIST_HOLD']);
const SWIPES = new Set(['LEFT', 'RIGHT', 'UP', 'DOWN']);
const WINDOW_MS = 300;
export const COOLDOWN_MS = 200;
export const HOLD_RELEASE_MS = 100;
export const SWIPE_LOCKOUT_MS = 300;
const NONE = 100;
const HISTORY_LEN = 10;

export interface GesturePostprocessorOptions {
    holdDebounce?: boolean;
    aggregatedDoubles?: boolean;
    holdReleaseMs?: number;
    swipeLockoutMs?: number;
    cooldownMs?: number;
    /** Clock in seconds. Tests can inject a fake clock. */
    now?: () => number;
}

export interface GesturePostprocessorStep {
    current: number;
    previous: number;
}

function defaultNow(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        return performance.now() / 1000;
    }
    return Date.now() / 1000;
}

function elapsedMs(now: number, then: number): number {
    return (now - then) * 1000;
}

function reachedMs(now: number, then: number, thresholdMs: number): boolean {
    return elapsedMs(now, then) + 1e-6 >= thresholdMs;
}

function withinMs(now: number, then: number, windowMs: number): boolean {
    return elapsedMs(now, then) + 1e-6 < windowMs;
}

/**
 * Debounces a stream of `UnifiedAirGestures` class indexes.
 * Default settings: hold debounce on, double aggregation off,
 * 100 ms hold-release debounce, 300 ms swipe lockout, 200 ms cooldown.
 */
export class GesturePostprocessor {
    readonly holdDebounce: boolean;
    readonly aggregatedDoubles: boolean;
    readonly holdReleaseMs: number;
    readonly swipeLockoutMs: number;
    readonly cooldownMs: number;
    private readonly now: () => number;
    private history: number[];
    private pending: string | null = null;
    private pendingAt = 0;
    private pendingReleased = false;
    private holdActive = false;
    private holdLabel: number | null = null;
    private holdIdleSince: number | null = null;
    private lastFiredAt = Number.NEGATIVE_INFINITY;
    private lastSwipeEmittedAt = Number.NEGATIVE_INFINITY;
    private previousOutputIndex = NONE;

    constructor(options?: GesturePostprocessorOptions) {
        this.holdDebounce = options?.holdDebounce ?? true;
        this.aggregatedDoubles = options?.aggregatedDoubles ?? false;
        this.holdReleaseMs = options?.holdReleaseMs ?? HOLD_RELEASE_MS;
        this.swipeLockoutMs = options?.swipeLockoutMs ?? SWIPE_LOCKOUT_MS;
        this.cooldownMs = options?.cooldownMs ?? COOLDOWN_MS;
        this.now = options?.now ?? defaultNow;
        this.history = Array.from({ length: HISTORY_LEN }, () => NONE);
    }

    reset(): void {
        this.history = Array.from({ length: HISTORY_LEN }, () => NONE);
        this.pending = null;
        this.pendingAt = 0;
        this.pendingReleased = false;
        this.holdActive = false;
        this.holdLabel = null;
        this.holdIdleSince = null;
        this.lastFiredAt = Number.NEGATIVE_INFINITY;
        this.lastSwipeEmittedAt = Number.NEGATIVE_INFINITY;
        this.previousOutputIndex = NONE;
    }

    call(classIndex: number): GesturePostprocessorStep {
        const previous = this.previousOutputIndex;
        const current = this.process(classIndex);
        this.previousOutputIndex = current;
        return { current, previous };
    }

    /** Filter one gesture code and return the processed code. */
    processCode(classIndex: number): number {
        return this.call(classIndex).current;
    }

    private process(classIndex: number): number {
        const now = this.now();
        const knownName = IDX_LBL[classIndex];
        const name = knownName ?? 'NONE';
        const prev = this.history[this.history.length - 1];
        this.appendHistory(classIndex);

        let out: number;
        if (HOLDS.has(name) && (!this.holdActive || classIndex === this.holdLabel)) {
            this.holdActive = true;
            this.holdLabel = classIndex;
            this.holdIdleSince = null;
            out = classIndex;
        } else if (this.holdActive) {
            if (this.isIdle(classIndex, name)) {
                if (this.holdIdleSince === null) {
                    this.holdIdleSince = now;
                }
                if (reachedMs(now, this.holdIdleSince, this.holdReleaseMs)) {
                    this.holdActive = false;
                    this.holdLabel = null;
                    this.holdIdleSince = null;
                    this.lastFiredAt = now;
                    out = NONE;
                } else {
                    out = this.holdLabel ?? NONE;
                }
            } else {
                this.holdIdleSince = null;
                out = this.holdLabel ?? NONE;
            }
        } else if (SWIPES.has(name)) {
            // Swipe lockout replaces idle-gating for swipes.
            out = classIndex;
        } else if (prev !== NONE && classIndex !== NONE) {
            out = NONE;
        } else {
            out = classIndex;
        }

        let final = out;

        if (this.aggregatedDoubles && this.pending !== null && reachedMs(now, this.pendingAt, WINDOW_MS)) {
            final = LBL_IDX[this.pending] ?? NONE;
            this.pending = null;
            this.pendingReleased = false;
            if (PINCHES.has(name)) {
                this.pending = name;
                this.pendingAt = now;
            }
        } else if (this.aggregatedDoubles && PINCHES.has(name)) {
            if (this.pending === name && this.pendingReleased) {
                this.pending = null;
                this.pendingReleased = false;
                final = LBL_IDX[`DOUBLE_${name}`] ?? NONE;
            } else if (this.pending === name) {
                final = NONE;
            } else {
                this.pending = name;
                this.pendingAt = now;
                this.pendingReleased = false;
                final = NONE;
            }
        } else if (this.aggregatedDoubles && name === 'NONE' && this.pending !== null) {
            this.pendingReleased = true;
        }

        if (withinMs(now, this.lastFiredAt, this.cooldownMs)) {
            return NONE;
        }

        const outName = IDX_LBL[final] ?? 'NONE';
        if (SWIPES.has(outName) && withinMs(now, this.lastSwipeEmittedAt, this.swipeLockoutMs)) {
            return NONE;
        }
        if (SWIPES.has(outName)) {
            this.lastSwipeEmittedAt = now;
        }
        if (!HOLDS.has(outName) && outName !== 'NONE') {
            this.lastFiredAt = now;
        }
        return final;
    }

    private isIdle(classIndex: number, name: string): boolean {
        return classIndex === NONE || name === 'NONE';
    }

    private appendHistory(classIndex: number): void {
        this.history.push(classIndex);
        if (this.history.length > HISTORY_LEN) {
            this.history.shift();
        }
    }
}
