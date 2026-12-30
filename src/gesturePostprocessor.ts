// Gesture stream post-processor for framed-firmware air-gesture codes.
// Filters repeats, latches holds, and applies a cooldown after each gesture.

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
const WINDOW_MS = 300;
const COOLDOWN_MS = 200;
const NONE = 100;
const HISTORY_LEN = 10;

export interface GesturePostprocessorOptions {
    holdDebounce?: boolean;
    aggregatedDoubles?: boolean;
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

/**
 * Debounces a stream of `UnifiedAirGestures` class indexes.
 * Default settings match the automatic filter: hold debounce on, double aggregation off.
 */
export class GesturePostprocessor {
    readonly holdDebounce: boolean;
    readonly aggregatedDoubles: boolean;
    private readonly now: () => number;
    private history: number[];
    private pending: string | null = null;
    private pendingAt = 0;
    private pendingReleased = false;
    private holdActive = false;
    private holdLabel: number | null = null;
    private lastFiredAt = Number.NEGATIVE_INFINITY;
    private previousOutputIndex = NONE;

    constructor(options?: GesturePostprocessorOptions) {
        this.holdDebounce = options?.holdDebounce ?? true;
        this.aggregatedDoubles = options?.aggregatedDoubles ?? false;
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
        this.lastFiredAt = Number.NEGATIVE_INFINITY;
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
            out = classIndex;
        } else if (this.holdActive) {
            if (classIndex === NONE) {
                this.holdActive = false;
                this.lastFiredAt = now;
                out = NONE;
            } else {
                out = this.holdLabel ?? NONE;
            }
        } else if (prev !== NONE && classIndex !== NONE) {
            out = NONE;
        } else {
            out = classIndex;
        }

        let final = out;

        if (this.aggregatedDoubles && this.pending !== null && (now - this.pendingAt) * 1000 >= WINDOW_MS) {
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

        if ((now - this.lastFiredAt) * 1000 < COOLDOWN_MS) {
            return NONE;
        }
        const outName = IDX_LBL[final] ?? 'NONE';
        if (!HOLDS.has(outName) && outName !== 'NONE') {
            this.lastFiredAt = now;
        }
        return final;
    }

    private appendHistory(classIndex: number): void {
        this.history.push(classIndex);
        if (this.history.length > HISTORY_LEN) {
            this.history.shift();
        }
    }
}
