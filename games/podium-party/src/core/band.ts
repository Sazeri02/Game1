/**
 * The house band of the Games broadcast: a synthesised 1970s sports-TV band (funk bass, drum
 * machine, clavinet chops, Leslie organ, brass stabs and a solo line), generated in code. It plays a
 * different vamp for every event and layers in or out with an `intensity` value (0..1) driven by the
 * crowd's hype, so a quiet archery end is a shaker and an organ and a SHOWTIME sprint is the whole
 * section. Nothing is a recording.
 *
 * The engine only needs a BaseAudioContext and an output node, so it also runs in an
 * OfflineAudioContext (see tools/render-band.mjs) to be inspected without speakers.
 */

export type ThemeName = "sprint" | "hurdles" | "longJump" | "javelin" | "swim" | "hammer" | "dive" | "archery" | "highlights";

type Quality = "m7" | "7" | "maj7" | "m9" | "9" | "sus";
const QUALITY: Record<Quality, number[]> = { m7: [0, 3, 7, 10], "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], m9: [0, 3, 7, 10, 14], "9": [0, 4, 7, 10, 14], sus: [0, 5, 7, 10] };

interface Theme {
    bpm: number;
    /** 0..0.35: how late the off-beat sixteenths land */
    swing: number;
    /** tonic as a midi note (the bass plays two octaves below) */
    root: number;
    /** one chord per bar: [semitones above the tonic, quality] */
    prog: [number, Quality][];
    /** scale for the solo line, semitones above the tonic */
    scale: number[];
    /** intensity with no hype at all, and how far hype can lift it */
    base: number;
    lift: number;
    kick: number[];
    snare: number[];
    bass: number[][];
    clav: number[];
    brass: number[];
    seed: number;
}

const THEMES: Record<ThemeName, Theme> = {
    // tight, forward, a sprint start: Dm7 - G9 - Dm7 - A7
    sprint: {
        bpm: 118,
        swing: 0.12,
        root: 50,
        prog: [[0, "m7"], [5, "9"], [0, "m7"], [7, "7"]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        base: 0.45,
        lift: 0.5,
        kick: [0, 6, 10],
        snare: [4, 12],
        bass: [[0, 3, 6, 8, 10, 14], [0, 2, 6, 7, 10, 12, 15], [0, 6, 8, 11, 14]],
        clav: [2, 3, 6, 10, 11, 14],
        brass: [0, 6, 10],
        seed: 11,
    },
    // a little busier and brighter
    hurdles: {
        bpm: 126,
        swing: 0.08,
        root: 55,
        prog: [[0, "m7"], [0, "m7"], [3, "maj7"], [5, "9"]],
        scale: [0, 2, 3, 5, 7, 10, 12],
        base: 0.5,
        lift: 0.45,
        kick: [0, 3, 8, 11],
        snare: [4, 12],
        bass: [[0, 2, 4, 8, 10, 12, 14], [0, 3, 7, 8, 11, 14], [0, 4, 6, 8, 12, 15]],
        clav: [1, 3, 5, 9, 11, 13],
        brass: [0, 3, 8],
        seed: 23,
    },
    // sunny: major sevenths, an easy glide
    longJump: {
        bpm: 108,
        swing: 0.16,
        root: 53,
        prog: [[0, "maj7"], [2, "m7"], [4, "m7"], [7, "9"]],
        scale: [0, 2, 4, 7, 9, 12, 14],
        base: 0.4,
        lift: 0.5,
        kick: [0, 7, 10],
        snare: [4, 12],
        bass: [[0, 3, 6, 10, 12], [0, 4, 7, 10, 14], [0, 6, 8, 12, 15]],
        clav: [2, 5, 6, 10, 13],
        brass: [0, 7, 10],
        seed: 37,
    },
    // a long breath before a long throw
    javelin: {
        bpm: 104,
        swing: 0.14,
        root: 57,
        prog: [[0, "m9"], [5, "7"], [3, "maj7"], [7, "sus"]],
        scale: [0, 3, 5, 7, 10, 12, 14],
        base: 0.35,
        lift: 0.55,
        kick: [0, 10],
        snare: [4, 12],
        bass: [[0, 6, 10], [0, 3, 6, 10, 14], [0, 7, 8, 12]],
        clav: [3, 6, 11, 14],
        brass: [0, 10, 14],
        seed: 41,
    },
    // water: slow, floaty, a lazy bossa pulse
    swim: {
        bpm: 96,
        swing: 0.2,
        root: 51,
        prog: [[0, "maj7"], [5, "maj7"], [2, "m7"], [7, "9"]],
        scale: [0, 2, 4, 7, 9, 11, 14],
        base: 0.4,
        lift: 0.45,
        kick: [0, 7, 8],
        snare: [4, 12],
        bass: [[0, 6, 8, 14], [0, 3, 8, 10, 14], [0, 7, 8, 12]],
        clav: [3, 6, 10, 13],
        brass: [0, 6, 14],
        seed: 53,
    },
    // heavy and circular
    hammer: {
        bpm: 100,
        swing: 0.06,
        root: 48,
        prog: [[0, "m7"], [0, "m7"], [8, "maj7"], [7, "7"]],
        scale: [0, 3, 5, 6, 7, 10, 12],
        base: 0.4,
        lift: 0.5,
        kick: [0, 3, 8, 10],
        snare: [4, 12, 15],
        bass: [[0, 2, 3, 8, 10], [0, 3, 6, 8, 11, 14], [0, 8, 10, 12]],
        clav: [2, 6, 10, 14],
        brass: [0, 3, 8],
        seed: 67,
    },
    // suspense on the tower: suspended chords, space
    dive: {
        bpm: 88,
        swing: 0.1,
        root: 46,
        prog: [[0, "sus"], [5, "m7"], [0, "sus"], [3, "maj7"]],
        scale: [0, 2, 5, 7, 10, 12, 14],
        base: 0.25,
        lift: 0.6,
        kick: [0, 10],
        snare: [8],
        bass: [[0, 10], [0, 7, 12], [0, 6, 14]],
        clav: [6, 14],
        brass: [0, 8],
        seed: 79,
    },
    // hold your breath: barely a band at all until the crowd gets going
    archery: {
        bpm: 80,
        swing: 0.1,
        root: 52,
        prog: [[0, "m7"], [5, "sus"], [0, "m7"], [7, "sus"]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        base: 0.16,
        lift: 0.6,
        kick: [0, 10],
        snare: [12],
        bass: [[0, 10], [0, 8], [0, 6, 14]],
        clav: [6, 14],
        brass: [0, 8],
        seed: 83,
    },
    // the end-of-Games reel: all in
    highlights: {
        bpm: 122,
        swing: 0.12,
        root: 50,
        prog: [[0, "m7"], [5, "9"], [3, "maj7"], [7, "7"]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        base: 0.8,
        lift: 0.2,
        kick: [0, 3, 6, 10],
        snare: [4, 12],
        bass: [[0, 3, 6, 8, 10, 14], [0, 2, 6, 7, 10, 12, 15]],
        clav: [2, 3, 6, 10, 11, 14],
        brass: [0, 6, 10],
        seed: 97,
    },
};

const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
/** 0 below a, 1 above b */
const ramp = (x: number, a: number, b: number): number => clamp01((x - a) / (b - a));

function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export class Band {
    /** the level the band is easing towards (0..1); the hype sets it */
    public target = 0.5;
    /** the level the band is playing at now */
    public level = 0.5;
    private _theme: Theme | null = null;
    private _name: ThemeName | null = null;
    private _step = 0;
    private _next = 0;
    private _bus: GainNode;
    private _delay: DelayNode;
    private _noise: AudioBuffer;
    private _rand: () => number = rng(1);
    private _phrase: { step: number; deg: number; len: number }[] = [];
    private _hushUntil = 0;

    constructor(
        private readonly _ctx: BaseAudioContext,
        out: AudioNode
    ) {
        this._bus = _ctx.createGain();
        this._bus.connect(out);
        // a dotted-eighth slapback, shared by brass, solo and clav
        this._delay = _ctx.createDelay(1);
        const fb = _ctx.createGain();
        fb.gain.value = 0.3;
        const lp = _ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 2400;
        this._delay.connect(lp);
        lp.connect(fb);
        fb.connect(this._delay);
        const wet = _ctx.createGain();
        wet.gain.value = 0.5;
        lp.connect(wet);
        wet.connect(this._bus);
        const len = _ctx.sampleRate * 2;
        this._noise = _ctx.createBuffer(1, len, _ctx.sampleRate);
        const d = this._noise.getChannelData(0);
        const r = rng(5);
        for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
    }

    public get name(): ThemeName | null {
        return this._name;
    }

    public start(name: ThemeName, t0: number): void {
        this.stop(0.05);
        const th = THEMES[name];
        this._name = name;
        this._theme = th;
        this._rand = rng(th.seed);
        this._step = 0;
        this._next = t0;
        this.target = this.level = th.base;
        this._delay.delayTime.value = (60 / th.bpm) * 0.75;
        this._phrase = [];
        this._bus.gain.cancelScheduledValues(t0);
        this._bus.gain.setValueAtTime(0.0001, t0);
        this._bus.gain.exponentialRampToValueAtTime(1, t0 + 0.4);
    }

    public stop(fade = 0.5): void {
        if (!this._theme) return;
        const t = this._ctx.currentTime;
        this._bus.gain.cancelScheduledValues(t);
        this._bus.gain.setValueAtTime(Math.max(0.0001, this._bus.gain.value), t);
        this._bus.gain.exponentialRampToValueAtTime(0.0001, t + fade);
        this._theme = null;
        this._name = null;
    }

    /** The crowd: hype 0..1 maps onto the theme's range. */
    public setHype(h: number, showtime = false): void {
        const th = this._theme;
        if (!th) return;
        this.target = clamp01(th.base + th.lift * h + (showtime ? 0.2 : 0));
    }

    /** Pull everything but the rhythm section back for a moment (an archer at full draw). */
    public hush(seconds: number): void {
        this._hushUntil = this._ctx.currentTime + seconds;
    }

    /** A brass hit and a crash, now: the band reacts to a moment. */
    public hit(): void {
        const th = this._theme;
        if (!th) return;
        const t = this._ctx.currentTime + 0.01;
        const chord = th.prog[Math.floor(this._step / 16) % th.prog.length];
        this._brass(th, chord, t, 0.5, 0.9, false);
        this._crash(t);
        this._kick(t, 1);
    }

    /** Schedule the music up to `until` (call from a timer; the lookahead is up to the caller). */
    public schedule(until: number): void {
        const th = this._theme;
        if (!th) return;
        const sd = 60 / th.bpm / 4;
        if (this._next < this._ctx.currentTime - 0.2 && this._ctx instanceof AudioContext) this._next = this._ctx.currentTime + 0.05;
        while (this._next < until) {
            this._play(th, this._step, this._next, sd);
            this._step++;
            this._next += sd;
        }
    }

    // ------------------------------------------------------------------ the arrangement
    private _play(th: Theme, st: number, t0: number, sd: number): void {
        const bar = Math.floor(st / 16);
        const s = st % 16;
        const chord = th.prog[bar % th.prog.length];
        // ease the level towards the target a little every sixteenth
        this.level += (this.target - this.level) * 0.06;
        const hushed = t0 < this._hushUntil;
        const I = hushed ? Math.min(this.level, 0.3) : this.level;
        const swing = s % 2 === 1 ? sd * th.swing : 0;
        // a human drummer is a few milliseconds off
        const t = Math.max(this._ctx.currentTime, t0 + swing + (this._rand() - 0.5) * 0.008);
        const r = this._rand;

        // ---- rhythm section
        if (s === 0) this._organChord(th, chord, t0, sd * 16);
        const kickV = ramp(I, 0.1, 0.28);
        if (kickV > 0.05 && th.kick.includes(s)) this._kick(t, kickV);
        else if (kickV > 0.5 && (s === 14 || s === 3) && r() < 0.18) this._kick(t, kickV * 0.7);
        const snareV = ramp(I, 0.22, 0.4);
        if (snareV > 0.05) {
            if (th.snare.includes(s)) this._snare(t, snareV, 1);
            else if (I > 0.55 && (s === 7 || s === 9 || s === 15) && r() < 0.35) this._snare(t, snareV * 0.28, 0.6);
        }
        // hats: always, busier as the level lifts
        const hatV = 0.35 + 0.65 * ramp(I, 0, 0.6);
        if (s % 2 === 0) this._hat(t, (s % 4 === 0 ? 0.8 : 0.55) * hatV, false);
        else if (I > 0.35 || r() < 0.5) this._hat(t, 0.28 * hatV, false);
        if (s === 14 && I > 0.4) this._hat(t, 0.6 * hatV, true);
        // shaker underneath
        this._shaker(t, 0.5 + (s % 4 === 0 ? 0.3 : 0));

        // ---- bass
        const tmpl = th.bass[(bar * 7 + Math.floor(bar / 2)) % th.bass.length];
        if (tmpl.includes(s)) {
            const rootN = th.root + chord[0] - 24;
            const q = QUALITY[chord[1]];
            const pick = s === 0 ? 0 : tmpl.indexOf(s) % 3 === 2 ? q[2] : tmpl.indexOf(s) % 3 === 1 ? 12 : r() < 0.3 ? q[3] : 0;
            this._bass(rootN + pick, t, sd * (s === 0 ? 2.4 : 1.2), 0.9);
        }

        // ---- clavinet chops
        const clavV = ramp(I, 0.28, 0.5);
        if (clavV > 0.05 && th.clav.includes(s)) {
            const q = QUALITY[chord[1]];
            const notes = [th.root + chord[0] + 12 + q[1], th.root + chord[0] + 12 + q[2], th.root + chord[0] + 24 + q[0]];
            for (const n of notes) this._clav(n, t, clavV * (s % 4 === 3 ? 0.7 : 1));
        }

        // ---- brass section
        const brassV = ramp(I, 0.52, 0.7) * (hushed ? 0.3 : 1);
        if (brassV > 0.05 && th.brass.includes(s) && (bar % 2 === 0 || s !== 0)) {
            this._brass(th, chord, t, sd * (s === 0 ? 2.2 : 1.1), brassV, bar % 4 === 3 && s === 10);
        }

        // ---- the solo line
        const leadV = ramp(I, 0.7, 0.86) * (hushed ? 0 : 1);
        if (leadV > 0.05) {
            if (s === 0 && bar % 2 === 0) this._newPhrase(th, chord);
            for (const n of this._phrase) {
                if (n.step === s + (bar % 2) * 16) this._lead(th.root + 12 + th.scale[n.deg % th.scale.length] + Math.floor(n.deg / th.scale.length) * 12, t, sd * n.len, leadV);
            }
        }

        // ---- fills, crash, claps
        if (I > 0.5 && bar % 4 === 3 && s >= 12) this._snare(t, 0.5 + 0.12 * (s - 12), 0.8);
        if (I > 0.5 && bar % 4 === 0 && s === 0 && bar > 0) this._crash(t);
        if (I > 0.8 && (s === 4 || s === 12)) this._clap(t, 0.5);
        if (I > 0.8 && s % 4 === 2) this._tambourine(t, 0.5);
    }

    private _newPhrase(th: Theme, chord: [number, Quality]): void {
        const r = this._rand;
        const rhythms = [
            [0, 3, 6, 10],
            [0, 4, 7, 8, 12],
            [2, 5, 8, 11, 14],
            [0, 6, 8, 10, 16, 22, 24],
            [3, 6, 11, 14, 19, 22, 27],
        ];
        const base = rhythms[Math.floor(r() * rhythms.length)];
        const q = QUALITY[chord[1]];
        this._phrase = [];
        let deg = 3 + Math.floor(r() * 3);
        for (const step of base) {
            deg = Math.max(0, Math.min(10, deg + [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)]));
            // land on a chord tone when the note falls on a strong beat
            if (step % 4 === 0) {
                const tone = q[Math.floor(r() * 3) + 1] % 12;
                const idx = th.scale.findIndex((v) => v % 12 === (tone + chord[0]) % 12);
                if (idx >= 0) deg = idx + (deg >= th.scale.length ? th.scale.length : 0);
            }
            this._phrase.push({ step, deg, len: step % 4 === 0 ? 3 : 1.6 });
        }
    }

    // ------------------------------------------------------------------ instruments
    private _env(g: GainNode, t: number, a: number, peak: number, dur: number, release = 0.05, sustain = 0.6): void {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + a);
        g.gain.linearRampToValueAtTime(peak * sustain, t + Math.min(dur, a + 0.12));
        g.gain.setValueAtTime(peak * sustain, t + dur);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + release);
    }

    private _noiseSrc(t: number, dur: number): AudioBufferSourceNode {
        const s = this._ctx.createBufferSource();
        s.buffer = this._noise;
        s.loop = true;
        s.start(t, Math.random() * 1.5);
        s.stop(t + dur);
        return s;
    }

    private _kick(t: number, v: number): void {
        const ctx = this._ctx;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.55 * v, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        o.connect(g);
        g.connect(this._bus);
        o.start(t);
        o.stop(t + 0.3);
        this._click(t, 0.08 * v);
    }

    private _click(t: number, v: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.02);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 3000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
    }

    private _snare(t: number, v: number, tone: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.25);
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 1900;
        f.Q.value = 0.7;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.38 * v, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
        const o = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(210, t);
        o.frequency.exponentialRampToValueAtTime(130, t + 0.08);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(0.28 * v * tone, t + 0.002);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        o.connect(og);
        og.connect(this._bus);
        o.start(t);
        o.stop(t + 0.12);
    }

    private _hat(t: number, v: number, open: boolean): void {
        const ctx = this._ctx;
        const dur = open ? 0.2 : 0.045;
        const n = this._noiseSrc(t, dur + 0.02);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 7500;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.13 * v, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
    }

    private _shaker(t: number, v: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.06);
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 5200;
        f.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.045 * v, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
    }

    private _clap(t: number, v: number): void {
        const ctx = this._ctx;
        for (let i = 0; i < 3; i++) {
            const tt = t + i * 0.011;
            const n = this._noiseSrc(tt, 0.2);
            const f = ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = 1300;
            f.Q.value = 1.1;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, tt);
            g.gain.linearRampToValueAtTime(0.2 * v, tt + 0.002);
            g.gain.exponentialRampToValueAtTime(0.001, tt + (i === 2 ? 0.14 : 0.03));
            n.connect(f);
            f.connect(g);
            g.connect(this._bus);
        }
    }

    private _tambourine(t: number, v: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.12);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 9000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.1 * v, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
    }

    private _crash(t: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 1.4);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 5000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
    }

    private _bass(note: number, t: number, dur: number, v: number): void {
        const ctx = this._ctx;
        const f0 = midi(note);
        const saw = ctx.createOscillator();
        const sub = ctx.createOscillator();
        saw.type = "sawtooth";
        sub.type = "sine";
        saw.frequency.value = f0;
        sub.frequency.value = f0;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.Q.value = 5;
        lp.frequency.setValueAtTime(1100, t);
        lp.frequency.exponentialRampToValueAtTime(260, t + 0.14);
        const g = ctx.createGain();
        this._env(g, t, 0.004, 0.26 * v, dur * 0.8, 0.04, 0.7);
        saw.connect(lp);
        lp.connect(g);
        const sg = ctx.createGain();
        sg.gain.value = 0.7;
        sub.connect(sg);
        sg.connect(g);
        g.connect(this._bus);
        saw.start(t);
        sub.start(t);
        saw.stop(t + dur + 0.1);
        sub.stop(t + dur + 0.1);
    }

    private _clav(note: number, t: number, v: number): void {
        const ctx = this._ctx;
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = midi(note);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 2200;
        bp.Q.value = 3;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.09 * v, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        o.connect(bp);
        bp.connect(g);
        g.connect(this._bus);
        const send = ctx.createGain();
        send.gain.value = 0.35;
        g.connect(send);
        send.connect(this._delay);
        o.start(t);
        o.stop(t + 0.1);
    }

    private _organChord(th: Theme, chord: [number, Quality], t: number, dur: number): void {
        const ctx = this._ctx;
        const q = QUALITY[chord[1]];
        const out = ctx.createGain();
        const level = 0.5 - 0.25 * ramp(this.level, 0.5, 1);
        out.gain.setValueAtTime(0.0001, t);
        out.gain.linearRampToValueAtTime(level, t + 0.03);
        out.gain.setValueAtTime(level, t + dur - 0.05);
        out.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
        // the Leslie: a slow tremolo
        const trem = ctx.createGain();
        trem.gain.value = 0.8;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 5.8;
        const lfoG = ctx.createGain();
        lfoG.gain.value = 0.2;
        lfo.connect(lfoG);
        lfoG.connect(trem.gain);
        lfo.start(t);
        lfo.stop(t + dur + 0.1);
        trem.connect(out);
        out.connect(this._bus);
        for (const iv of q.slice(0, 4)) {
            const n = th.root + chord[0] + 12 + iv;
            for (const [mult, type, vol] of [[1, "sine", 0.03], [2, "sine", 0.015], [0.5, "triangle", 0.012]] as [number, OscillatorType, number][]) {
                const o = ctx.createOscillator();
                o.type = type;
                o.frequency.value = midi(n) * mult;
                const g = ctx.createGain();
                g.gain.value = vol;
                o.connect(g);
                g.connect(trem);
                o.start(t);
                o.stop(t + dur + 0.1);
            }
        }
    }

    private _brass(th: Theme, chord: [number, Quality], t: number, dur: number, v: number, fall: boolean): void {
        const ctx = this._ctx;
        const q = QUALITY[chord[1]];
        const g = ctx.createGain();
        this._env(g, t, 0.018, 0.11 * v, dur, 0.07, 0.65);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.Q.value = 1.4;
        lp.frequency.setValueAtTime(500, t);
        lp.frequency.exponentialRampToValueAtTime(2600, t + 0.05);
        lp.frequency.exponentialRampToValueAtTime(1300, t + 0.2);
        lp.connect(g);
        g.connect(this._bus);
        const send = ctx.createGain();
        send.gain.value = 0.25;
        g.connect(send);
        send.connect(this._delay);
        const tones = [q[1], q[2], q[3], 12 + q[0]];
        for (const iv of tones) {
            const n = th.root + chord[0] + 12 + iv;
            for (const det of [-7, 0, 7]) {
                const o = ctx.createOscillator();
                o.type = "sawtooth";
                o.frequency.setValueAtTime(midi(n), t);
                if (fall) o.frequency.exponentialRampToValueAtTime(midi(n - 3), t + dur + 0.06);
                o.detune.value = det;
                o.connect(lp);
                o.start(t);
                o.stop(t + dur + 0.12);
            }
        }
    }

    private _lead(note: number, t: number, dur: number, v: number): void {
        const ctx = this._ctx;
        const a = ctx.createOscillator();
        const b = ctx.createOscillator();
        a.type = "sawtooth";
        b.type = "square";
        a.frequency.value = midi(note);
        b.frequency.value = midi(note);
        b.detune.value = 6;
        const vib = ctx.createOscillator();
        vib.frequency.value = 5.2;
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(0, t);
        vg.gain.linearRampToValueAtTime(8, t + dur * 0.8);
        vib.connect(vg);
        vg.connect(a.detune);
        vg.connect(b.detune);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 2300;
        lp.Q.value = 2;
        const g = ctx.createGain();
        this._env(g, t, 0.02, 0.075 * v, dur, 0.08, 0.8);
        a.connect(lp);
        b.connect(lp);
        lp.connect(g);
        g.connect(this._bus);
        const send = ctx.createGain();
        send.gain.value = 0.35;
        g.connect(send);
        send.connect(this._delay);
        for (const o of [a, b, vib]) {
            o.start(t);
            o.stop(t + dur + 0.15);
        }
    }
}
