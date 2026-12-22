import { Color3, type Scene } from "../engine/babylon";
import { Ground } from "../engine/surface";
import { ToonLighting } from "../engine/toon";
import type { PrintPass } from "../engine/look";
import { SKY_DAY, type Sky } from "./sky";

/**
 * Lighting moods. The whole print palette shifts together - sky bands, sun, violet shade, halftone,
 * haze and even the paper stock - so a mood change reads like a different print run of the same
 * poster. The warm-up, sunset and floodlit finals share the same lighting clock.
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
    night: number;
    /** haze over the far stands and how much of it there is */
    air: Color3;
    airAmount: number;
    /** what wet or polished ground reflects where nothing stands behind it */
    bounce: Color3;
    /** the visible sun or moon, its shafts and their strength */
    disc: Color3;
    shaft: Color3;
    shafts: number;
    /** how bright something has to be to glow, and how far the glow spills */
    glowFrom: number;
    glowTight: number;
    glowWide: number;
    /** floodlights catching the running surface */
    polish: number;
    /** split tone of the shadows */
    tone: Color3;
    toneAmount: number;
}

const hex = Color3.FromHexString;

const MOODS: Record<"day" | "dusk" | "night", Mood> = {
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
        night: 0,
        air: new Color3(0.95, 0.91, 0.82),
        airAmount: 0.34,
        bounce: new Color3(0.72, 0.84, 0.95),
        disc: new Color3(0.76, 0.63, 0.16),
        shaft: new Color3(1, 0.93, 0.74),
        shafts: 0.5,
        glowFrom: 1.02,
        glowTight: 0.45,
        glowWide: 0.5,
        polish: 0.05,
        tone: hex("#8089b6"),
        toneAmount: 0.28,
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
        night: 0.16,
        air: new Color3(0.98, 0.63, 0.46),
        airAmount: 0.36,
        bounce: new Color3(1, 0.62, 0.42),
        disc: new Color3(-0.43, 0.41, -1),
        shaft: new Color3(1, 0.62, 0.32),
        shafts: 0.85,
        glowFrom: 0.98,
        glowTight: 0.5,
        glowWide: 0.7,
        polish: 0.16,
        tone: hex("#7a6cb4"),
        toneAmount: 0.4,
    },
    night: {
        sun: new Color3(0.44, 0.44, 0.5),
        shadeSky: new Color3(0.22, 0.26, 0.5),
        shadeGround: new Color3(0.2, 0.15, 0.35),
        dot: new Color3(0.46, 0.47, 0.75),
        skyTop: hex("#070d3e"),
        skyHorizon: hex("#f69382"),
        skyBottom: hex("#293e78"),
        sunDisc: hex("#fff1c2"),
        fog: hex("#363771"),
        paper: hex("#fff6ec"),
        curve: 0.34,
        twilight: 1,
        night: 1,
        air: new Color3(0.17, 0.17, 0.44),
        airAmount: 0.62,
        bounce: new Color3(0.2, 0.18, 0.46),
        disc: new Color3(-1, 0.53, -0.17),
        shaft: new Color3(0.6, 0.66, 1),
        shafts: 0.3,
        glowFrom: 0.84,
        glowTight: 0.75,
        glowWide: 1,
        polish: 0.36,
        tone: hex("#5a62b8"),
        toneAmount: 0.5,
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
    /** How overcast (and wet) it is right now, 0..1, blending between moods like the light. */
    public rain = 0;
    private _rainFrom = 0;
    private _rainTo = 0;

    public get night(): number {
        return this._cur.night;
    }

    constructor(
        private readonly _scene: Scene,
        private readonly _sky: Sky,
        private readonly _print: () => PrintPass | null
    ) {}

    /** Blends to a mood over `seconds` (0 = cut), dry unless it is asked to rain. */
    public set(name: MoodName, seconds = 1.6, rain = false): void {
        this.current = name;
        this._rainFrom = this.rain;
        this._rainTo = rain ? 1 : 0;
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
        c.night = this._from.night + (this._to.night - this._from.night) * k;
        for (const key of LENS_KEYS) c[key] = this._from[key] + (this._to[key] - this._from[key]) * k;
        const wet = (this.rain = this._rainFrom + (this._rainTo - this._rainFrom) * k);
        Ground.wet = wet;
        this._sky.setCurve(c.curve, c.twilight, c.night);
        this._sky.setStorm(wet);
        this._scene.fogDensity = (0.0016 + 0.0013 * c.night) * (1 + 1.5 * wet);
        ToonLighting.night = c.night;
        ToonLighting.sun.copyFrom(c.sun);
        ToonLighting.sky.copyFrom(c.shadeSky);
        ToonLighting.ground.copyFrom(c.shadeGround);
        if (wet > 0) {
            // under cloud the sun is only a direction: most of the light comes from the whole sky
            const dim = 1 - c.night * 0.6;
            Color3.LerpToRef(ToonLighting.sun, Cloud.sun.multiplyToRef(ToonLighting.sun, Cloud.tmp), wet, ToonLighting.sun);
            ToonLighting.sky.r += Cloud.fill.r * wet * dim;
            ToonLighting.sky.g += Cloud.fill.g * wet * dim;
            ToonLighting.sky.b += Cloud.fill.b * wet * dim;
        }
        ToonLighting.dot.copyFrom(c.dot);
        this._sky.setPalette({ top: c.skyTop, horizon: c.skyHorizon, bottom: c.skyBottom });
        this._sky.material.setColor3("sunColor", c.sunDisc);
        this._scene.fogColor.copyFrom(c.fog);
        if (wet > 0) Color3.LerpToRef(c.fog, overcast(c, Cloud.tmp), wet * 0.85, this._scene.fogColor);
        const print = this._print();
        if (print) this.dress(print);
    }

    /** Sets a print pass up for the current light (also after post-processing is switched back on). */
    public dress(print: PrintPass): void {
        const c = this._cur;
        print.paperColor.copyFrom(c.paper);
        print.shadowTint.copyFrom(c.tone);
        print.toneShadows = c.toneAmount;
        print.glow.tight = c.glowTight;
        print.glow.wide = c.glowWide;
        const lens = print.lens;
        if (!lens) return;
        lens.airTint.copyFrom(c.air);
        lens.air = c.airAmount;
        lens.skyTint.copyFrom(c.bounce);
        lens.sunDir.set(c.disc.r, c.disc.g, c.disc.b).normalize();
        lens.shaftTint.copyFrom(c.shaft);
        lens.shafts = c.shafts;
        lens.threshold = c.glowFrom;
        lens.polish = c.polish;
        const wet = this.rain;
        lens.wetness = wet;
        lens.rain = wet;
        if (wet > 0) {
            // no sun, no shafts; the wet air closes in and the floor mirrors a grey sky
            lens.shafts *= 1 - wet;
            overcast(c, Cloud.tmp);
            Color3.LerpToRef(c.air, Cloud.tmp, wet * 0.8, lens.airTint);
            Color3.LerpToRef(c.bounce, Cloud.tmp, wet, lens.skyTint);
            lens.air = Math.min(0.8, c.airAmount + 0.2 * wet);
        }
    }
}

