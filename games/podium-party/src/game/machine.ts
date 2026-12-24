import { PAD_FAMILIES, type PadFamily } from "../core/keyNames";
import type { WindowMode } from "../platform";
import { flag, number, oneOf, shape, type Check } from "./saveRepair";
import type { Store } from "./store";

export type Preset = "low" | "medium" | "deck" | "high" | "ultra" | "custom";

/** What the picture is made of: everything a preset decides. */
export interface Picture {
    /** share of the window's own resolution */
    resolution: number;
    shadows: boolean;
    /** the ink outlines */
    post: boolean;
    /** the broadcast lens: focus, glow, reflections on wet ground and soft shade in the creases */
    lens: boolean;
    /** the whole crowd in portrait detail when the camera comes close, or plainer figures */
    crowd: "simple" | "full";
    /** samples along the edges of things */
    edges: 1 | 2 | 4;
}

/** What belongs to this screen, sound card and pad rather than to the player: it is never synced. */
export interface MachineData extends Picture {
    window: WindowMode;
    preset: Preset;
    /** the preset the game picked by itself the first time it ran here */
    picked: Preset | "none";
    vsync: boolean;
    /** frames a second at most; 0 is as many as the screen shows */
    cap: number;
    /** how late the picture and the sound arrive here (ms), measured on the timing screen */
    displayLag: number;
    audioLag: number;
    /** whose buttons to print for a pad: what it says it is, unless it lies */
    pad: PadFamily | "auto";
}

/**
 * Low is the poster: flat colour, ink lines and shadows, nothing in front of the camera. Medium adds
 * the lens. High is the game as it was drawn. Ultra is High printed on better paper. Deck is Medium with
 * a dot for every dot of a small screen held close: only a Steam Deck is offered it.
 */
export const PRESETS: Record<Exclude<Preset, "custom">, Picture> = {
    low: { resolution: 0.75, shadows: true, post: true, lens: false, crowd: "simple", edges: 1 },
    medium: { resolution: 0.85, shadows: true, post: true, lens: true, crowd: "simple", edges: 2 },
    deck: { resolution: 1, shadows: true, post: true, lens: true, crowd: "simple", edges: 2 },
    high: { resolution: 1, shadows: true, post: true, lens: true, crowd: "full", edges: 4 },
    ultra: { resolution: 1.25, shadows: true, post: true, lens: true, crowd: "full", edges: 4 },
};

/** What the presets used to be made of. */
const OLD: Record<string, Preset> = { "0.6 false false": "low", "0.8 true true": "medium", "1 true true": "high", "1.4 true true": "ultra" };

export const FRAME_CAPS = [0, 30, 40, 60, 90, 120] as const;

const KEY = "podium-party-display-v1";

export const defaultMachine = (): MachineData => ({ window: "window", preset: "high", picked: "none", ...PRESETS.high, vsync: true, cap: 0, displayLag: 0, audioLag: 0, pad: "auto" });

const SOUND: Check<MachineData> = shape<MachineData>({
    window: oneOf("window", "fullscreen"),
    preset: oneOf("low", "medium", "deck", "high", "ultra", "custom"),
    picked: oneOf("low", "medium", "deck", "high", "ultra", "none"),
    resolution: number(0.3, 2),
    shadows: flag,
    post: flag,
    lens: flag,
    crowd: oneOf("simple", "full"),
    edges: oneOf(1, 2, 4),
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
        if (kept) {
            this.data = SOUND(kept, this.data, () => {});
            // version 0.6 and before knew three parts of the picture, and no lens
            if ((kept as Partial<Picture>).lens === undefined) {
                this.data.lens = this.data.post;
                this.data.preset = this.data.preset !== "custom" && !this.fresh ? this.data.preset : OLD[`${this.data.resolution} ${this.data.shadows} ${this.data.post}`] ?? "custom";
            }
        }
        // a preset means what it means in this version of the game
        if (this.data.preset !== "custom") this.use(this.data.preset);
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
    for (const [name, p] of Object.entries(PRESETS)) if ((Object.keys(p) as (keyof Picture)[]).every((k) => p[k] === d[k])) return name as Preset;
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
