/**
 * Two microphone perspectives. Sport and spectators share the space in front of the camera.
 * The booth, graphics and band are on the broadcast desk, so even underwater the timing
 * instruments and commentary stay intelligible. The player faders sit after all returns.
 */
import { sample } from "./sampleBank";

export type Venue = "stadium" | "pool";

export function gain(ctx: BaseAudioContext, out: AudioNode, value = 1): GainNode {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(out);
    return g;
}

/** Modest pan positions keep cues useful when folded down to one speaker. */
export function pan(ctx: BaseAudioContext, out: AudioNode, position: number): AudioNode {
    if (!ctx.createStereoPanner || position === 0) return out;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, position));
    p.connect(out);
    return p;
}

export class BroadcastMix {
    public readonly sfx: GainNode;
    public readonly music: GainNode;
    public readonly sport: GainNode;
    public readonly crowd: GainNode;
    public readonly booth: GainNode;
    public readonly band: GainNode;

    private readonly _field: GainNode;
    private readonly _focus: BiquadFilterNode;
    private readonly _bandTone: BiquadFilterNode;
    private readonly _bandLevel: GainNode;
    private readonly _voices: GainNode;
    private readonly _room: ConvolverNode;
    private readonly _send: GainNode;
    private _venue?: Venue;
    private _slow = -1;
    private _paused = false;
    private _replay = false;
    private _under = 0;

    constructor(private readonly _ctx: BaseAudioContext, master: AudioNode, venue: Venue) {
        this.sfx = gain(_ctx, master);
        this.music = gain(_ctx, master);
        this._field = gain(_ctx, this.sfx);
        this._focus = _ctx.createBiquadFilter();
        this._focus.Q.value = -3;
        this._focus.connect(this._field);
        this.sport = gain(_ctx, this._focus);
        this.crowd = gain(_ctx, this._focus);
        this._room = _ctx.createConvolver();
        this._room.normalize = false;
        this._room.connect(this._focus);
        this._send = gain(_ctx, this._room);
        this.sport.connect(this._send);
        const distant = gain(_ctx, this._send, 0.48);
        this.crowd.connect(distant);
        this._bandTone = _ctx.createBiquadFilter();
        this._bandTone.Q.value = -2;
        this._bandTone.connect(this.music);
        this._bandLevel = gain(_ctx, this._bandTone);
        this._voices = gain(_ctx, this._bandLevel);
        this.band = gain(_ctx, this._voices);
        // Broadcast mics roll off rumble and the brittle edge of the synthetic consonants.
        const radio = _ctx.createBiquadFilter();
        radio.frequency.value = 3400;
        radio.Q.value = 0;
        radio.connect(this.sfx);
        this.booth = gain(_ctx, radio);
        this.setVenue(venue);
        this.perspective(1, false, false);
    }

    public setVenue(venue: Venue): void {
        if (this._venue === venue) return;
        this._venue = venue;
        const pool = venue === "pool";
        this._room.buffer = sample(this._ctx, `${venue}-${this._ctx.sampleRate}`);
        this._send.gain.value = pool ? 0.46 : 0.28;
        this.submerge(false);
    }

    /** Each swimmer owns a bit so one player's breakout won't clear the other player's glide. */
    public submerge(under: boolean, seat?: number): boolean {
        const mask = 1 << ((seat ?? 1) - 1);
        const next = under ? this._under | mask : seat === undefined ? 0 : this._under & ~mask;
        const changed = Boolean(next) !== Boolean(this._under);
        this._under = next;
        // Enter the common underwater perspective once, and play the breakout
        // when the last player surfaces. A second lane must not retrigger either.
        if (!changed) return false;
        this._apply();
        return true;
    }

    public perspective(rate: number, paused: boolean, replay: boolean): void {
        // Quantise the easing from the simulation. Never enqueue automation every frame at rest.
        const slow = Math.round((1 - Math.max(0, Math.min(1, rate))) * 20) / 20;
        if (this._slow === slow && this._paused === paused && this._replay === replay) return;
        this._slow = slow;
        this._paused = paused;
        this._replay = replay;
        this._apply();
    }

    private _apply(): void {
        const t = this._ctx.currentTime;
        const down = this._under && !this._replay;
        const depth = this._paused ? 1 : down ? 0.94 : this._replay ? 0.45 : this._slow;
        const top = Math.min(19000, this._ctx.sampleRate * 0.46);
        const set = (param: AudioParam, v: number) => {
            if (t === 0) param.value = v;
            else param.setTargetAtTime(v, t, 0.042);
        };
        set(this._focus.frequency, top * Math.pow(0.032, depth));
        set(this._bandTone.frequency, top * Math.pow(0.1, depth));
        set(this._field.gain, this._paused ? 0.055 : this._replay ? 0.72 : 1);
        set(this._bandLevel.gain, this._paused ? 0.19 : 1 - depth * 0.3);
        set(this.booth.gain, this._paused ? 0.15 : 1);
    }

    /** Independent gain rides so an impact can't cancel the commentator's duck. */
    public duck(amount: number, hold: number, speech = false): void {
        const fader = (speech ? this._voices : this.band).gain;
        const t = this._ctx.currentTime;
        fader.cancelScheduledValues(t);
        fader.setTargetAtTime(1 - amount, t, 0.016);
        fader.setTargetAtTime(1, t + hold, speech ? 0.17 : 0.09);
    }
}