/** What cloud does to the light: the share of sun that gets through and the sky's extra fill. */
const Cloud = { sun: new Color3(0.5, 0.56, 0.66), fill: new Color3(0.1, 0.115, 0.1), tmp: new Color3() };

/** The colour of the cloud over a mood: silver by day, rose-grey at dusk, violet under the lamps. */
function overcast(m: Mood, out: Color3): Color3 {
    const { twilight: t, night: n } = m;
    const day = [0.66, 0.72, 0.78];
    const dusk = [0.74, 0.52, 0.52];
    const dark = [0.19, 0.18, 0.36];
    const at = (i: number) => (day[i] + (dusk[i] - day[i]) * t) * (1 - n) + dark[i] * n;
    return out.copyFromFloats(at(0), at(1), at(2));
}

const COLOR_KEYS = ["sun", "shadeSky", "shadeGround", "dot", "skyTop", "skyHorizon", "skyBottom", "sunDisc", "fog", "paper", "air", "bounce", "disc", "shaft", "tone"] as const;
const LENS_KEYS = ["airAmount", "shafts", "glowFrom", "glowTight", "glowWide", "polish", "toneAmount"] as const;

function cloneMood(m: Mood): Mood {
    const out = { ...m };
    for (const key of COLOR_KEYS) out[key] = m[key].clone();
    return out;
}
