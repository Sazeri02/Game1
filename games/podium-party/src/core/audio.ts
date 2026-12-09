/**
 * Procedural audio. No sound files: every effect and the music are synthesised with WebAudio,
 * which keeps the game self-contained.
 */
import { Band, type ThemeName } from "./band";
import { buildMaster, type MasterBus } from "./master";

type SongName = "menu" | "results" | "ceremony" | "finale";

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class AudioSystem {
    private _ctx: BaseAudioContext | null = null;
    /** Rendering offline (tools/loudness.mjs): every sound plays, there is no "running" state. */
    private _offline = false;
    private _bus!: MasterBus;
    private _master!: GainNode;
    private _sfx!: GainNode;
    private _music!: GainNode;
    private _crowdBus!: GainNode;
    private _noise!: AudioBuffer;
    private _crowdGain!: GainNode;
    private _crowdFilter!: BiquadFilterNode;
    private _crowdLevel = 0;
    private _song: SongName | null = null;
    private _songTimer: number | null = null;
    private _band: Band | null = null;
    private _bandTimer: number | null = null;
    private _bandWant: ThemeName | null = null;
    private _nextStep = 0;
    private _step = 0;
    public volumes = { master: 1, music: 0.55, sfx: 0.9 };

    /** Must be called from a user gesture before anything plays. */
    public unlock(): void {
        if (this._ctx) {
            if (this._ctx instanceof AudioContext && this._ctx.state === "suspended") void this._ctx.resume();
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
        this._offline = true;
        this._attach(ctx);
        await this._bus.ready;
    }

    private _attach(ctx: BaseAudioContext): void {
        this._ctx = ctx;
        // buses -> trim -> glue compressor -> brickwall limiter -> master volume (see master.ts)
        this._bus = buildMaster(ctx);
        this._master = this._bus.input;
        this._sfx = ctx.createGain();
        this._music = ctx.createGain();
        this._crowdBus = ctx.createGain();
        this._sfx.connect(this._master);
        this._music.connect(this._master);
        this._crowdBus.connect(this._master);
        this.applyVolumes();
        const len = ctx.sampleRate * 2;
        this._noise = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = this._noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this._startCrowdBed();
        if (this._offline) return;
        if (this._song) {
            const s = this._song;
            this._song = null;
            this.playMusic(s);
        }
        if (this._bandWant) this.playBand(this._bandWant);
    }

    /** The band engine (tools drive it directly offline). */
    public get band(): Band | null {
        if (!this._band && this._ctx) this._band = new Band(this._ctx, this._music);
        return this._band;
    }

    public applyVolumes(): void {
        if (!this._ctx) return;
        this._bus.volume.gain.value = this.volumes.master;
        this._sfx.gain.value = this.volumes.sfx;
        this._music.gain.value = this.volumes.music * 0.8;
        this._crowdBus.gain.value = this.volumes.sfx * 0.8;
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
        const ctx = this._ctx!;
        const late = ctx instanceof AudioContext ? (ctx.outputLatency || ctx.baseLatency || 0) : 0;
        return Math.max(ctx.currentTime, ctx.currentTime + Math.max(0, ahead) / Math.max(0.05, timeScale) - late);
    }

    /**
     * A rhythm cue on the audio clock: the caller knows a beat lands `ahead` seconds of game time
     * from now; once it is inside the lookahead the cue is scheduled sample-accurately for that
     * instant (zero latency), once per `key`. Returns true when it was scheduled this call.
     */
    public cue(key: string, ahead: number, timeScale: number, play: (at: number) => void, lookahead = 0.12): boolean {
        if (!this.ok || ahead > lookahead * Math.max(0.05, timeScale) || this._cued.has(key)) return false;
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
    private _startCrowdBed(): void {
        const ctx = this._ctx!;
        const src = this._noiseSrc();
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 700;
        bp.Q.value = 0.5;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1800;
        this._crowdFilter = lp;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(bp);
        bp.connect(lp);
        lp.connect(g);
        g.connect(this._crowdBus);
        src.start();
        this._crowdGain = g;
        // slow murmur modulation
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.23;
        const lfoG = ctx.createGain();
        lfoG.gain.value = 0.02;
        lfo.connect(lfoG);
        lfoG.connect(g.gain);
        lfo.start();
        this.setCrowd(this._crowdLevel);
    }

    /** Background crowd level 0..1 (0 = silent, e.g. menus). */
    public setCrowd(level: number, ramp = 0.8): void {
        this._crowdLevel = level;
        if (!this._ctx || !this._crowdGain) return;
        const v = 0.025 + level * 0.12;
        this._crowdGain.gain.setTargetAtTime(level <= 0 ? 0 : v, this.t, ramp);
        this._crowdFilter.frequency.setTargetAtTime(1200 + level * 1800, this.t, ramp);
    }

    /** A swelling roar of the crowd. */
    public cheer(level = 1, dur = 2.5): void {
        if (!this.ok) return;
        const ctx = this._ctx!;
        const t0 = this.t;
        this._burst(dur, 0.18 * level, "bandpass", 900, 1300, this._crowdBus, t0, 0.6, 0.25);
        this._burst(dur * 0.8, 0.08 * level, "bandpass", 2400, 2000, this._crowdBus, t0, 1.2, 0.3);
        // "woo" voices
        for (let i = 0; i < 6; i++) {
            const o = ctx.createOscillator();
            o.type = "sawtooth";
            const base = 280 + Math.random() * 380;
            o.frequency.setValueAtTime(base, t0);
            o.frequency.linearRampToValueAtTime(base * (1.1 + Math.random() * 0.25), t0 + 0.4 + Math.random() * 0.4);
            o.frequency.linearRampToValueAtTime(base * 0.9, t0 + dur);
            const f = ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = 800 + Math.random() * 500;
            f.Q.value = 3;
            const g = ctx.createGain();
            o.connect(f);
            f.connect(g);
            g.connect(this._crowdBus);
            this._env(g, t0 + Math.random() * 0.2, 0.3, 0.012 * level, dur * 0.8);
            o.start(t0);
            o.stop(t0 + dur + 0.6);
        }
    }

    public applause(dur = 3, level = 1): void {
        if (!this.ok) return;
        const t0 = this.t;
        const n = Math.floor(dur * 70 * level);
        for (let i = 0; i < n; i++) {
            const t = t0 + Math.random() * dur * (0.4 + 0.6 * Math.random());
            this._burst(0.02 + Math.random() * 0.02, 0.05 + Math.random() * 0.05, "highpass", 1500 + Math.random() * 2500, 1200, this._crowdBus, t, 0.7, 0.001);
        }
    }

    public aww(): void {
        if (!this.ok) return;
        const ctx = this._ctx!;
        const t0 = this.t;
        for (let i = 0; i < 6; i++) {
            const o = ctx.createOscillator();
            o.type = "sawtooth";
            const base = 330 + Math.random() * 200;
            o.frequency.setValueAtTime(base, t0);
            o.frequency.exponentialRampToValueAtTime(base * 0.62, t0 + 1.3);
            const f = ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = 700;
            f.Q.value = 2.5;
            const g = ctx.createGain();
            o.connect(f);
            f.connect(g);
            g.connect(this._crowdBus);
            this._env(g, t0, 0.15, 0.02, 1.2);
            o.start(t0);
            o.stop(t0 + 1.5);
        }
    }

    // ------------------------------------------------------------------ sfx
    public gun(): void {
        if (!this.ok) return;
        this._burst(0.35, 0.55, "lowpass", 6000, 300, this._sfx, this.t, 0.7, 0.001);
        this._tone(140, 0.25, "sine", 0.5, this._sfx, this.t, 40);
        this._burst(1.2, 0.12, "lowpass", 1400, 200, this._sfx, this.t + 0.05, 0.5, 0.05);
    }

    public horn(): void {
        if (!this.ok) return;
        for (const f of [440, 554, 659]) this._tone(f, 0.55, "square", 0.08, this._sfx, this.t, undefined, 0.01);
    }

    public step(intensity = 1, at = this.t): void {
        if (!this.ok) return;
        this._burst(0.045, 0.12 * intensity, "lowpass", 1800, 300, this._sfx, at, 0.6, 0.001);
    }

    /** A dry woodblock tock: the metronome of a rhythm (stroke ring, crossover steps). */
    public tock(pitch = 1, vol = 0.1, at = this.t): void {
        if (!this.ok) return;
        this._tone(1180 * pitch, 0.05, "sine", vol, this._sfx, at, 900 * pitch, 0.001);
        this._burst(0.02, vol * 0.6, "bandpass", 2600 * pitch, 2000 * pitch, this._sfx, at, 2, 0.001);
    }

    public whoosh(pitch = 1, vol = 0.35): void {
        if (!this.ok) return;
        this._burst(0.45, vol, "bandpass", 300 * pitch, 2400 * pitch, this._sfx, this.t, 1.4, 0.08);
    }

    public thud(vol = 0.6, at = this.t): void {
        if (!this.ok) return;
        this._tone(110, 0.22, "sine", vol, this._sfx, at, 45);
        this._burst(0.12, vol * 0.4, "lowpass", 900, 200, this._sfx, at);
    }

    public sand(): void {
        if (!this.ok) return;
        this._burst(0.5, 0.45, "lowpass", 2500, 400, this._sfx, this.t, 0.5, 0.005);
        this._tone(90, 0.2, "sine", 0.4, this._sfx, this.t, 50);
    }

    public splash(vol = 0.5): void {
        if (!this.ok) return;
        this._burst(0.6, vol, "lowpass", 4000, 250, this._sfx, this.t, 0.5, 0.004);
        for (let i = 0; i < 4; i++) this._tone(500 + Math.random() * 700, 0.08, "sine", vol * 0.15, this._sfx, this.t + 0.05 + Math.random() * 0.3, 1400);
    }

    public stroke(): void {
        if (!this.ok) return;
        this._burst(0.18, 0.16, "bandpass", 1600, 500, this._sfx, this.t, 0.8, 0.01);
    }

    public clank(): void {
        if (!this.ok) return;
        this._tone(620, 0.25, "triangle", 0.2, this._sfx, this.t, 560);
        this._tone(1240, 0.15, "sine", 0.1, this._sfx, this.t);
        this._burst(0.08, 0.2, "highpass", 3000, 2000);
    }

    public twang(): void {
        if (!this.ok) return;
        this._tone(196, 0.35, "sawtooth", 0.12, this._sfx, this.t, 180);
        this._burst(0.12, 0.2, "bandpass", 2000, 600);
    }

    public thunk(): void {
        if (!this.ok) return;
        this._tone(220, 0.12, "square", 0.12, this._sfx, this.t, 90);
        this._burst(0.08, 0.3, "lowpass", 2000, 400);
    }

    public swish(speed = 1): void {
        if (!this.ok) return;
        this._burst(0.22, 0.12 + 0.12 * speed, "bandpass", 600 + speed * 600, 1800 + speed * 1500, this._sfx, this.t, 2, 0.06);
    }

    public beep(high = false): void {
        if (!this.ok) return;
        this._tone(high ? 1320 : 880, high ? 0.35 : 0.14, "square", 0.08, this._sfx, this.t, undefined, 0.002);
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
        this._tone(660 * pitch, 0.06, "triangle", 0.12, this._sfx, at, 880 * pitch);
    }

    /**
     * The booth, as a muffled TV mumble: one short formant-filtered buzz per syllable, with the pitch
     * contour of a sentence (up for a question, up-then-down for an exclamation). Two distinct voices;
     * there is no speech, just the sound of someone talking in the next room.
     */
    public mumble(voice: "ray" | "babs", text: string): void {
        if (!this.ok) return;
        const ctx = this._ctx!;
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
                g.connect(this._sfx);
                g.gain.setValueAtTime(0.0001, t);
                g.gain.linearRampToValueAtTime(1.1, t + 0.012);
                g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
                o.start(t);
                o.stop(t + dur + 0.02);
                t += dur + 0.025;
            }
            t += 0.07;
        }
    }

    public select(): void {
        if (!this.ok) return;
        this._tone(784, 0.08, "square", 0.06, this._sfx, this.t);
        this._tone(1175, 0.12, "square", 0.06, this._sfx, this.t + 0.07);
    }

    public back(): void {
        if (!this.ok) return;
        this._tone(587, 0.08, "square", 0.05, this._sfx, this.t);
        this._tone(392, 0.12, "square", 0.05, this._sfx, this.t + 0.07);
    }

    public perfect(): void {
        if (!this.ok) return;
        [1047, 1319, 1568, 2093].forEach((f, i) => this._tone(f, 0.12, "triangle", 0.1, this._sfx, this.t + i * 0.045));
    }

    public bad(): void {
        if (!this.ok) return;
        this._tone(220, 0.3, "sawtooth", 0.08, this._sfx, this.t, 110);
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
        const seq = [72, 76, 79, 84, 79, 84, 88];
        seq.forEach((n, i) => this._tone(NOTE(n), 0.16, "square", 0.07, this._sfx, this.t + i * 0.09));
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

    // ------------------------------------------------------------------ music sequencer
    public playMusic(song: SongName | null): void {
        if (song) this.playBand(null);
        if (this._song === song) return;
        this._song = song;
        if (this._songTimer !== null) {
            clearInterval(this._songTimer);
            this._songTimer = null;
        }
        if (!song || !this._ctx) return;
        this._step = 0;
        this._nextStep = this.t + 0.1;
        this._songTimer = window.setInterval(() => this._schedule(), 25);
    }

    // ------------------------------------------------------------------ the broadcast band
    /** The house band for an event (null stops it). It is the music of a live event; menus keep the songs. */
    public playBand(theme: ThemeName | null): void {
        this._bandWant = theme;
        if (theme) this.playMusic(null);
        if (!this._ctx) return;
        if (this._bandTimer !== null) {
            clearInterval(this._bandTimer);
            this._bandTimer = null;
        }
        if (!theme) {
            this._band?.stop(0.8);
            return;
        }
        if (!this._band) this._band = new Band(this._ctx, this._music);
        const band = this._band;
        band.start(theme, this.t + 0.15);
        this._bandTimer = window.setInterval(() => band.schedule(this.t + 0.15), 25);
    }

    /** The crowd's mood (0..1) and SHOWTIME lift the band. */
    public setBandHype(h: number, showtime = false): void {
        this._band?.setHype(h, showtime);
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
        if (!this._crowdGain || this._crowdLevel <= 0) return;
        this._crowdGain.gain.setTargetAtTime((0.025 + this._crowdLevel * 0.12) * (1 - depth), at, depth > 0 ? 0.09 : 0.05);
    }

    private _schedule(): void {
        if (!this._ctx || !this._song) return;
        const song = SONGS[this._song];
        const stepDur = 60 / song.bpm / 4;
        // after the tab was hidden, don't blast all the missed notes at once
        if (this._nextStep < this.t - 0.2) this._nextStep = this.t + 0.05;
        while (this._nextStep < this.t + 0.12) {
            this._playStep(song, this._step, this._nextStep, stepDur);
            this._step++;
            this._nextStep += stepDur;
        }
    }

    private _playStep(song: Song, step: number, t: number, sd: number): void {
        const bar = Math.floor(step / 16) % song.chords.length;
        const s = step % 16;
        const chord = song.chords[bar];
        const root = song.key + chord[0];
        const out = this._music;
        // drums
        if (song.drums) {
            if (s % 4 === 0) this._kick(t);
            if (s === 4 || s === 12) this._burst(0.12, 0.16, "bandpass", 1800, 900, out, t, 0.6, 0.001);
            if (s % 2 === 0) this._burst(0.03, s % 4 === 2 ? 0.07 : 0.035, "highpass", 7000, 6000, out, t, 0.5, 0.001);
        }
        // bass
        const bassPat = song.bass;
        if (bassPat[s] !== null) {
            this._tone(NOTE(root - 24 + (bassPat[s] as number)), sd * 1.6, "triangle", 0.22, out, t);
        }
        // chord stabs / pads
        if (song.stabs.includes(s)) {
            for (const iv of chord.slice(1)) this._tone(NOTE(root + iv), sd * 1.5, "square", 0.025, out, t);
        }
        // arpeggio
        if (song.arp && s % 2 === 1) {
            const tones = chord.slice(1);
            const iv = tones[(s >> 1) % tones.length];
            this._tone(NOTE(root + 12 + iv), sd * 0.9, "triangle", 0.035, out, t);
        }
        // melody
        const mel = song.melody[(bar * 16 + s) % song.melody.length];
        if (mel !== null && mel !== undefined) {
            this._tone(NOTE(song.key + 12 + mel), sd * 1.8, "square", 0.045, out, t, undefined, 0.004);
            this._tone(NOTE(song.key + 24 + mel), sd * 1.2, "sine", 0.02, out, t);
        }
    }

    private _kick(t: number): void {
        this._tone(150, 0.16, "sine", 0.45, this._music, t, 45, 0.001);
    }
}

interface Song {
    bpm: number;
    key: number;
    chords: number[][]; // [rootOffset, ...intervals]
    bass: (number | null)[];
    stabs: number[];
    arp: boolean;
    drums: boolean;
    melody: (number | null)[];
}

const _ = null;
const SONGS: Record<SongName, Song> = {
    menu: {
        bpm: 124,
        key: 60,
        chords: [
            [0, 0, 4, 7],
            [7, 0, 4, 7],
            [9, 0, 3, 7],
            [5, 0, 4, 7],
        ],
        bass: [0, _, 12, _, 0, _, 12, 7, 0, _, 12, _, 0, 7, 12, _],
        stabs: [2, 6, 10, 14],
        arp: true,
        drums: true,
        // 4 bars x 16 steps, scale degrees in semitones from the key
        melody: [
            7, _, 9, _, 12, _, 9, 7, _, _, 4, _, 7, _, _, _,
            11, _, 9, _, 7, _, 11, _, 14, _, _, 12, _, _, 11, _,
            9, _, 12, _, 16, _, 14, 12, _, _, 9, _, 12, _, _, _,
            9, _, 7, _, 5, _, 9, _, 7, _, 4, _, 2, _, _, _,
        ],
    },
    results: {
        bpm: 104,
        key: 62,
        chords: [
            [0, 0, 4, 7],
            [5, 0, 4, 7],
            [9, 0, 3, 7],
            [7, 0, 4, 7],
        ],
        bass: [0, _, _, _, 7, _, _, _, 0, _, _, _, 7, _, 12, _],
        stabs: [0, 4, 8, 12],
        arp: true,
        drums: false,
        melody: [
            12, _, _, _, 11, _, 12, _, 14, _, _, _, 16, _, _, _,
            17, _, _, _, 16, _, 14, _, 12, _, _, _, _, _, _, _,
            16, _, _, _, 14, _, 12, _, 9, _, _, _, 12, _, _, _,
            14, _, _, _, 12, _, 11, _, 14, _, _, _, _, _, _, _,
        ],
    },
    ceremony: {
        bpm: 84,
        key: 58,
        chords: [
            [0, 0, 4, 7],
            [5, 0, 4, 9],
            [7, 0, 4, 7],
            [0, 0, 4, 7],
        ],
        bass: [0, _, _, _, _, _, _, _, 7, _, _, _, _, _, _, _],
        stabs: [0, 8],
        arp: false,
        drums: false,
        melody: [
            7, _, _, _, 12, _, _, _, 11, _, 9, _, 7, _, _, _,
            9, _, _, _, 12, _, _, _, 17, _, _, _, 16, _, _, _,
            14, _, _, _, 11, _, _, _, 14, _, 12, _, 11, _, _, _,
            12, _, _, _, _, _, _, _, 12, _, _, _, _, _, _, _,
        ],
    },
    finale: {
        bpm: 132,
        key: 65,
        chords: [
            [0, 0, 4, 7],
            [9, 0, 3, 7],
            [5, 0, 4, 7],
            [7, 0, 4, 7],
        ],
        bass: [0, _, 0, 12, 0, _, 0, 12, 0, _, 0, 12, 7, _, 12, _],
        stabs: [2, 6, 10, 14],
        arp: true,
        drums: true,
        melody: [
            12, _, 12, _, 14, _, 16, _, 19, _, _, 16, _, _, 14, _,
            12, _, 9, _, 12, _, 16, _, 14, _, _, _, 12, _, _, _,
            9, _, 12, _, 17, _, 16, _, 14, _, 12, _, 14, _, _, _,
            16, _, 14, _, 12, _, 11, _, 12, _, _, _, _, _, _, _,
        ],
    },
};
