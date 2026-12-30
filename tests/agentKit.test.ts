import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DpadStateMachine } from '../plugins/tap-web-sdk/skills/tap-dpad/scripts/dpad';
import { KnobTracker } from '../plugins/tap-web-sdk/skills/tap-knob/scripts/knob';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN = resolve(ROOT, 'plugins/tap-web-sdk');
const SKILLS_DIR = resolve(PLUGIN, 'skills');

const skills = readdirSync(SKILLS_DIR)
    .map((name) => resolve(SKILLS_DIR, name))
    .filter((path) => statSync(path).isDirectory());

describe('agent kit', () => {
    it('points marketplaces at the plugin', () => {
        const claude = JSON.parse(readFileSync(resolve(ROOT, '.claude-plugin/marketplace.json'), 'utf8'));
        const codex = JSON.parse(readFileSync(resolve(ROOT, '.agents/plugins/marketplace.json'), 'utf8'));
        expect(resolve(ROOT, claude.plugins[0].source)).toBe(PLUGIN);
        expect(resolve(ROOT, codex.plugins[0].source.path)).toBe(PLUGIN);
        for (const manifest of ['.claude-plugin', '.codex-plugin']) {
            const plugin = JSON.parse(readFileSync(resolve(PLUGIN, manifest, 'plugin.json'), 'utf8'));
            expect(plugin.name).toBe('tap-web-sdk');
        }
    });

    it('has the nine skills', () => {
        expect(skills.map((path) => path.split('/').pop()).sort()).toEqual([
            'tap-build-an-app',
            'tap-dpad',
            'tap-getting-started',
            'tap-imu-motion',
            'tap-knob',
            'tap-raw-sensors',
            'tap-standby',
            'tap-tapping',
            'tap-vision-models',
        ]);
    });

    it.each(skills.map((path) => [path.split('/').pop() ?? path, path]))(
        '%s has frontmatter and script links',
        (name, skill) => {
            const text = readFileSync(resolve(skill, 'SKILL.md'), 'utf8');
            const front = text.match(/^---\nname: (\S+)\ndescription: (.+)\n---\n/);
            expect(front, 'SKILL.md needs name + description frontmatter').not.toBeNull();
            expect(front?.[1]).toBe(name);
            for (const link of text.matchAll(/\]\((scripts\/[^)]+)\)/g)) {
                expect(existsSync(resolve(skill, link[1])), link[1]).toBe(true);
            }
        },
    );
});

function collectMessagingFiles(dir: string): string[] {
    const skip = new Set(['node_modules', 'dist', '.git']);
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        if (skip.has(name) || name === 'package-lock.json') {
            continue;
        }
        const path = resolve(dir, name);
        const st = statSync(path);
        if (st.isDirectory()) {
            if (name === 'tests') {
                continue;
            }
            out.push(...collectMessagingFiles(path));
            continue;
        }
        if (/\.(md|mdc|html|json)$/.test(name) || name === 'package.json') {
            out.push(path);
        }
    }
    return out;
}

describe('product messaging', () => {
    const files = collectMessagingFiles(ROOT);

    it('does not describe TapXR as a gesture subset or TapBand as unsupported', () => {
        for (const path of files) {
            const text = readFileSync(path, 'utf8');
            const rel = path.slice(ROOT.length + 1);
            expect(text, rel).not.toMatch(/not fully supported/i);
            expect(text, rel).not.toMatch(/TapXR does not expose/i);
            for (const line of text.split('\n')) {
                if (/subset of gestures/i.test(line)) {
                    expect(line, rel).toMatch(/Do not say/i);
                }
                if (/SDK v1|SDK v2/.test(line)) {
                    expect(line, rel).toMatch(/Do not call/i);
                }
                if (/\bunsupported\b/i.test(line)) {
                    expect(line, rel).toMatch(/never|do not say/i);
                }
            }
        }
    });

    it('describes TapBand as same API and coming soon', () => {
        const readme = readFileSync(resolve(ROOT, 'README.md'), 'utf8');
        const agents = readFileSync(resolve(ROOT, 'AGENTS.md'), 'utf8');
        const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
            description: string;
            keywords: string[];
        };
        for (const text of [readme, agents, pkg.description]) {
            expect(text).toMatch(/same BLE API/i);
            expect(text).toMatch(/coming soon/i);
            expect(text).toMatch(/waitlist|coming soon/i);
        }
        expect(pkg.keywords).toContain('tapband');
        expect(pkg.keywords).toContain('gestures');
    });
});

