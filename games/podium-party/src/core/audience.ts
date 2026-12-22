/**
 * The terraces. Distant voices form a constant, gently shifting bed. For reactions we
 * overdub small groups of individual fans on each side and a closer row of handclaps.
 */
import { gain, pan, type Venue } from "./acoustics";
import { sample } from "./sampleBank";
import type { Reaction } from "./samples";

export class Audience {
    private readonly _audience: GainNode;
    private readonly _tone: BiquadFilterNode;
    private readonly _water: GainNode;
    private readonly _shore: GainNode;
    private readonly _day: GainNode;
    private readonly _night: GainNode;
    private _rain: GainNode | null = null;
    private _lapping = false;
    private _hype = 0;
    private _level = 0;
    private _lull = 0;
    private _lastRoar = -1;
    private _lastChant = -1;
    private _call = false;

    constructor(private readonly _ctx: BaseAudioContext, private readonly _out: AudioNode, private readonly _noise: AudioBuffer) {
        this._audience = gain(_ctx, _out, 0);
        this._tone = _ctx.createBiquadFilter();
        this._tone.frequency.value = 1500;
        this._tone.connect(this._audience);
        this._water = gain(_ctx, this._audience, 0);
        this._shore = gain(_ctx, this._audience);
        this._day = gain(_ctx, this._shore, 0.42);
        this._night = gain(_ctx, this._shore, 0);
        // The two shore mics drift past one another. Animal calls and the ferry have
        // different periods, so they never mark the downbeat of the same wave.
        const loop = (key: "breakers" | "gulls" | "harbour", out: AudioNode, side: number, rate: number, start: number) => {
            const src = _ctx.createBufferSource();
            src.buffer = sample(_ctx, key);
            src.loop = true;
            src.playbackRate.value = rate;
            src.connect(pan(_ctx, out, side));
            src.start(0, start);
        };
        loop("breakers", this._shore, -0.76, 0.84, 0.02);
        loop("breakers", this._shore, 0.76, 1.04, 1.42);
        loop("gulls", this._day, -0.42, 1, 0);
        loop("harbour", this._night, 0.49, 0.97, 0.04);
        for (const side of [-1, 1]) {
            const mic = pan(_ctx, this._tone, side * 0.77);
            // The LFO moves the mic level ahead of the fader so a muted crowd stays silent.
            const distant = gain(_ctx, mic);
            const lfo = _ctx.createOscillator();
            lfo.frequency.value = side < 0 ? 0.16 : 0.21;
            const mod = _ctx.createGain();
            mod.gain.value = 0.21;
            lfo.connect(mod);
            mod.connect(distant.gain);
            lfo.start();
            for (const [hz, q, v] of [[201, 0.74, 0.7], [470, 2.6, 1], [940, 3.7, 0.96], [1630, 1.22, 0.48]]) {
                const band = _ctx.createBiquadFilter();
                band.type = "bandpass";
                band.frequency.value = hz * (1 + side * 0.069);
                band.Q.value = q;
                band.connect(gain(_ctx, distant, v));
                const src = _ctx.createBufferSource();
                src.buffer = _noise;
                src.loop = true;
                src.playbackRate.value = 0.83 + Math.random() * 0.25;
                src.connect(band);
                src.start(0, Math.random() * _noise.duration);
            }
        }
    }

    public setNight(value: number): void {
        const t = this._ctx.currentTime;
        this._day.gain.setTargetAtTime(0.42 * Math.cos(value * Math.PI / 2), t, 0.19);
        this._night.gain.setTargetAtTime(0.95 * Math.sin(value * Math.PI / 2), t, 0.21);
    }

