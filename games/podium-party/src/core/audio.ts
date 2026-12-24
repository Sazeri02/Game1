/**
 * Procedural audio. No sound files: every effect and the music are synthesised with WebAudio,
 * which keeps the game self-contained.
 */
import { seatColumn } from "../ui/tone";
import { BroadcastMix, gain, pan, type Venue } from "./acoustics";
import { Audience } from "./audience";
import { Band, type Request, type SongName, type ThemeName } from "./band";
import { Foley } from "./foley";
import { SUNSET_BPM, SUNSET_MELODY } from "./sunset";
import { prepareSamples, sample } from "./sampleBank";
import { buildMaster, type MasterBus } from "./master";
import { t } from "../text/t";

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** See `comic`. */
export type ComicNoise = "slideDown" | "slideUp" | "boing" | "splat" | "bonk" | "wobble" | "birds" | "clatter";

/** Writing with a syllable to a letter, and no gaps between the words. */
const EAST = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const CYRILLIC = "аяэеёиыоую";
/** A sentence as the booth mumbles it: words with their vowels in plain letters, in whatever language it is printed. */
export function spoken(text: string): string[] {
    const low = text.toLowerCase();
    const words = EAST.test(low) && !/[\uac00-\ud7af]/.test(low)
        // (three at a time, or up to the next stop)
        ? (low.match(/[^\s、。，！？…「」『』“”：；]{1,3}[、。，！？…：；]*/gu) ?? []).map((w) => w.replace(/[、，]$/, ",").replace(/。$/, ".").replace(/！$/, "!").replace(/？$/, "?"))
        : low.split(/\s+/).filter(Boolean).map((w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/[а-яё]/g, (c) => { const at = CYRILLIC.indexOf(c); return at < 0 ? c : "aaeeeiiouu"[at]; }));
    return words.slice(0, 14);
}

/** Sounds that tell a player something. Each has a line on screen for whoever cannot hear it. */
export type SoundCue = "gun" | "horn" | "whistle" | "marker" | "hush" | "drums" | "cheer" | "applause" | "groan" | "chant" | "rattle";

export class AudioSystem {
    // Voice groups, grain clusters and the room responses can be printed while the game loads.
    private readonly _samples = prepareSamples();
    private _ctx: BaseAudioContext | null = null;
    /** Rendering offline (tools/loudness.mjs): every sound plays, there is no "running" state. */
    private _offline = false;
    private _bus!: MasterBus;
    private _mix!: BroadcastMix;
    private _foley!: Foley;
    private readonly _feet = [0, 0, 0, 0, 0];
    /** How many are playing: each one's own noises come from where their column of the screen is. */
    public players = 1;
    private _side(seat: number | undefined): number {
        return (seatColumn(this.players, seat) - 50) / 62;
    }

    private _venue: Venue = "stadium";
    private _night = 0;
    private _inReplay = false;
    private _pickedAt = -1;
    private _ui!: GainNode;
    /** The commentators' own fader (the mix rides the one after it). */
    private _booth!: GainNode;
    private _sfx!: GainNode;
    private _music!: GainNode;
    private _crowdBus!: GainNode;
    private _noise!: AudioBuffer;
    private _audience?: Audience;
    private _crowdLevel = 0;
    private _rain = 0;
    private _song: SongName | null = null;
    private _band: Band | null = null;
    private _bandTimer: number | null = null;
    private _bandWant: ThemeName | null = null;
    public volumes = { master: 1, music: 0.55, sfx: 0.9, crowd: 0.9, booth: 0.9, mono: false };
    /** Told about every sound that carries meaning, so that it can be written on screen as well. */
    public onCue: ((cue: SoundCue) => void) | null = null;
    /** Seconds to play rhythm cues early, on top of what the browser says the output takes. */
    public lead = 0;

    /** Must be called from a user gesture before anything plays. */
    public unlock(): void {
        if (this._ctx) {
            if (!this._offline && this._ctx.state === "suspended") void (this._ctx as AudioContext).resume();
            return;
        }
        const Ctx = window.AudioContext ?? (window as any).webkitAudioContext;
        if (!Ctx) return;
        this._attach(new Ctx({ latencyHint: "interactive" }) as AudioContext);
    }

    /**
     * Renders the game's real mix into an OfflineAudioContext (tools/loudness.mjs measures it).
     * Resolves once the master limiter is in the chain.
     */
    public async attachOffline(ctx: OfflineAudioContext): Promise<void> {
        await this._samples;
        this._offline = true;
        this._attach(ctx);
        await this._bus.ready;
    }

    private _attach(ctx: BaseAudioContext): void {
        this._ctx = ctx;
        // buses -> trim -> glue compressor -> brickwall limiter -> master volume (see master.ts)
        this._bus = buildMaster(ctx);
        this._mix = new BroadcastMix(ctx, this._bus.input, this._venue);
        this._sfx = this._mix.sport;
        this._foley = new Foley(ctx, this._sfx);
        this._ui = gain(ctx, this._mix.sfx);
        this._booth = gain(ctx, this._mix.booth);
        this._music = this._mix.band;
        this._crowdBus = this._mix.crowd;
        this.applyVolumes();
        this._noise = sample(ctx, "noise");
        this._audience = new Audience(ctx, this._crowdBus, this._noise);
        this._audience.venue(this._venue);
        this._audience.setNight(this._night);
        this._audience.setRain(this._rain);
        this.setCrowd(this._crowdLevel);
        if (this._song || this._bandWant) this._score();
    }

    /** Everything that is heard, to be recorded: as loud as it is in the room, or (full) as loud as it was mixed. */
    public tap(full = false): { stream: MediaStream; off: () => void } | null {
        if (!this._ctx || this._offline) return null;
        const to = (this._ctx as AudioContext).createMediaStreamDestination();
        const from = full ? this._bus.out : this._bus.volume;
        from.connect(to);
        return { stream: to.stream, off: () => from.disconnect(to) };
    }

    /** The band engine (tools drive it directly offline). */
    public get band(): Band | null {
        if (!this._band && this._ctx) this._band = new Band(this._ctx, this._music, this._noise);
        return this._band;
    }

