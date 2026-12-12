/**
 * Procedural audio. No sound files: every effect and the music are synthesised with WebAudio,
 * which keeps the game self-contained.
 */
import { BroadcastMix, pan, type Venue } from "./acoustics";
import { Audience } from "./audience";
import { Band, type SongName, type ThemeName } from "./band";
import { Foley } from "./foley";
import { prepareSamples, sample } from "./sampleBank";
import { buildMaster, type MasterBus } from "./master";

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class AudioSystem {
    // Voice groups, grain clusters and the room responses can be printed while the game loads.
    private readonly _samples = prepareSamples();
    private _ctx: BaseAudioContext | null = null;
    /** Rendering offline (tools/loudness.mjs): every sound plays, there is no "running" state. */
    private _offline = false;
    private _bus!: MasterBus;
    private _mix!: BroadcastMix;
    private _foley!: Foley;
    private readonly _feet = [0, 0, 0];
    private _venue: Venue = "stadium";
    private _ui!: GainNode;
    private _sfx!: GainNode;
    private _music!: GainNode;
    private _crowdBus!: GainNode;
    private _noise!: AudioBuffer;
    private _audience?: Audience;
    private _crowdLevel = 0;
    private _song: SongName | null = null;
    private _band: Band | null = null;
    private _bandTimer: number | null = null;
    private _bandWant: ThemeName | null = null;
    public volumes = { master: 1, music: 0.55, sfx: 0.9 };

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
        this._ui = this._mix.sfx;
        this._music = this._mix.band;
        this._crowdBus = this._mix.crowd;
        this.applyVolumes();
        this._noise = sample(ctx, "noise");
        this._audience = new Audience(ctx, this._crowdBus, this._noise);
        this._audience.venue(this._venue);
        this.setCrowd(this._crowdLevel);
        if (this._song || this._bandWant) this._score();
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
        set(this._mix.sfx, this.volumes.sfx);
        set(this._mix.music, this.volumes.music * 0.8);
        this._crowdBus.gain.value = 0.8;
    }

    public setVenue(venue: Venue): void {
        this._venue = venue;
        this._mix?.setVenue(venue);
        this._audience?.venue(venue);
    }

    public setPerspective(timeScale: number, paused: boolean, replay: boolean): void {
        this._mix?.perspective(timeScale, paused, replay);
    }

    public submerge(under: boolean, seat?: number): void {
        if (!this._mix?.submerge(under, seat) || !this.ok) return;
        this._burst(under ? 0.8 : 0.37, 0.25, "bandpass", under ? 850 : 270, under ? 160 : 2700, this._sfx, this.t, 0.7, 0.045);
    }

    public breathe(good: boolean, seat?: number): void {
        if (!this.ok) return;
        const out = pan(this._ctx!, this._sfx, seat === 2 ? 0.26 : -0.1);
        this._burst(0.23, 0.18, "bandpass", 820, good ? 1980 : 1400, out, this.t, 2.3, 0.1);
        this._burst(0.26, 0.08, "bandpass", 3500, 1900, out, this.t + 0.02, 0.8, 0.08);
    }

    public impact(strength: "light" | "medium" | "heavy"): void {
        if (!this.ok) return;
        const k = strength === "light" ? 0.35 : strength === "medium" ? 0.64 : 1;
        this._mix.duck(0.42 * k, 0.12);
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

    /**
     * Audio-clock time for a moment `ahead` seconds of game time from now (at `timeScale`), moved
     * earlier by the output latency so the sound reaches the speaker on the frame that shows it.
     */
    public when(ahead: number, timeScale = 1): number {
        if (!this._ctx) return 0;
        const ctx = this._ctx as AudioContext;
        const late = this._bus.latency + (ctx.outputLatency || ctx.baseLatency || 0);
        return Math.max(ctx.currentTime, ctx.currentTime + Math.max(0, ahead) / Math.max(0.05, timeScale) - late);
    }

    /**
     * A rhythm cue on the audio clock: the caller knows a beat lands `ahead` seconds of game time
     * from now; once it is inside the lookahead the cue is scheduled sample-accurately for that
     * instant (zero latency), once per `key`. Returns true when it was scheduled this call.
     */
    public cue(key: string, ahead: number, timeScale: number, play: (at: number) => void, lookahead = 0.12): boolean {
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

    public cheer(level = 1, dur = 2.5): void {
        if (this.ok) this._audience?.react("cheer", dur, level);
    }

    public applause(dur = 3, level = 1): void {
        if (this.ok) this._audience?.react("clap", dur, level);
    }

    public aww(): void {
        if (this.ok) this._audience?.react("aww", 1.48, 0.8);
    }

    // ------------------------------------------------------------------ sfx
    public gun(): void {
        if (!this.ok) return;
        this._mix.duck(0.55, 0.19);
        this._foley.play("start", 0.61, this.t);
        this._foley.play("start", 0.11, this.t + 0.174, 0.85, -0.62);
    }

    public horn(): void {
        if (!this.ok) return;
        this._mix.duck(0.5, 0.21);
        for (const f of [432, 440, 659]) this._tone(f, 0.38, "triangle", 0.095, this._sfx, this.t, f * 0.984, 0.009);
        this._burst(0.18, 0.16, "bandpass", 1220, 730);
    }

    public step(intensity = 1, at = this.t, seat = 0): void {
        if (!this.ok) return;
        const side = ++this._feet[seat] % 2 ? 1 : -1;
        const position = (seat === 2 ? 0.4 : seat === 1 ? -0.4 : 0) + 0.095 * side;
        const rate = 0.92 + intensity * 0.075 + side * 0.043 + Math.random() * 0.05;
        this._foley.play(side > 0 ? "heel" : "toe", 0.23 * intensity, at, rate, position);
    }

    /** Keep the wooden metronome on the desk even as the camera goes underwater. */
    public tock(pitch = 1, vol = 0.1, at = this.t): void {
        if (!this.ok) return;
        this._foley.play("block", 2.45 * vol, at, pitch, pitch < 0.9 ? 0.25 : 0, this._ui);
    }

    public whoosh(pitch = 1, vol = 0.35): void {
        if (!this.ok) return;
        const t = this.t;
        this._burst(0.42, vol, "bandpass", 350 * pitch, 1900 * pitch, pan(this._ctx!, this._sfx, -0.33), t, 1.3, 0.051);
        this._burst(0.34, vol * 0.59, "bandpass", 1850 * pitch, 480, pan(this._ctx!, this._sfx, 0.45), t + 0.048, 1.4, 0.045);
    }

    public thud(vol = 0.6, at = this.t): void {
        if (!this.ok) return;
        if (this._bandWant === "archery") this._foley.play("pulse", vol, at, vol > 0.18 ? 0.9 : 1.3, 0, this._ui);
        else this._foley.play(this._venue === "pool" ? "impact" : "turf", vol * 0.64, at);
    }

    public sand(): void {
        if (this.ok) this._foley.play("sand", 0.49, this.t, 0.95 + Math.random() * 0.11);
    }

    public splash(vol = 0.5): void {
        if (!this.ok) return;
        const light = vol <= 0.3;
        this._foley.play(light ? "rip" : "splash", 0.14 + vol * 0.43, this.t, 1.15 - 0.3 * vol, -0.16);
        if (vol >= 0.45) this._foley.play("stroke", vol * 0.24, this.t + 0.084, 0.81 + Math.random() * 0.15, 0.56);
    }

    public stroke(quality = 1, side = "left", seat?: number): void {
        if (!this.ok) return;
        const pos = (side === "left" ? -0.25 : 0.25) + (seat === 2 ? 0.36 : -0.05);
        this._foley.play("stroke", 0.14 + quality * 0.12, this.t, 0.94 + Math.random() * 0.16, pos);
        if (quality < 0.35) this._foley.play("splash", 0.18, this.t + 0.018, 1.33, pos);
    }

    public clank(): void {
        if (!this.ok) return;
        if (this._bandWant) this._foley.play("hurdle", 0.38, this.t, 0.93 + Math.random() * 0.16);
        else this._foley.play("medal", 0.17, this.t);
    }

    public twang(): void {
        if (this.ok) this._foley.play("string", 0.34, this.t, 1, -0.22);
    }

    public thunk(): void {
        if (!this.ok) return;
        this._foley.play(this._bandWant === "javelin" ? "turf" : "target", 0.44, this.t, 1.03, 0.17);
    }

    public swish(speed = 1): void {
        if (!this.ok) return;
        const vol = 0.12 + 0.17 * speed;
        const p = this._bandWant === "hammer" ? 0.6 : 0.29;
        this._burst(0.21, vol, "bandpass", 500 + speed * 450, 1500 + speed * 1480, pan(this._ctx!, this._sfx, -p), this.t, 1.7, 0.06);
        this._burst(0.17, vol * 0.73, "bandpass", 1550, 390, pan(this._ctx!, this._sfx, p), this.t + 0.057, 1.6, 0.026);
    }

    public beep(high = false): void {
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

    private _phrase: GainNode | null = null;

    /**
     * The booth, as a muffled TV mumble: one short formant-filtered buzz per syllable, with the pitch
     * contour of a sentence (up for a question, up-then-down for an exclamation). Two distinct voices;
     * there is no speech, just the sound of someone talking in the next room.
     */
    public mumble(voice: "ray" | "babs", text: string): void {
        if (!this.ok) return;
        const ctx = this._ctx!;
        // Each caption owns one phrase. Fade interrupted lines rather than building up
        // a room full of announcers during lead changes or fast-forward.
        if (this._phrase) this._phrase.gain.setTargetAtTime(0, this.t, 0.012);
        const phrase = this._phrase = ctx.createGain();
        phrase.connect(pan(ctx, this._mix.booth, voice === "ray" ? -0.1 : 0.1));
        const base = voice === "ray" ? 118 : 214;
        const vowels = voice === "ray" ? [[640, 1190], [400, 1700], [300, 870], [520, 1100]] : [[760, 1300], [330, 2200], [450, 1000], [590, 1650]];
        const words = text.split(/\s+/).filter(Boolean).slice(0, 14);
        const q = /\?$/.test(text);
        const ex = /!$/.test(text);
        let t = this.t + 0.02;
        let n = 0;
        const total = words.reduce((a, w) => a + Math.max(1, Math.round(w.length / 3.4)), 0);
        for (const w of words) {
            const syl = Math.max(1, Math.round(w.length / 3.4));
            for (let i = 0; i < syl; i++, n++) {
                const u = n / Math.max(1, total - 1);
                const contour = q ? 1 + 0.35 * u : ex ? 1 + 0.25 * Math.sin(u * Math.PI) : 1.1 - 0.22 * u;
                const f0 = base * contour * (0.92 + Math.random() * 0.16);
                const v = vowels[(w.charCodeAt(i % w.length) + n) % vowels.length];
                const dur = 0.07 + Math.random() * 0.03;
                const o = ctx.createOscillator();
                o.type = "sawtooth";
                o.frequency.setValueAtTime(f0, t);
                o.frequency.linearRampToValueAtTime(f0 * 0.96, t + dur);
                const g = ctx.createGain();
                for (const fr of v) {
                    const f = ctx.createBiquadFilter();
                    f.type = "bandpass";
                    f.frequency.value = fr * (voice === "babs" ? 1.05 : 0.95);
                    f.Q.value = 5;
                    o.connect(f);
                    f.connect(g);
                }
                g.connect(phrase);
                g.gain.setValueAtTime(0.0001, t);
                g.gain.linearRampToValueAtTime((voice === "ray" ? 0.77 : 0.56) * (i === 0 ? 1 : 0.82), t + 0.012);
                g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                o.start(t);
                o.stop(t + dur + 0.02);
                t += dur + 0.025;
            }
            t += /[,.!?]$/.test(w) ? 0.117 : 0.044;
        }
        if (total && this.volumes.sfx > 0) this._mix.duck(0.21, t - this.t, true);
    }

    /** Tactile console buttons, with the broadcast's musical intervals on top. */
    private _chime(notes: number[], spacing: number, level: number): void {
        const t = this.t;
        notes.forEach((n, i) => {
            const at = t + i * spacing;
            const last = i === notes.length - 1;
            this._tone(NOTE(n), last ? 0.31 : 0.17, "sine", level, this._ui, at, undefined, 0.003);
            this._tone(NOTE(n) * 2.01, 0.071, "sine", level * 0.29, this._ui, at);
        });
    }

    public select(): void {
        if (!this.ok) return;
        this._foley.play("switch", 0.16, this.t, 1.08, 0, this._ui);
        this._chime([72, 77], 0.046, 0.073);
    }

    public back(): void {
        if (!this.ok) return;
        this._foley.play("switch", 0.14, this.t, 0.78, 0, this._ui);
        this._chime([72, 65], 0.06, 0.067);
    }

    public perfect(): void {
        if (!this.ok) return;
        this._chime([79, 81, 84], 0.048, 0.095);
    }

    public bad(): void {
        if (!this.ok) return;
        this._foley.play("switch", 0.12, this.t, 0.66, 0, this._ui);
        this._tone(241, 0.274, "triangle", 0.12, this._ui, this.t, 126);
        this._tone(176, 0.22, "triangle", 0.069, this._ui, this.t + 0.063, 118);
    }

    public whistle(): void {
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

    /** Medal fanfare (brass-like). */
    public fanfare(kind: "gold" | "silver" | "bronze" | "short" = "gold"): void {
        if (!this.ok) return;
        const t0 = this.t;
        const notes: [number, number, number][] =
            kind === "short"
                ? [
                      [67, 0, 0.15],
                      [72, 0.15, 0.4],
                  ]
                : [
                      [60, 0, 0.14],
                      [60, 0.15, 0.1],
                      [60, 0.27, 0.1],
                      [65, 0.4, 0.5],
                      [72, 0.95, 0.24],
                      [70, 1.2, 0.12],
                      [72, 1.33, 0.9],
                  ];
        const shift = kind === "silver" ? -2 : kind === "bronze" ? -4 : 0;
        for (const [n, at, d] of notes) {
            for (const det of [0, 7, 12]) {
                const ctx = this._ctx!;
                const o = ctx.createOscillator();
                o.type = "sawtooth";
                o.frequency.value = NOTE(n + shift + det);
                const f = ctx.createBiquadFilter();
                f.type = "lowpass";
                f.frequency.setValueAtTime(600, t0 + at);
                f.frequency.linearRampToValueAtTime(2600, t0 + at + 0.06);
                f.frequency.exponentialRampToValueAtTime(900, t0 + at + d);
                const g = ctx.createGain();
                o.connect(f);
                f.connect(g);
                g.connect(this._sfx);
                this._env(g, t0 + at, 0.02, det === 0 ? 0.09 : 0.04, d + 0.1);
                o.start(t0 + at);
                o.stop(t0 + at + d + 0.2);
            }
        }
        // timpani
        this._tone(NOTE(36 + shift), 0.5, "sine", 0.4, this._sfx, t0 + 0.4, NOTE(34));
        this._tone(NOTE(36 + shift), 0.9, "sine", 0.4, this._sfx, t0 + 1.33, NOTE(34));
    }

    // ------------------------------------------------------------------ the broadcast band
    /** The studio and live scores share a single transport. A result can outlive its event. */
    public playMusic(song: SongName | null): void {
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
        this._audience?.lull(depth, at);
    }
}
