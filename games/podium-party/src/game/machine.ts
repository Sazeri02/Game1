import { PAD_FAMILIES, type PadFamily } from "../core/keyNames";
import type { WindowMode } from "../platform";
import { flag, number, oneOf, shape, type Check } from "./saveRepair";
import type { Store } from "./store";

export type Preset = "low" | "medium" | "high" | "ultra" | "custom";

/** What belongs to this screen, sound card and pad rather than to the player: it is never synced. */
export interface MachineData {
    window: WindowMode;
    preset: Preset;
    /** share of the window's own resolution */
    resolution: number;
    shadows: boolean;
    post: boolean;
    vsync: boolean;
    /** frames a second at most; 0 is as many as the screen shows */
    cap: number;
    /** how late the picture and the sound arrive here (ms), measured on the timing screen */
    displayLag: number;
    audioLag: number;
    /** whose buttons to print for a pad: what it says it is, unless it lies */
    pad: PadFamily | "auto";
}

export const PRESETS: Record<Exclude<Preset, "custom">, Pick<MachineData, "resolution" | "shadows" | "post">> = {
    low: { resolution: 0.6, shadows: false, post: false },
    medium: { resolution: 0.8, shadows: true, post: true },
    high: { resolution: 1, shadows: true, post: true },
    ultra: { resolution: 1.4, shadows: true, post: true },
};

export const FRAME_CAPS = [0, 30, 40, 60, 90, 120] as const;

const KEY = "podium-party-display-v1";

export const defaultMachine = (): MachineData => ({ window: "window", preset: "high", ...PRESETS.high, vsync: true, cap: 0, displayLag: 0, audioLag: 0, pad: "auto" });

const SOUND: Check<MachineData> = shape<MachineData>({
    window: oneOf("window", "borderless", "fullscreen"),
    preset: oneOf("low", "medium", "high", "ultra", "custom"),
    resolution: number(0.3, 2),
    shadows: flag,
    post: flag,
    vsync: flag,
    cap: number(0, 1000),
    displayLag: number(-100, 400),
    audioLag: number(-100, 600),
    pad: oneOf("auto", ...PAD_FAMILIES),
});

export class Machine {
    public data: MachineData = defaultMachine();
    /** Nothing was set for this machine yet: a first launch, or a save carried over. */
    public readonly fresh: boolean;

    /** `old` is what an older save kept of all this. */
    constructor(private readonly _store: Store, old?: Partial<MachineData>) {
        const raw = _store.read(KEY);
        this.fresh = raw === null;
        let kept: unknown = old;
        try {
            if (raw) kept = JSON.parse(raw);
        } catch {
            // unreadable: this machine starts again from the defaults
        }
        if (kept) this.data = SOUND(kept, this.data, () => {});
        if (this.fresh && old) this.data.preset = presetOf(this.data);
    }

    public write(): void {
        this._store.write(KEY, JSON.stringify(this.data));
    }

    /** Chooses a preset, or works out which one the parts add up to. */
    public use(preset: Exclude<Preset, "custom">): void {
        Object.assign(this.data, PRESETS[preset], { preset });
    }
}

export function presetOf(d: MachineData): Preset {
    for (const [name, p] of Object.entries(PRESETS)) if (p.resolution === d.resolution && p.shadows === d.shadows && p.post === d.post) return name as Preset;
    return "custom";
}

// ---- the timing test
/** The middle of a handful of taps: one wild one does not move it. */
export function middle(taps: readonly number[]): number {
    const s = [...taps].sort((a, b) => a - b);
    const n = s.length >> 1;
    return s.length % 2 ? s[n] : (s[n - 1] + s[n]) / 2;
}

/** Rounded to 5 ms, and nothing at all for what no hand could tell apart. */
export const settle = (ms: number, most: number) => (Math.abs(ms) < 13 ? 0 : Math.max(-40, Math.min(most, Math.round(ms / 5) * 5)));