    /**
     * Rain: a hiss close to the microphones and a low drumming off the roof, one of each per side.
     * The loops are only built the first time it rains, and sit beside the crowd's own fader.
     */
    public setRain(level: number): void {
        const ctx = this._ctx;
        if (!this._rain) {
            if (level <= 0) return;
            this._rain = gain(ctx, this._out, 0);
            for (const side of [-1, 1]) {
                const mic = pan(ctx, this._rain, side * 0.7);
                for (const [type, hz, q, v, rate] of [["highpass", 4200, 0.4, 0.34, 1.13], ["bandpass", 1450, 0.5, 0.42, 0.9], ["lowpass", 260, 0.7, 0.62, 0.71]] as const) {
                    const tone = ctx.createBiquadFilter();
                    tone.type = type;
                    tone.frequency.value = hz * (1 + side * 0.05);
                    tone.Q.value = q;
                    tone.connect(gain(ctx, mic, v));
                    const src = ctx.createBufferSource();
                    src.buffer = this._noise;
                    src.loop = true;
                    src.playbackRate.value = rate + side * 0.03;
                    src.connect(tone);
                    src.start(0, Math.random() * this._noise.duration);
                }
            }
        }
        this._rain.gain.setTargetAtTime(level * 0.062, ctx.currentTime, 0.3);
    }

    public venue(venue: Venue): void {
        this._shore.gain.setTargetAtTime(venue === "pool" ? 0.09 : 1, this._ctx.currentTime, 0.17);
        if (venue === "pool" && !this._lapping) {
            const buffer = sample(this._ctx, "poolside");
            for (const side of [-1, 1]) {
                const water = this._ctx.createBufferSource();
                water.buffer = buffer;
                water.loop = true;
                water.playbackRate.value = side < 0 ? 0.87 : 1.03;
                water.connect(pan(this._ctx, this._water, side * 0.58));
                water.start(0, side < 0 ? 2.8 : 0);
            }
            this._lapping = true;
        }
        this._water.gain.setTargetAtTime(venue === "pool" ? 0.68 : 0, this._ctx.currentTime, 0.21);
    }

    public set(level: number, ramp: number): void {
        this._level = level;
        this._lull = 0;
        this._update(this._ctx.currentTime, ramp);
    }

    public hype(value: number): void {
        const k = Math.round(value * 10) * 0.1;
        if (k === this._hype) return;
        this._hype = k;
        this._update(this._ctx.currentTime, 0.27);
    }

    public lull(depth: number, at: number): void {
        this._lull = depth;
        this._update(at, depth > 0 ? 0.085 : 0.053);
    }

    private _update(at: number, ramp: number): void {
        const level = this._level * (1 + 0.5 * this._hype);
        const v = level > 0 ? (0.029 + level * 0.135) * (1 - this._lull) : 0;
        this._audience.gain.setTargetAtTime(v, at, ramp);
        this._tone.frequency.setTargetAtTime(1130 + 1980 * level - 380 * this._lull, at, ramp);
    }

    public react(kind: Reaction, dur: number, level: number): void {
        const ctx = this._ctx;
        const t = ctx.currentTime;
        // The five-band clap is a call and response across the stadium.
        // A second player can bank at the same time, but the crowd only sings once.
        if (kind === "clap" && dur < 0.4 && this._hype >= 0.9 && t - this._lastChant > 0.52) {
            this._lastChant = t;
            this._call = !this._call;
            const src = ctx.createBufferSource();
            src.buffer = sample(ctx, "chant");
            src.playbackRate.value = this._call ? 1.03 : 0.88;
            src.connect(gain(ctx, pan(ctx, this._out, this._call ? -0.42 : 0.42), 0.17));
            src.start(t);
        }
        if (kind !== "clap") {
            // Multiple lanes may cross the line on the same frame.
            if (t - this._lastRoar < 0.15) return;
            this._lastRoar = t;
        }
        const buffer = sample(ctx, kind);
        const peak = level * (kind === "clap" ? 0.15 : 0.21);
        for (const side of [-1, 1]) {
            const start = t + (side > 0 ? 0.041 : 0);
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.playbackRate.value = (side < 0 ? 0.92 : 1.04) + Math.random() * 0.06;
            src.loop = kind === "clap";
            const g = gain(ctx, pan(ctx, this._out, 0.72 * side));
            src.connect(g);
            g.gain.setValueAtTime(0, start);
            g.gain.linearRampToValueAtTime(peak, start + Math.min(dur * 0.25, kind === "clap" ? 0.016 : 0.13));
            g.gain.setValueAtTime(peak, start + dur * 0.42);
            g.gain.linearRampToValueAtTime(0, start + dur);
            src.start(start, src.loop ? Math.random() * buffer.duration : 0);
            src.stop(start + dur);
        }
    }
}