    public applyVolumes(): void {
        if (!this._ctx) return;
        const at = this.t;
        const set = (fader: GainNode, level: number) => {
            const v = Math.min(1, Math.max(0, level));
            if (at === 0) fader.gain.value = v;
            else {
                fader.gain.cancelScheduledValues(at);
                fader.gain.setTargetAtTime(v, at, 0.006);
                fader.gain.setValueAtTime(v, at + 0.05);
            }
        };
        set(this._bus.volume, this.volumes.master);
        set(this._ui, this.volumes.sfx);
        set(this._mix.sport, this.volumes.sfx);
        set(this._booth, this.volumes.booth);
        set(this._mix.music, this.volumes.music * 0.8);
        set(this._crowdBus, this.volumes.crowd * 0.8);
        // one ear is enough: both channels are folded together before the last fader
        this._bus.volume.channelCount = this.volumes.mono ? 1 : 2;
        this._bus.volume.channelCountMode = "explicit";
    }

    public setVenue(venue: Venue): void {
        this._venue = venue;
        this._mix?.setVenue(venue);
        this._audience?.venue(venue);
    }

    /** Follow the sun without restarting a loop or losing the current bar. */
    public setNight(value: number): void {
        const night = Math.round(Math.min(1, Math.max(0, value)) * 64) / 64;
        if (this._night === night) return;
        this._night = night;
        this._audience?.setNight(night);
        this._band?.setNight(night);
    }

    /** The circuit borrows the title's opening intervals. The cue stays on the
     * effects fader so a player can turn off the music and still hear the result. */
    public circuitCue(kind: "pick" | "win" | "miss" | "final"): void {
        if (!this.ok || !this.volumes.sfx) return;
        // The circuit hand-off starts the menu at the same instant. Double its
        // opening phrase exactly so the two trumpets play together.
        const finale = kind === "final";
        const menuStart = this._song === "menu" ? this._band?.firstBeat ?? 0 : 0;
        const t = finale ? Math.max(this.t, menuStart) : this.t;
        const f = this._foley;
        if (kind === "pick") {
            this._pickedAt = t;
            f.play("switch", 0.13, t, 1.06, 0, this._ui);
            f.play("guitar", 0.17, t, 2, -0.21, this._ui, 0.12);
            f.play("glass", 0.105, t + 0.053, 2 ** (7 / 12), 0.22, this._ui, 0.18);
            return;
        }
        this._mix.duck(finale ? 0.59 : 0.29, finale ? 2.04 : 0.31);
        if (kind === "miss") {
            f.play("conga", 0.23, t, 0.9, 0, this._ui);
            f.play("guitar", 0.21, t, 1.5, 0.18, this._ui, 0.104);
            f.play("guitar", 0.18, t + 0.122, 1, -0.12, this._ui, 0.28);
            this._tone(292, 0.25, "triangle", 0.075, this._ui, t + 0.106, 148);
            return;
        }
        const line = finale ? [...SUNSET_MELODY[0].map((n) => n[1]), 12] : [0, 7, 12];
        const offsets = finale ? [...SUNSET_MELODY[0].map((n) => n[0]), 16].map((step) => step * 15 / SUNSET_BPM) : [0, 0.08, 0.2];
        line.forEach((semitones, i) => {
            const at = t + offsets[i];
            const rate = 2 ** (semitones / 12);
            const hold = i === line.length - 1 ? 0.53 : offsets[i + 1] - offsets[i] - 0.026;
            f.play("glass", 0.13, at, rate, i % 2 ? 0.27 : -0.27, this._ui, hold + 0.12);
            if (finale) f.play("horn", 0.129, at, rate, 0, this._ui, hold);
        });
        f.play("conga", 0.21, t, 1.1, -0.3, this._ui);
        f.play("slap", 0.15, t + 0.133, 1, 0.23, this._ui);
        if (finale) {
            this.cheer(1.08, 3.2);
            this.applause(2.6, 0.8);
            f.play("medal", 0.15, t + offsets[offsets.length - 1]);
        }
    }

    /** Metal swivel and a low skin accent. The turn and opening markers have
     * separate pitches and both arrive on the simulation's predicted beat. */
    public turn(speed = 1, at = this.t): void {
        if (!this.ok) return;
        this._foley.play("conga", 0.13 + speed * 0.08, at, 0.84 + speed * 0.36, 0, this._ui);
        this._foley.play("chain", 0.061 + 0.028 * speed, at + 0.008, 0.82 + 0.28 * speed, 0.3);
    }

    public open(at = this.t): void {
        if (!this.ok) return;
        this._foley.play("glass", 0.16, at, 1.5, 0, this._ui, 0.26);
        this._foley.play("glass", 0.085, at + 0.064, 2, 0.13, this._ui, 0.3);
    }

    public setPerspective(timeScale: number, paused: boolean, replay: boolean): void {
        this._mix?.perspective(timeScale, paused, replay);
        if (this._inReplay === replay) return;
        this._inReplay = replay;
        if (this.ok && !paused) {
            this._foley.play("relay", replay ? 0.18 : 0.11, this.t, replay ? 0.89 : 1.35, replay ? -0.36 : 0.27, this._ui);
        }
    }

    public submerge(under: boolean, seat?: number): void {
        if (!this._mix?.submerge(under, seat) || !this.ok) return;
        if (under) this._foley.play("bubbles", 0.153, this.t, 1.09, this._side(seat) - 0.1, this._sfx, 0.38);
        else this._foley.play("rip", 0.137, this.t + 0.026, 1.12, this._side(seat) - 0.05);
        this._burst(under ? 0.8 : 0.37, 0.25, "bandpass", under ? 850 : 270, under ? 160 : 2700, this._sfx, this.t, 0.7, 0.045);
    }

