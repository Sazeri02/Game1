import { Color3, type Scene } from "../engine/babylon";
import { ToonLighting } from "../engine/toon";
import type { PrintPass } from "../engine/look";
import { SKY_DAY, type Sky } from "./sky";

/**
 * Lighting moods. The whole print palette shifts together - sky bands, sun, violet shade, halftone,
 * haze and even the paper stock - so a mood change reads like a different print run of the same
 * poster. Day for competition, dusk for medal ceremonies and the Games finale.
 */
interface Mood {
    sun: Color3;
    shadeSky: Color3;
    shadeGround: Color3;
    dot: Color3;
    skyTop: Color3;
    skyHorizon: Color3;
    skyBottom: Color3;
    sunDisc: Color3;
    fog: Color3;
    paper: Color3;
    /** sky gradient curve: how high the horizon colour climbs */
    curve: number;
    twilight: number;
}

const hex = Color3.FromHexString;

const MOODS: Record<"day" | "dusk", Mood> = {
    day: {
        sun: ToonLighting.sun.clone(),
        shadeSky: ToonLighting.sky.clone(),
        shadeGround: ToonLighting.ground.clone(),
        dot: ToonLighting.dot.clone(),
        skyTop: SKY_DAY.top,
        skyHorizon: SKY_DAY.horizon,
        skyBottom: SKY_DAY.bottom,
        sunDisc: hex("#fff6dc"),
        fog: hex("#f2e2c0"),
        paper: hex("#f6eedc"),
        curve: 0.36,
        twilight: 0,
    },
    dusk: {
        sun: new Color3(0.58, 0.32, 0.12),
        shadeSky: new Color3(0.52, 0.46, 0.76),
        shadeGround: new Color3(0.5, 0.38, 0.54),
        dot: new Color3(0.6, 0.52, 0.86),
        skyTop: hex("#3d3f94"),
        skyHorizon: hex("#ff8a45"),
        skyBottom: hex("#7d6a62"),
        sunDisc: hex("#ffe0a8"),
        fog: hex("#ec9e6c"),
        paper: hex("#f7e6cc"),
        curve: 0.87,
        twilight: 1,
    },
};

export type MoodName = keyof typeof MOODS;

export class MoodDirector {
    private _from: Mood = MOODS.day;
    private _to: Mood = MOODS.day;
    private _t = 1;
    private _duration = 1;
    private readonly _cur: Mood = cloneMood(MOODS.day);
    public current: MoodName = "day";

    constructor(
        private readonly _scene: Scene,
        private readonly _sky: Sky,
        private readonly _print: () => PrintPass | null
    ) {}

    /** Blends to a mood over `seconds` (0 = cut). */
    public set(name: MoodName, seconds = 1.6): void {
        this.current = name;
        this._from = cloneMood(this._cur);
        this._to = MOODS[name];
        this._duration = Math.max(0.001, seconds);
        this._t = seconds <= 0 ? 1 : 0;
        this._apply(this._t >= 1 ? 1 : 0);
    }

    public update(realDt: number): void {
        if (this._t >= 1) return;
        this._t = Math.min(1, this._t + realDt / this._duration);
        const k = this._t * this._t * (3 - 2 * this._t);
        this._apply(k);
    }

    private _apply(k: number): void {
        const c = this._cur;
        for (const key of COLOR_KEYS) Color3.LerpToRef(this._from[key], this._to[key], k, c[key]);
        c.curve = this._from.curve + (this._to.curve - this._from.curve) * k;
        c.twilight = this._from.twilight + (this._to.twilight - this._from.twilight) * k;
        this._sky.setCurve(c.curve, c.twilight);
        ToonLighting.sun.copyFrom(c.sun);
        ToonLighting.sky.copyFrom(c.shadeSky);
        ToonLighting.ground.copyFrom(c.shadeGround);
        ToonLighting.dot.copyFrom(c.dot);
        this._sky.setPalette({ top: c.skyTop, horizon: c.skyHorizon, bottom: c.skyBottom });
        this._sky.material.setColor3("sunColor", c.sunDisc);
        this._scene.fogColor.copyFrom(c.fog);
        const print = this._print();
        if (print) print.paperColor.copyFrom(c.paper);
    }
}

const COLOR_KEYS = ["sun", "shadeSky", "shadeGround", "dot", "skyTop", "skyHorizon", "skyBottom", "sunDisc", "fog", "paper"] as const;

function cloneMood(m: Mood): Mood {
    const out = { curve: m.curve, twilight: m.twilight } as Mood;
    for (const key of COLOR_KEYS) out[key] = m[key].clone();
    return out;
}
