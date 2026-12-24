import type { Game } from "./game";
import { PRESETS, type Preset } from "./machine";

// How fast is it here? The sums behind the first-launch choice of preset and the benchmark's file.

export interface Frame {
    /** since the last picture (ms): what a player feels */
    took: number;
    /** of which the game's own script (ms) */
    work: number;
    /** seconds into its scene */
    at: number;
}

export interface Summary {
    frames: number;
    seconds: number;
    /** pictures a second, over the whole scene */
    fps: number;
    /** ... and over its worst hundredth */
    low1: number;
    median: number;
    p95: number;
    p99: number;
    longest: number;
    /** frames that anybody would notice */
    over50: number;
}

const round = (v: number, to = 100) => Math.round(v * to) / to;

/** The value that a share `q` of the list does not go beyond. */
export function percentile(sorted: readonly number[], q: number): number {
    if (!sorted.length) return 0;
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

export function summary(times: readonly number[]): Summary {
    const s = [...times].sort((a, b) => a - b);
    const sum = s.reduce((n, v) => n + v, 0);
    const worst = s.slice(-Math.max(1, Math.ceil(s.length / 100)));
    return {
        frames: s.length,
        seconds: round(sum / 1000),
        fps: sum ? round((s.length * 1000) / sum, 10) : 0,
        low1: worst.length && s.length ? round((worst.length * 1000) / worst.reduce((n, v) => n + v, 0), 10) : 0,
        median: round(percentile(s, 0.5)),
        p95: round(percentile(s, 0.95)),
        p99: round(percentile(s, 0.99)),
        longest: round(s[s.length - 1] ?? 0),
        over50: s.filter((v) => v > 50).length,
    };
}

/**
 * What the graphics chip itself spends on each picture, where the browser will say. It is what tells a
 * machine that only just makes 60 from one that is held at 60 by its screen.
 */
export class GpuClock {
    private readonly _gl: WebGL2RenderingContext;
    private readonly _ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    private readonly _waiting: WebGLQuery[] = [];
    private readonly _spare: WebGLQuery[] = [];
    private _open = false;
    public times: number[] = [];

    constructor(gl: WebGL2RenderingContext) {
        this._gl = gl;
        this._ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    }

    public get works(): boolean {
        return !!this._ext;
    }

    public begin(): void {
        if (!this._ext || this._open || this._waiting.length > 8) return;
        const q = this._spare.pop() ?? this._gl.createQuery();
        if (!q) return;
        this._gl.beginQuery(this._ext.TIME_ELAPSED_EXT, q);
        this._waiting.push(q);
        this._open = true;
    }

    public end(): void {
        const gl = this._gl;
        if (!this._ext || !this._open) return;
        gl.endQuery(this._ext.TIME_ELAPSED_EXT);
        this._open = false;
        const bad = gl.getParameter(this._ext.GPU_DISJOINT_EXT);
        while (this._waiting.length > 1 && gl.getQueryParameter(this._waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
            const q = this._waiting.shift()!;
            const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
            if (!bad && ms > 0) this.times.push(ms);
            this._spare.push(q);
        }
    }

    public dispose(): void {
        for (const q of [...this._waiting, ...this._spare]) this._gl.deleteQuery(q);
        this._waiting.length = this._spare.length = 0;
    }
}

/** Draws the picture as it stands a few times over, waiting for the chip to finish each. The middle one, in ms. */
export function drawTime(game: Game, frames = 9): number {
    const engine = game.renderer.engine;
    const gl = engine._gl;
    const pixel = new Uint8Array(4);
    const times: number[] = [];
    for (let i = 0; i < frames + 3; i++) {
        const t = performance.now();
        game.scene.render();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        engine.wipeCaches(true);
        // (the first ones pay for what has just changed)
        if (i >= 3) times.push(performance.now() - t);
        // a machine this slow has told us what we need to know
        if (performance.now() - t > 400) return performance.now() - t;
    }
    return percentile(times.sort((a, b) => a - b), 0.5);
}

export type Fixed = Exclude<Preset, "custom">;

/**
 * How long a picture may take here (ms) for a preset to be the one we start with. The title is drawn for
 * this, and the heaviest moments of an event cost about half as much again; 60 a second is 16.7.
 */
export const ROOM: Record<Exclude<Fixed, "low" | "deck">, number> = { medium: 11, high: 10, ultra: 4.5 };

/**
 * Which preset to begin with, given a way to try one out: starts at High and goes where the machine says.
 * A Steam Deck starts at its own, and never above it: there is a battery to think of.
 */
export async function pickPreset(time: (preset: Fixed) => Promise<number>, onDeck = false): Promise<Fixed> {
    if (onDeck && (await time("deck")) <= ROOM.medium) return "deck";
    if (onDeck) return (await time("medium")) <= ROOM.medium ? "medium" : "low";
    const high = await time("high");
    // Ultra asks for about half as many pixels again, and has to leave as much room
    if (high <= ROOM.ultra) return (await time("ultra")) <= ROOM.high * 0.75 ? "ultra" : "high";
    if (high <= ROOM.high) return "high";
    return (await time("medium")) <= ROOM.medium ? "medium" : "low";
}

/** Tries one preset out on the picture that is up now. Leaves the machine set to it. */
export async function tryPreset(game: Game, preset: Fixed): Promise<number> {
    if (game.machine.data.preset !== preset) {
        game.machine.data = { ...game.machine.data, ...PRESETS[preset], preset };
        game.dressMachine();
    }
    await game.renderer.ready(8000);
    return drawTime(game);
}
