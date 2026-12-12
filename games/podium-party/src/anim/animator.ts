import { CLIPS, type AnimParams, type BodyDims, type ClipName } from "./clips";
import { LIMB_MASKS, MASKS, Pose } from "./pose";

interface State {
    clip: ClipName;
    /** Last sample of the clip's own controls. The incoming clip can reuse the channels. */
    params: AnimParams;
    t: number;
    w: number;
    fade: number;
    speed: number;
}

interface Overlay {
    clip: ClipName;
    t: number;
    w: number;
    target: number;
    fade: number;
    speed: number;
    mask: Float32Array;
    limbMask: Float32Array;
}

export type MaskName = keyof typeof MASKS;

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/**
 * Plays procedural clips with smooth crossfades. The base layer is a stack of states: the
 * newest fades in over the previous result; once it is fully in, older states are dropped.
 * Overlays (e.g. "carry the javelin" on top of "run") blend over masked joints.
 */
export class Animator {
    public readonly params: AnimParams = { phase: 0, speed: 0, amount: 0, aux: 0, side: 1 };
    public readonly pose = new Pose();
    private readonly _states: State[] = [];
    private readonly _overlays = new Map<string, Overlay>();
    private readonly _tmp = new Pose();

    constructor(public dims: BodyDims) {}

    public get current(): ClipName | null {
        return this._states.length ? this._states[this._states.length - 1].clip : null;
    }

    /** Time (s) the current clip has been playing. */
    public get time(): number {
        return this._states.length ? this._states[this._states.length - 1].t : 0;
    }

    /** True once a one-shot clip has reached its end. */
    public get done(): boolean {
        const s = this._states[this._states.length - 1];
        if (!s) return true;
        const c = CLIPS[s.clip] as { duration?: number; loop?: boolean };
        return !c.loop && c.duration !== undefined && s.t >= c.duration;
    }

    public play(clip: ClipName, opts: { fade?: number; speed?: number; restart?: boolean; time?: number } = {}): void {
        const top = this._states[this._states.length - 1];
        if (top && top.clip === clip && !opts.restart) {
            if (opts.speed !== undefined) top.speed = opts.speed;
            return;
        }
        const fade = opts.fade ?? 0.25;
        this._states.push({ clip, params: { ...this.params }, t: opts.time ?? 0, w: fade <= 0 ? 1 : 0, fade: Math.max(fade, 1e-3), speed: opts.speed ?? 1 });
        if (fade <= 0) {
            this._states.splice(0, this._states.length - 1);
        }
        // keep the stack short
        while (this._states.length > 4) this._states.shift();
    }

    /** Sets (or clears with clip = null) an overlay layer in a named slot. */
    public overlay(slot: string, clip: ClipName | null, opts: { mask?: MaskName; ik?: keyof typeof LIMB_MASKS; fade?: number; speed?: number; weight?: number } = {}): void {
        const existing = this._overlays.get(slot);
        if (!clip) {
            if (existing) {
                existing.target = 0;
                existing.fade = opts.fade ?? existing.fade;
            }
            return;
        }
        if (existing && existing.clip === clip) {
            existing.target = opts.weight ?? 1;
            if (opts.speed !== undefined) existing.speed = opts.speed;
            return;
        }
        this._overlays.set(slot, {
            clip,
            t: 0,
            w: existing ? existing.w * 0.5 : 0,
            target: opts.weight ?? 1,
            fade: Math.max(opts.fade ?? 0.2, 1e-3),
            speed: opts.speed ?? 1,
            mask: MASKS[opts.mask ?? "upper"],
            limbMask: LIMB_MASKS[opts.ik ?? "none"],
        });
    }

    /** The clip in an overlay slot while it is (still) weighted in, else null. */
    public overlayClip(slot: string): ClipName | null {
        const o = this._overlays.get(slot);
        return o && o.target > 0 ? o.clip : null;
    }

    /** Drops every overlay layer immediately. */
    public clearOverlays(): void {
        this._overlays.clear();
    }

    public update(dt: number): Pose {
        const out = this.pose;
        if (!this._states.length) {
            out.reset();
            return out;
        }
        // advance & fade
        for (const s of this._states) {
            s.t += dt * s.speed;
        }
        const top = this._states[this._states.length - 1];
        // A diver's fully loaded crouch must survive the first frame of flight, where
        // amount now controls tuck. Keep outgoing channels while their clocks run out.
        Object.assign(top.params, this.params);
        top.w = Math.min(1, top.w + dt / top.fade);
        if (top.w >= 1 && this._states.length > 1) {
            this._states.splice(0, this._states.length - 1);
        }
        // evaluate the stack bottom-up
        for (let i = 0; i < this._states.length; i++) {
            const s = this._states[i];
            const target = i === 0 ? out : this._tmp;
            target.reset();
            CLIPS[s.clip].fn(target, s.t, s.params, this.dims);
            if (i > 0) {
                // intermediate states also keep fading in while they are covered
                if (s !== top) s.w = Math.min(1, s.w + dt / s.fade);
                out.lerp(this._tmp, ease(s.w));
            }
        }
        // overlays
        for (const [slot, o] of this._overlays) {
            o.t += dt * o.speed;
            const step = dt / o.fade;
            o.w = o.w < o.target ? Math.min(o.target, o.w + step) : Math.max(o.target, o.w - step);
            if (o.w <= 0 && o.target <= 0) {
                this._overlays.delete(slot);
                continue;
            }
            this._tmp.reset();
            CLIPS[o.clip].fn(this._tmp, o.t, this.params, this.dims);
            out.lerpMasked(this._tmp, ease(o.w), o.mask, false, o.limbMask);
        }
        return out;
    }
}