describe('reconnect guidance', () => {
    const docs = [
        'AGENTS.md',
        'README.md',
        'plugins/tap-web-sdk/skills/tap-getting-started/SKILL.md',
        'plugins/tap-web-sdk/skills/tap-build-an-app/SKILL.md',
    ];

    it('documents reuseKnownDevice so docs match the API', () => {
        for (const rel of docs) {
            expect(readFileSync(resolve(ROOT, rel), 'utf8'), rel).toContain('reuseKnownDevice');
        }
    });

    it('names the getDevices flag in the agent files', () => {
        for (const rel of ['AGENTS.md', 'plugins/tap-web-sdk/skills/tap-getting-started/SKILL.md']) {
            const text = readFileSync(resolve(ROOT, rel), 'utf8');
            expect(text, rel).toContain('enable-experimental-web-platform-features');
            expect(text, rel).not.toContain('enable-web-bluetooth-new-permissions-backend');
        }
    });

    it('keeps the reconnect pattern in the build-an-app skill', () => {
        const text = readFileSync(resolve(ROOT, 'plugins/tap-web-sdk/skills/tap-build-an-app/SKILL.md'), 'utf8');
        expect(text).toContain('## Connect button and reconnect');
        expect(text).toContain('reuseKnownDevice: false');
    });

    it('exports the reconnect helpers', () => {
        const index = readFileSync(resolve(ROOT, 'src/index.ts'), 'utf8');
        expect(index).toContain('connectToDevice');
        expect(index).toContain('getPermittedDevices');
    });
});

describe('KnobTracker', () => {
    it('defaults to 2 deg, clockwise increases, wraps roll, and releases', () => {
        const knob = new KnobTracker();
        expect(knob.stepDeg).toBe(2);
        expect(knob.clockwiseIncreases).toBe(true);
        expect(knob.onRoll(10)).toBe(0);
        expect(knob.onGesture(111)).toBe('start');
        expect(knob.active).toBe(1);
        expect(knob.onRoll(10)).toBe(0);
        // Positive roll is counterclockwise, so the default direction decreases the value.
        expect([11, 12, 15, 9].map((roll) => knob.onRoll(roll))).toEqual([0, -1, -1, 2]);
        expect(knob.onGesture(110)).toBe('start');
        expect(knob.active).toBe(0);
        expect(knob.onRoll(179)).toBe(0);
        expect(knob.onRoll(-177)).toBe(-2);
        expect([100, 100, 100, 100].map((code) => knob.onGesture(code))).toEqual([
            null,
            null,
            null,
            'release',
        ]);
        expect(knob.active).toBeNull();
    });

    it('can release on the first idle code when filtering is on', () => {
        const knob = new KnobTracker(2, 1);
        knob.onGesture(110);
        expect(knob.onGesture(100)).toBe('release');
    });

    it('can reverse direction so clockwise decreases the value', () => {
        const knob = new KnobTracker(2, 4, false);
        expect(knob.onGesture(111)).toBe('start');
        expect(knob.onRoll(10)).toBe(0);
        expect([11, 12, 15, 9].map((roll) => knob.onRoll(roll))).toEqual([0, 1, 1, -2]);
        expect(knob.onGesture(110)).toBe('start');
        expect(knob.onRoll(179)).toBe(0);
        expect(knob.onRoll(-177)).toBe(2);
    });
});

describe('DpadStateMachine', () => {
    it('locks rotate and ignores repeats', () => {
        const dpad = new DpadStateMachine();
        expect(dpad.onGesture(101, 0)).toEqual([['direction', 'left']]);
        expect(dpad.onGesture(101, 0.01)).toEqual([]);
        expect(dpad.onGesture(105, 0.1)).toEqual([['pinch', 0]]);
        expect(dpad.onGesture(110, 0.2)).toEqual([['hold', 0]]);
        expect(dpad.mode).toBe('pending');
        expect(dpad.onGesture(105, 0.25)).toEqual([]);
        dpad.onMotion(0, 0, 0, 0.3);
        expect(dpad.onMotion(0, 0, 30, 0.5)).toContainEqual(['mode', 'rotate']);
        expect(dpad.onMotion(5, 5, 40, 0.6)).toEqual([['rotate', 40]]);
        const events = [0, 1, 2, 3].flatMap((t) => dpad.onGesture(100, 0.7 + t * 0.05));
        expect(events).toEqual([['release', 0]]);
        expect(dpad.held).toBeNull();
    });

    it('locks drag and hides on a fist', () => {
        const dpad = new DpadStateMachine();
        dpad.onGesture(112, 0);
        dpad.onMotion(0, 0, 0, 0.1);
        dpad.onMotion(0, 0, 5, 0.5);
        expect(dpad.onMotion(3, -2, 5, 1.1)).toEqual([['mode', 'drag'], ['drag', 3, -2]]);
        expect(dpad.onGesture(114, 1.2)).toEqual([['release', 2], ['hide']]);
        expect(dpad.onGesture(101, 1.3)).toEqual([]);
        expect(dpad.onGesture(100, 1.4)).toEqual([]);
        expect(dpad.onGesture(100, 1.5)).toEqual([['show']]);
    });
});