    public breathe(good: boolean, seat?: number): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, this._side(seat) * 0.7);
        if (!good) this._burst(0.18, 0.19, "bandpass", 3150, 930, out, this.t + 0.098, 0.74, 0.045);
        this._burst(0.23, 0.18, "bandpass", 820, good ? 1980 : 1400, out, this.t, 2.3, 0.1);
        this._burst(0.26, 0.08, "bandpass", 3500, 1900, out, this.t + 0.02, 0.8, 0.08);
    }

    public impact(strength: "light" | "medium" | "heavy"): void {
        if (!this.ok) return;
        const k = strength === "light" ? 0.35 : strength === "medium" ? 0.64 : 1;
        if (this.volumes.sfx > 0) this._mix.duck(0.42 * k, 0.12);
        this._foley.play("impact", 0.38 * k, this.t, 1.25 - k * 0.37);
    }

    public shutters(count: number, seconds: number): void {
        if (!this.ok) return;
        for (let i = 0; i < Math.min(10, Math.ceil(count / 6)); i++) {
            const t = this.t + Math.random() * seconds;
            this._foley.play("shutter", 0.08 + Math.random() * 0.07, t, 0.86 + Math.random() * 0.3, (Math.random() - 0.5) * 1.65);
        }
    }

    private get ok(): boolean {
        return !!this._ctx && (this._offline || this._ctx.state === "running");
    }

    // ------------------------------------------------------------------ the audio clock
    private readonly _cued = new Map<string, number>();

    /** How long ago the tick being played happened (seconds): a slow frame plays several at once. */
    public ago = 0;

    /**
     * Audio-clock time for a moment `ahead` seconds of game time from now (at `timeScale`), moved
     * earlier by the output latency so the sound reaches the speaker on the frame that shows it.
     */
    public when(ahead: number, timeScale = 1): number {
        if (!this._ctx) return 0;
        const ctx = this._ctx as AudioContext;
        const late = this._bus.latency + (ctx.outputLatency || ctx.baseLatency || 0) + this.lead + this.ago;
        return Math.max(ctx.currentTime, ctx.currentTime + Math.max(0, ahead) / Math.max(0.05, timeScale) - late);
    }

    /**
     * A rhythm cue on the audio clock: the caller knows a beat lands `ahead` seconds of game time
     * from now; once it is inside the lookahead the cue is scheduled sample-accurately for that
     * instant (zero latency), once per `key`. Returns true when it was scheduled this call.
     */
    public cue(key: string, ahead: number, timeScale: number, play: (at: number) => void, lookahead = 0.12): boolean {
        lookahead += Math.max(0, this.lead);
        if (!this.ok || ahead > lookahead * Math.max(0.05, timeScale) || (this._cued.get(key) ?? -Infinity) > this.t - 1) return false;
        const at = this.when(ahead, timeScale);
        this._cued.set(key, at);
        play(at);
        if (this._cued.size > 64) {
            const now = this.t;
            for (const [k, v] of this._cued) if (v < now - 1) this._cued.delete(k);
        }
        return true;
    }

    /** The audio clock (0 before the context exists: the `at = this.t` defaults are read before each sound's `ok` guard). */
    private get t(): number {
        return this._ctx?.currentTime ?? 0;
    }

    // ------------------------------------------------------------------ building blocks
    private _noiseSrc(): AudioBufferSourceNode {
        const src = this._ctx!.createBufferSource();
        src.buffer = this._noise;
        src.loop = true;
        src.loopStart = Math.random();
        return src;
    }

    private _env(g: GainNode, t0: number, a: number, peak: number, d: number, sustain = 0, release = 0.05): void {
        const p = g.gain;
        p.cancelScheduledValues(t0);
        p.setValueAtTime(0.0001, t0);
        p.linearRampToValueAtTime(peak, t0 + a);
        p.exponentialRampToValueAtTime(Math.max(0.0001, sustain || 0.0001), t0 + a + d);
        if (sustain) p.exponentialRampToValueAtTime(0.0001, t0 + a + d + release);
    }

    private _tone(freq: number, dur: number, type: OscillatorType, vol: number, out: AudioNode, t0 = this.t, slideTo?: number, attack = 0.005): void {
        const ctx = this._ctx!;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
        o.connect(g);
        g.connect(out);
        this._env(g, t0, attack, vol, dur);
        o.start(t0);
        o.stop(t0 + attack + dur + 0.05);
    }

    private _burst(dur: number, vol: number, filterType: BiquadFilterType, f0: number, f1: number, out: AudioNode = this._sfx, t0 = this.t, q = 0.8, attack = 0.003): void {
        const ctx = this._ctx!;
        const src = this._noiseSrc();
        const f = ctx.createBiquadFilter();
        f.type = filterType;
        f.Q.value = q;
        f.frequency.setValueAtTime(f0, t0);
        f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
        const g = ctx.createGain();
        src.connect(f);
        f.connect(g);
        g.connect(out);
        this._env(g, t0, attack, vol, dur);
        src.start(t0, Math.random() * 1.5);
        src.stop(t0 + dur + attack + 0.05);
    }

    // ------------------------------------------------------------------ crowd
    public setCrowd(level: number, ramp = 0.8): void {
        this._crowdLevel = level;
        this._audience?.set(level, ramp);
    }

    /** Rain on the track and the roof, 0..1. */
    public setRain(level: number): void {
        const rain = Math.round(level * 32) / 32;
        if (rain === this._rain) return;
        this._rain = rain;
        this._audience?.setRain(rain);
    }

    public cheer(level = 1, dur = 2.5): void {
        this.onCue?.("cheer");
        if (this.ok) this._audience?.react("cheer", dur, level);
    }

    public applause(dur = 3, level = 1): void {
        this.onCue?.("applause");
        if (this.ok) this._audience?.react("clap", dur, level);
    }

    /** A stand clapping together, once: a crack of hands from each side, never quite at the same moment. */
    public claps(level: number, at = this.t): void {
        if (!this.ok || level <= 0) return;
        for (let i = 0; i < 7; i++) {
            const side = ((i * 0.37) % 1) * 1.7 - 0.85;
            const f = 900 + ((i * 431) % 900);
            this._burst(0.05 + 0.012 * (i % 3), 0.085 * level * (1 - 0.06 * i), "bandpass", f * 1.25, f * 0.8, pan(this._ctx!, this._sfx, side), at + i * 0.0055, 1.2, 0.0015);
        }
        this._burst(0.16, 0.05 * level, "bandpass", 1500, 700, pan(this._ctx!, this._sfx, 0.2), at + 0.03, 0.7, 0.004);
    }

    /** Several thousand people saying "hup" at once: a few voices each side, up a bit and off again. */
    public shout(level: number, at = this.t): void {
        if (!this.ok || level <= 0) return;
        const ctx = this._ctx!;
        for (let i = 0; i < 6; i++) {
            const start = at + (i % 3) * 0.011;
            const out = pan(ctx, this._sfx, (i / 5) * 1.7 - 0.85);
            const f0 = [104, 131, 157, 118, 196, 146][i];
            const src = ctx.createOscillator();
            src.type = "sawtooth";
            src.frequency.setValueAtTime(f0 * 0.92, start);
            src.frequency.linearRampToValueAtTime(f0 * 1.16, start + 0.06);
            src.frequency.linearRampToValueAtTime(f0 * 0.84, start + 0.24);
            const env = ctx.createGain();
            this._env(env, start, 0.018, 0.12 * level, 0.2);
            // the two resonances of an open "u"
            for (const [f, q, v] of [[640, 5, 1], [1190, 7, 0.62], [2500, 6, 0.2]]) {
                const band = ctx.createBiquadFilter();
                band.type = "bandpass";
                band.frequency.value = f * (0.94 + 0.03 * (i % 5));
                band.Q.value = q;
                const amp = ctx.createGain();
                amp.gain.value = v;
                src.connect(band).connect(amp).connect(env);
            }
            env.connect(out);
            src.start(start);
            src.stop(start + 0.4);
        }
        this._burst(0.07, 0.05 * level, "bandpass", 1500, 1100, pan(ctx, this._sfx, 0), at, 0.8, 0.004);
    }

    /** One barrel, out of doors. */
    public pop(vol: number, at = this.t): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, Math.random() * 0.5 - 0.25);
        const v = 0.94 + Math.random() * 0.12;
        this._burst(0.05, 0.34 * vol, "highpass", 1500 * v, 700, out, at, 0.7, 0.001);
        this._burst(0.16, 0.5 * vol, "lowpass", 1300 * v, 170, out, at, 0.8, 0.002);
        this._tone(132 * v, 0.12, "sine", 0.24 * vol, out, at, 52, 0.002);
        // (and the far stand sends it back)
        this._burst(0.22, 0.06 * vol, "bandpass", 620 * v, 330, this._sfx, at + 0.19, 0.8, 0.03);
    }

    /** A saucer, all at once. */
    public crack(vol: number, at = this.t): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, Math.random() * 0.8 - 0.4);
        this._burst(0.05, 0.22 * vol, "highpass", 3400, 2300, out, at, 0.8, 0.001);
        for (let i = 0; i < 5; i++) {
            const f = 1900 + Math.random() * 2600;
            this._tone(f, 0.07 + Math.random() * 0.08, "triangle", 0.045 * vol, out, at + i * 0.017 + Math.random() * 0.012, f * 0.97, 0.001);
        }
    }

    /** Somebody has sat on it, or it has sat on somebody. */
    public quack(vol: number, at = this.t): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, 0);
        for (const [when, f, v] of [[0.03, 620, 1], [0.2, 540, 0.8]]) {
            this._tone(f, 0.11, "sawtooth", 0.07 * v * vol, out, at + when, f * 0.72, 0.006);
            this._burst(0.1, 0.12 * v * vol, "bandpass", 1500, 1050, out, at + when, 6, 0.004);
        }
    }

    /** A plate meeting a floor, or another plate. */
    public plate(kg: number, vol: number, at = this.t): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, Math.random() * 0.6 - 0.3);
        const f = 1500 - 28 * Math.min(25, kg);
        this._tone(f, 0.42, "triangle", 0.05 * vol, out, at, f * 0.985, 0.002);
        this._tone(f * 1.51, 0.3, "sine", 0.035 * vol, out, at, f * 1.49, 0.002);
        this._tone(f * 2.37, 0.16, "sine", 0.02 * vol, out, at, f * 2.3, 0.002);
        this._burst(0.09, 0.3 * vol, "lowpass", 420, 120, out, at, 0.8, 0.002);
    }

    public aww(): void {
        this.onCue?.("groan");
        if (this.ok) this._audience?.react("aww", 1.48, 0.8);
    }

    /** The noises that go with falling over: an effects cupboard of a slide whistle, a spring, and a wet sponge. */
    public boing(up: number, vol: number): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, 0.05);
        const base = 86 + 70 * up;
        // the springs take the strain, and then the bed gives it all back
        this._warble(base, base * (1.7 + 0.9 * up), 0.34 + 0.2 * up, "triangle", vol * 0.5, 13, 26, out, this.t);
        this._burst(0.12, vol * 0.24, "bandpass", 1500 + 900 * up, 700, out, this.t, 3);
        this._burst(0.2, vol * 0.1, "bandpass", 3600, 2200, out, this.t + 0.03, 9);
    }

    public comic(kind: ComicNoise): void {
        if (!this.ok) return;
        const t = this.t;
        const out = pan(this._ctx!, this._sfx, 0.1);
        const bend = 0.95 + Math.random() * 0.1;
        switch (kind) {
            case "slideDown":
                this._warble(1240 * bend, 250, 0.62, "sine", 0.12, 7, 26, out, t);
                this._burst(0.55, 0.018, "bandpass", 2400, 700, out, t, 5);
                break;
            case "slideUp":
                this._warble(330 * bend, 1560, 0.5, "sine", 0.115, 7, 24, out, t);
                this._burst(0.45, 0.016, "bandpass", 800, 2900, out, t, 5);
                break;
            case "boing":
                this._warble(128 * bend, 205, 0.66, "triangle", 0.2, 15, 62, out, t);
                this._warble(384 * bend, 590, 0.42, "sine", 0.04, 15, 150, out, t);
                break;
            case "splat":
                this._burst(0.15, 0.3, "lowpass", 1500, 170, out, t, 1.1);
                this._tone(150 * bend, 0.12, "sine", 0.24, out, t, 52);
                this._burst(0.12, 0.11, "bandpass", 620, 240, out, t + 0.07, 2.4);
                break;
            case "bonk":
                this._foley.play("block", 0.6, t, 0.62 * bend, 0.1);
                this._tone(560 * bend, 0.13, "triangle", 0.12, out, t, 330, 0.002);
                break;
            case "wobble":
                this._warble(690 * bend, 940, 0.72, "sine", 0.075, 10, 120, out, t);
                this._warble(1040 * bend, 1400, 0.6, "sine", 0.03, 10, 180, out, t);
                break;
            case "birds":
                for (let i = 0; i < 5; i++) this._tone((2350 + (i % 2) * 520) * bend, 0.07, "sine", 0.045, out, t + i * 0.13, (3050 - (i % 2) * 700) * bend, 0.01);
                break;
            case "clatter":
                this._foley.play("hurdle", 0.34, t, 0.9 * bend);
                this._foley.play("hurdle", 0.2, t + 0.13, 1.16, 0.3);
                this._foley.play("block", 0.24, t + 0.24, 0.8, -0.2);
                break;
        }
    }

    /** A gliding note with a vibrato that dies away: slide whistles, springs, wobble boards. */
    private _warble(from: number, to: number, dur: number, type: OscillatorType, vol: number, rate: number, depth: number, out: AudioNode, t0: number): void {
        const ctx = this._ctx!;
        const o = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const swing = ctx.createGain();
        const g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(from, t0);
        o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
        lfo.frequency.value = rate;
        swing.gain.setValueAtTime(depth, t0);
        swing.gain.linearRampToValueAtTime(depth * 0.15, t0 + dur);
        lfo.connect(swing).connect(o.frequency);
        o.connect(g);
        g.connect(out);
        this._env(g, t0, 0.012, vol, dur);
        for (const n of [o, lfo]) {
            n.start(t0);
            n.stop(t0 + dur + 0.08);
        }
    }

    /** What each seat has brought to wave about: a rattle, a horn, a cowbell and a kazoo. */
    public noisemaker(seat: number): void {
        if (!this.ok) return;
        const t = this.t;
        const out = pan(this._ctx!, this._sfx, this._side(seat));
        const bend = 0.94 + Math.random() * 0.12;
        if (seat === 1) for (let i = 0; i < 6; i++) this._burst(0.028, 0.16, "bandpass", 1900 * bend, 1300, out, t + i * 0.03, 3);
        else if (seat === 2) for (const f of [311, 392]) this._tone(f * bend, 0.24, "sawtooth", 0.05, out, t, f * bend * 0.97, 0.02);
        else if (seat === 3) for (const [f, v] of [[587, 0.12], [845, 0.08], [1420, 0.035]]) this._tone(f * bend, 0.22, "square", v * 0.6, out, t, undefined, 0.002);
        else {
            this._tone(262 * bend, 0.17, "sawtooth", 0.06, out, t, 349 * bend, 0.02);
            this._burst(0.17, 0.05, "bandpass", 700, 1100, out, t, 6);
        }
    }

    // ------------------------------------------------------------------ sfx
    public gun(): void {
        this.onCue?.("gun");
        if (!this.ok) return;
        if (this.volumes.sfx > 0) this._mix.duck(0.55, 0.19);
        this._foley.play("start", 0.61, this.t);
        this._foley.play("start", 0.11, this.t + 0.174, 0.85, -0.62);
    }

    public horn(): void {
        this.onCue?.("horn");
        if (!this.ok) return;
        if (this.volumes.sfx > 0) this._mix.duck(0.5, 0.21);
        for (const f of [432, 440, 659]) this._tone(f, 0.38, "triangle", 0.095, this._sfx, this.t, f * 0.984, 0.009);
        this._burst(0.18, 0.16, "bandpass", 1220, 730);
    }

    public step(intensity = 1, at = this.t, seat = 0): void {
        if (!this.ok) return;
        const side = ++this._feet[seat] % 2 ? 1 : -1;
        const position = this._side(seat) + 0.095 * side;
        const rate = 0.92 + intensity * 0.075 + side * 0.043 + Math.random() * 0.05;
        this._foley.play(side > 0 ? "heel" : "toe", 0.24 * intensity, at, rate, position);
        if (intensity <= 0.45) return;
        if (this._bandWant === "sprint" || this._bandWant === "hurdles" || this._bandWant === "relay") {
            this._foley.play("pack", 0.058 * intensity, at + 0.041, rate, -side * 0.68);
        } else {
            this._foley.play("cloth", 0.057 * intensity, at + 0.029, rate, side * 0.23);
        }
    }

    /** Keep the wooden metronome on the desk even as the camera goes underwater. */
    public tock(pitch = 1, vol = 0.1, at = this.t): void {
        if (!this.ok) return;
        this._foley.play("block", 2.45 * vol, at, pitch, pitch < 0.9 ? 0.25 : 0, this._ui);
    }

    public whoosh(pitch = 1, vol = 0.35): void {
        if (!this.ok) return;
        const t = this.t;
        if (this._bandWant === "javelin" && pitch > 1.45) {
            this._foley.play("flutter", 0.174, t + 0.06, 1.13, 0.33);
            this._tone(864, 0.61, "sine", 0.036, pan(this._ctx!, this._sfx, 0.6), t + 0.151, 307, 0.051);
        } else if (this._bandWant === "hammer" && vol >= 0.5) {
            this._foley.play("chain", 0.169, t, 0.79, -0.3);
            this._foley.play("cloth", 0.193, t + 0.039, 0.71, 0.47);
        } else if (this._venue === "pool" && pitch >= 1) this._foley.play("board", 0.22, t, 1.18, -0.15);
        this._burst(0.42, vol, "bandpass", 350 * pitch, 1900 * pitch, pan(this._ctx!, this._sfx, -0.33), t, 1.3, 0.051);
        this._burst(0.34, vol * 0.59, "bandpass", 1850 * pitch, 480, pan(this._ctx!, this._sfx, 0.45), t + 0.048, 1.4, 0.045);
    }

    public thud(vol = 0.6, at = this.t): void {
        if (!this.ok) return;
        if (this._bandWant === "archery") this._foley.play("pulse", vol, at, vol > 0.18 ? 0.9 : 1.3, 0, this._ui);
        else if (this._bandWant === "longJump") this._foley.play("board", vol * 0.89, at);
        else if (this._bandWant === "poleVault" || this._bandWant === "highJump") {
            // a foam bed: more cloth than thump
            this._foley.play("turf", vol * 0.5, at, 0.74);
            this._foley.play("cloth", vol * 0.4, at + 0.02, 0.6);
        } else if (this._bandWant === "trampoline") {
            // tight canvas, with a floor a good way under it
            this._foley.play("cloth", vol * 0.62, at, 0.7);
            this._foley.play("impact", vol * 0.22, at + 0.01, 0.6);
        } else if (this._bandWant === "weightlifting") {
            // boards, with a hollow under them
            this._foley.play("impact", vol * 0.8, at, 0.58);
            this._foley.play("board", vol * 0.5, at + 0.008, 0.62);
        } else {
            this._foley.play(this._venue === "pool" ? "impact" : "turf", vol * 0.64, at);
            if (this._bandWant === "hammer") {
                this._foley.play("chain", vol * 0.19, at + 0.057, 0.96, 0.19);
                this._foley.play("chute", vol * 0.15, at + 0.074, 0.83, -0.23);
            }
        }
    }

    public sand(): void {
        if (!this.ok) return;
        this._foley.play("sand", 0.49, this.t, 0.95 + Math.random() * 0.11, -0.11);
        this._foley.play("chute", 0.226, this.t + 0.044, 1.09, 0.59);
    }

    public splash(vol = 0.5): void {
        if (!this.ok) return;
        const light = vol <= 0.3;
        this._foley.play(light ? "rip" : "splash", 0.14 + vol * 0.43, this.t, 1.15 - 0.3 * vol, -0.16);
        if (this._bandWant === "dive") this._foley.play("bubbles", light ? 0.13 : 0.22, this.t + 0.09, light ? 1.23 : 0.86, 0.25);
        if (vol >= 0.45) this._foley.play("stroke", vol * 0.24, this.t + 0.084, 0.81 + Math.random() * 0.15, 0.56);
    }

    public stroke(quality = 1, side = "left", seat?: number): void {
        if (!this.ok) return;
        const pos = (side === "left" ? -0.25 : 0.25) + this._side(seat) * 0.9;
        this._foley.play("stroke", 0.14 + quality * 0.12, this.t, 0.94 + Math.random() * 0.16, pos);
        if (quality < 0.35) this._foley.play("splash", 0.18, this.t + 0.018, 1.33, pos);
    }

    public clank(): void {
        this.onCue?.("rattle");
        if (!this.ok) return;
        if (this._bandWant === "sprint") {
            this._foley.play("impact", 0.36, this.t);
            this._foley.play("cloth", 0.26, this.t + 0.037, 0.81);
        } else if (this._bandWant === "hammer") {
            this._foley.play("chain", 0.36, this.t, 0.78);
            this._foley.play("hurdle", 0.25, this.t + 0.052, 0.66);
        } else if (this._bandWant) this._foley.play("hurdle", 0.38, this.t, 0.93 + Math.random() * 0.16);
        else this._foley.play("medal", 0.17, this.t);
    }

    public twang(): void {
        if (!this.ok) return;
        this._foley.play("string", 0.34, this.t, 1, -0.22);
        this._foley.play("flutter", 0.093, this.t + 0.061, 1.36, 0.58);
    }

    /** Fibreglass taking the load: a creak that climbs for as long as the pole goes on bending. */
    public poleBend(seconds: number): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, 0.12);
        this._foley.play("board", 0.34, this.t, 0.72, -0.1);
        this._tone(74, seconds * 1.5, "triangle", 0.1, out, this.t, 151, 0.05);
        this._tone(223, seconds * 1.35, "sine", 0.027, out, this.t + 0.05, 466, 0.08);
    }

    /** ...and giving it all back. */
    public poleSpring(): void {
        if (!this.ok) return;
        this._foley.play("string", 0.2, this.t, 0.55, 0.2);
        this._foley.play("flutter", 0.12, this.t + 0.03, 0.9, 0.4);
        this._tone(168, 0.46, "triangle", 0.075, pan(this._ctx!, this._sfx, 0.2), this.t, 71, 0.006);
    }

    public thunk(): void {
        if (!this.ok) return;
        this._foley.play(this._bandWant === "javelin" ? "turf" : "target", 0.44, this.t, 1.03, 0.17);
    }

    public swish(speed = 1): void {
        if (!this.ok) return;
        const vol = 0.12 + 0.17 * speed;
        const p = this._bandWant === "hammer" ? 0.6 : 0.29;
        if (this._bandWant === "hammer") this._foley.play("flutter", 0.053 + speed * 0.041, this.t, 0.69 + speed * 0.57, 0.51);
        this._burst(0.21, vol, "bandpass", 500 + speed * 450, 1500 + speed * 1480, pan(this._ctx!, this._sfx, -p), this.t, 1.7, 0.06);
        this._burst(0.17, vol * 0.73, "bandpass", 1550, 390, pan(this._ctx!, this._sfx, p), this.t + 0.057, 1.6, 0.026);
    }

    public beep(high = false): void {
        this.onCue?.("marker");
        if (!this.ok) return;
        const f = high ? 1320 : 880;
        this._tone(f, high ? 0.32 : 0.17, "sine", 0.115, this._ui, this.t, undefined, 0.002);
        this._tone(f * 2, 0.114, "sine", 0.032, this._ui);
    }

    private _drone: { o: OscillatorNode; sub: OscillatorNode; lfo: OscillatorNode; lp: BiquadFilterNode; g: GainNode; trem: GainNode } | null = null;

    /**
     * A bass build under a risky run of play (greedy hammer turns): level 0 lets it go, each level
     * adds weight, pitch and filter, and `rate` (Hz) pulses it in time with the spin.
     */
    public build(level: number, rate = 0): void {
        if (level > 0) this.onCue?.("drums");
        if (!this.ok) return;
        const ctx = this._ctx!;
        const t = this.t;
        if (level <= 0) {
            const d = this._drone;
            if (!d) return;
            this._drone = null;
            d.g.gain.cancelScheduledValues(t);
            d.g.gain.setTargetAtTime(0.0001, t, 0.12);
            for (const o of [d.o, d.sub, d.lfo]) o.stop(t + 0.9);
            return;
        }
        if (!this._drone) {
            const o = ctx.createOscillator();
            o.type = "sawtooth";
            const sub = ctx.createOscillator();
            sub.type = "sine";
            const lp = ctx.createBiquadFilter();
            lp.type = "lowpass";
            lp.Q.value = 6;
            lp.frequency.value = 120;
            const trem = ctx.createGain();
            trem.gain.value = 0.7;
            const lfo = ctx.createOscillator();
            lfo.type = "sine";
            const lfoG = ctx.createGain();
            lfoG.gain.value = 0.3;
            lfo.connect(lfoG);
            lfoG.connect(trem.gain);
            const g = ctx.createGain();
            g.gain.value = 0.0001;
            o.connect(lp);
            sub.connect(lp);
            lp.connect(trem);
            trem.connect(g);
            g.connect(this._sfx);
            o.start(t);
            sub.start(t);
            lfo.start(t);
            this._drone = { o, sub, lfo, lp, g, trem };
        }
        const d = this._drone;
        const f = NOTE(26 + 3 * level);
        d.o.frequency.setTargetAtTime(f, t, 0.06);
        d.sub.frequency.setTargetAtTime(f / 2, t, 0.06);
        d.lp.frequency.setTargetAtTime(140 + 190 * level, t, 0.15);
        d.g.gain.setTargetAtTime(Math.min(0.3, 0.09 + 0.06 * level), t, 0.12);
        d.lfo.frequency.setTargetAtTime(Math.max(0.5, rate), t, 0.1);
    }

    /** A low thump on a beat of the build. */
    public boom(level = 1, at = this.t): void {
        if (!this.ok) return;
        this._tone(NOTE(31 + 2 * level), 0.32, "sine", 0.32 + 0.06 * level, this._sfx, at, NOTE(24), 0.002);
    }

    public blip(pitch = 1, at = this.t): void {
        if (!this.ok) return;
        this._tone(655 * pitch, 0.078, "triangle", 0.09, this._ui, at, 787 * pitch, 0.002);
        this._tone(1310 * pitch, 0.035, "sine", 0.024, this._ui, at);
    }

    private _phrase?: { mic: GainNode; voice: OscillatorNode; air: AudioBufferSourceNode };

    /**
     * One pair of moving formants for a whole caption. The two commentators
     * articulate different vowel shapes, pauses and stresses. The captions
     * carry the words, the sound stays a muffled, wordless booth conversation.
     */
    public mumble(voice: "ray" | "babs", text: string): void {
        if (!this.ok || this.volumes.booth <= 0) return;
        const words = spoken(text);
        if (!words.length) return;
        const ctx = this._ctx!;
        const start = this.t + 0.014;
        const ray = voice === "ray";
        // Cut short an interrupted line, including any syllables queued ahead.
        if (this._phrase) {
            this._phrase.mic.gain.setTargetAtTime(0, this.t, 0.009);
            this._phrase.voice.stop(start + 0.025);
            this._phrase.air.stop(start + 0.025);
        }
        const mic = gain(ctx, pan(ctx, this._booth, ray ? -0.13 : 0.13));
        const source = ctx.createOscillator();
        source.type = "sawtooth";
        const syllable = gain(ctx, mic, 0);
        const vowels = [4.8, 6.4].map((q) => {
            const f = ctx.createBiquadFilter();
            f.type = "bandpass";
            f.Q.value = q;
            source.connect(f);
            f.connect(syllable);
            return f.frequency;
        });
        const air = this._noiseSrc();
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = ray ? 2140 : 2780;
        air.connect(filter);
        // Keep the breath and the two vowels on a single mic fader.
        const breath = gain(ctx, mic, 0);
        filter.connect(breath);
        const formants = ray
            ? [[680, 1240], [470, 1690], [300, 2010], [460, 960], [327, 793]]
            : [[810, 1440], [580, 1930], [330, 2340], [539, 1170], [370, 970]];
        const question = /[?？]$/.test(text);
        const call = /[!！]$/.test(text);
        const counts = words.map((word) => (EAST.test(word) ? Math.min(4, word.replace(/[^\p{L}\d]/gu, "").length || 1) : Math.min(4, Math.max(1, Math.round(word.length / 3.4)))));
        const total = counts.reduce((a, b) => a + b);
        let t = start;
        let n = 0;
        words.forEach((word, j) => {
            const sounds = word.match(/[aeiou]/g);
            if (/^[stfkchp]/.test(word)) {
                breath.gain.setValueAtTime(0, t);
                breath.gain.linearRampToValueAtTime(0.095, t + 0.01);
                breath.gain.linearRampToValueAtTime(0, t + 0.046);
            }
            for (let i = 0; i < counts[j]; i++, n++) {
                const u = n / Math.max(1, total - 1);
                const contour = question ? 1 + 0.35 * u : call ? 1 + 0.25 * Math.sin(u * Math.PI) : 1.1 - 0.22 * u;
                const hz = (ray ? 117 : 208) * contour * (0.94 + Math.random() * 0.12);
                const vowel = sounds ? "aeiou".indexOf(sounds[i % sounds.length]) : n % 5;
                const dur = (ray ? 0.073 : 0.084) + Math.random() * 0.024;
                const strength = (ray ? 0.459 : 0.343) * (i === 0 ? 1 : 0.73);
                source.frequency.setValueAtTime(hz, t);
                source.frequency.linearRampToValueAtTime(hz * (question && u > 0.8 ? 1.1 : 0.93), t + dur);
                vowels.forEach((f, k) => f.setTargetAtTime(formants[vowel][k], t, 0.007));
                syllable.gain.setValueAtTime(0, t);
                syllable.gain.linearRampToValueAtTime(strength, t + 0.014);
                syllable.gain.linearRampToValueAtTime(strength * 0.61, t + dur * 0.58);
                syllable.gain.linearRampToValueAtTime(0, t + dur);
                t += dur + 0.016;
            }
            t += /[,.!?]$/.test(word) ? 0.129 : 0.04;
        });
        this._phrase = { mic, voice: source, air };
        source.onended = () => {
            if (this._phrase?.voice === source) this._phrase = undefined;
        };
        source.start(start);
        air.start(start, Math.random());
        source.stop(t);
        air.stop(t);
        this._mix.duck(0.2, t - this.t, true);
    }

    /** Tactile console buttons, with the broadcast's musical intervals on top. */
    private _chime(notes: number[], spacing: number, level: number): void {
        const t = this.t;
        notes.forEach((n, i) => {
            const at = t + i * spacing;
            const last = i === notes.length - 1;
            this._foley.play("glass", level * 1.24, at, 2 ** ((n - 74) / 12), i % 2 ? 0.16 : -0.16, this._ui, last ? 0.26 : 0.123);
        });
    }

    public select(): void {
        // A circuit choice has already played its own button before the UI click bubbles.
        if (!this.ok || this.t - this._pickedAt < 0.038) return;
        this._foley.play("switch", 0.16, this.t, 1.08, 0, this._ui);
        this._chime([69, 74], 0.046, 0.074);
    }

    public back(): void {
        if (!this.ok) return;
        this._foley.play("switch", 0.14, this.t, 0.78, 0, this._ui);
        this._chime([69, 62], 0.06, 0.066);
    }

    public perfect(): void {
        if (!this.ok) return;
        this._chime([74, 81, 84, 86], 0.042, 0.086);
    }

    public bad(): void {
        if (!this.ok) return;
        this._foley.play("switch", 0.12, this.t, 0.66, 0, this._ui);
        this._tone(241, 0.274, "triangle", 0.12, this._ui, this.t, 126);
        this._tone(176, 0.22, "triangle", 0.069, this._ui, this.t + 0.063, 118);
    }

    public whistle(): void {
        this.onCue?.("whistle");
        if (!this.ok) return;
        const ctx = this._ctx!;
        const o = ctx.createOscillator();
        o.type = "sine";
        o.frequency.value = 2600;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 28;
        const lg = ctx.createGain();
        lg.gain.value = 120;
        lfo.connect(lg);
        lg.connect(o.frequency);
        const g = ctx.createGain();
        o.connect(g);
        g.connect(this._sfx);
        this._env(g, this.t, 0.02, 0.12, 0.7);
        o.start();
        lfo.start();
        o.stop(this.t + 0.8);
        lfo.stop(this.t + 0.8);
    }

    public record(): void {
        if (!this.ok) return;
        this._chime([69, 72, 74, 77, 81, 84, 89], 0.079, 0.094);
        this._foley.play("medal", 0.1, this.t + 0.47);
    }

    /** The travelling brass pair salute the winner in the current event's key. */
    public fanfare(kind: "gold" | "silver" | "bronze" | "short" = "gold"): void {
        if (!this.ok || !this.volumes.sfx) return;
        const t = this.t;
        const short = kind === "short";
        const root = (this._bandWant ? this._band?.tonic ?? 50 : 48) + 12 + (kind === "silver" ? -2 : kind === "bronze" ? -4 : 0);
        const line = short
            ? [[7, 0, 0.14], [12, 0.172, 0.37]]
            : [[0, 0, 0.12], [7, 0.16, 0.124], [7, 0.33, 0.106], [12, 0.473, 0.354], [7, 0.932, 0.15], [14, 1.155, 0.129], [12, 1.325, 0.696]];
        this._mix.duck(short ? 0.21 : 0.39, short ? 0.34 : 1.38);
        for (const [interval, at, length] of line) {
            const rate = 2 ** ((root + interval - 62) / 12);
            const lower = 2 ** ((root + (interval === 12 ? 7 : 0) - 62) / 12);
            this._foley.play("horn", 0.155, t + at, rate, -0.22, this._sfx, length);
            this._foley.play("horn", 0.099, t + at + 0.012, lower * 0.997, 0.39, this._sfx, length * 0.95);
            if (length > 0.2) {
                this._foley.play("glass", 0.088, t + at, rate, 0.16, this._sfx, length + 0.18);
                this._tone(NOTE(root - 24), 0.54, "sine", 0.22, this._sfx, t + at, NOTE(root - 26));
            }
        }
        this._foley.play("conga", 0.21, t, 0.75, 0.28);
        if (!short) {
            this._foley.play("slap", 0.15, t + 0.32, 0.88, -0.31);
            this._foley.play("medal", 0.148, t + 1.325);
        }
    }

    // ------------------------------------------------------------------ the broadcast band
    /** The studio and live scores share a single transport. A result can outlive its event. */
    /** What the front of the programme plays instead of the Sunset Circuit, if anything. */
    public request: Request | null = null;

    public get song(): SongName | null {
        return this._song;
    }

    public playMusic(song: SongName | null): void {
        if (song === "menu" && this.request) song = this.request;
        if (this._song === song) return;
        this._song = song;
        if (song) this._bandWant = null;
        this._score();
    }

    public playBand(theme: ThemeName | null): void {
        if (theme) this._song = null;
        this._bandWant = theme;
        if (!this._song) this._score();
    }

    private _score(): void {
        this._mix?.submerge(false);
        this._audience?.hype(0);
        this._cued.clear();
        const theme = this._song ?? this._bandWant;
        if (!this._ctx) return;
        if (this._bandTimer !== null) {
            clearInterval(this._bandTimer);
            this._bandTimer = null;
        }
        if (!theme) {
            this._band?.stop(0.58);
            return;
        }
        const band = this.band!;
        band.setNight(this._night);
        band.start(theme, this.t + 0.085);
        if (!this._offline) {
            band.schedule(this.t + 0.16);
            this._bandTimer = window.setInterval(() => band.schedule(this.t + 0.16), 32);
        }
    }

    /** The crowd's mood (0..1) and SHOWTIME lift the band. */
    public setBandHype(h: number, showtime = false): void {
        if (this._song) return;
        this._band?.setHype(h, showtime);
        this._audience?.hype(showtime ? 1.3 : h);
    }

    /** A moment: brass hit and crash. */
    public bandHit(): void {
        if (this.ok) this._band?.hit();
    }

    /** Pull the band back (an archer at full draw, a diver on the edge). */
    public bandHush(seconds: number): void {
        this._band?.hush(seconds);
    }

    /** The crowd bed holds its breath (depth 0..1) without losing the level it returns to. */
    public lull(depth: number, at = this.t): void {
        if (depth > 0) this.onCue?.("hush");
        this._audience?.lull(depth, at);
    }
}
