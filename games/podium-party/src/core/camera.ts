import { Vector3, type FreeCamera } from "../engine/babylon";

export interface Shot {
    position: Vector3;
    target: Vector3;
    fov?: number;
}

export interface CameraState {
    position: Vector3;
    target: Vector3;
    fov: number;
    desiredPos: Vector3;
    desiredTarget: Vector3;
    desiredFov: number;
    shotFn: ((dt: number) => Shot) | null;
    stiffness: number;
    targetStiffness: number;
}

/** The narrowest width a shot keeps, as a multiple of its height (1: its square middle). */
export const PORTRAIT_KEEP = 1.3;

/**
 * Cinematic camera: critically damped follow of a desired position/target, screen shake and
 * FOV kicks. Gameplay code either sets static shots or provides a shot function every frame.
 */
export class CameraDirector {
    public readonly position = new Vector3(0, 10, 60);
    public readonly target = new Vector3(0, 0, 0);
    public fov = 0.8;
    /** Follow stiffness (higher = snappier). */
    public stiffness = 5;
    public targetStiffness = 7;
    private readonly _desiredPos = new Vector3();
    private readonly _desiredTarget = new Vector3();
    private _desiredFov = 0.8;
    private _shake = 0;
    private _shakeTime = 0;
    private _fovKick = 0;
    private _shotFn: ((dt: number) => Shot) | null = null;
    private _t = 0;

    constructor(private readonly _camera: FreeCamera) {
        this._desiredPos.copyFrom(this.position);
        this._desiredTarget.copyFrom(this.target);
    }

    /** Cut (snap) or move (smooth) to a static shot. */
    public shot(s: Shot, cut = false): void {
        this._shotFn = null;
        this._desiredPos.copyFrom(s.position);
        this._desiredTarget.copyFrom(s.target);
        if (s.fov) this._desiredFov = s.fov;
        if (cut) this.snap();
    }

    /** Follow a dynamic shot computed every frame. */
    public follow(fn: (dt: number) => Shot, cut = false, stiffness = 5, targetStiffness = 7): void {
        this._shotFn = fn;
        this.stiffness = stiffness;
        this.targetStiffness = targetStiffness;
        const s = fn(0);
        this._desiredPos.copyFrom(s.position);
        this._desiredTarget.copyFrom(s.target);
        if (s.fov) this._desiredFov = s.fov;
        if (cut) this.snap();
    }

    /** Everything needed to put the camera back exactly as a broadcast cutaway found it. */
    public save(): CameraState {
        return {
            position: this.position.clone(),
            target: this.target.clone(),
            fov: this.fov,
            desiredPos: this._desiredPos.clone(),
            desiredTarget: this._desiredTarget.clone(),
            desiredFov: this._desiredFov,
            shotFn: this._shotFn,
            stiffness: this.stiffness,
            targetStiffness: this.targetStiffness,
        };
    }

    public restore(s: CameraState): void {
        this.position.copyFrom(s.position);
        this.target.copyFrom(s.target);
        this.fov = s.fov;
        this._desiredPos.copyFrom(s.desiredPos);
        this._desiredTarget.copyFrom(s.desiredTarget);
        this._desiredFov = s.desiredFov;
        this._shotFn = s.shotFn;
        this.stiffness = s.stiffness;
        this.targetStiffness = s.targetStiffness;
    }

    // ------------------------------------------------------------------ between ticks
    /** how many ticks in a row have placed the camera themselves (a script riding along with an arrow) */
    private _placed = 0;
    private _snapped = false;
    private readonly _was = new Vector3();
    private readonly _wasTarget = new Vector3();
    /** How much of a tick has passed since the last one: such a camera is carried on by that much. */
    public share = 0;

    /** Called before each tick. */
    public mark(): void {
        this._placed = this._snapped ? this._placed + 1 : 0;
        this._snapped = false;
        this._was.copyFrom(this.position);
        this._wasTarget.copyFrom(this.target);
    }

    private _carry(at: Vector3, was: Vector3, out: Vector3): void {
        out.copyFrom(at);
        if (!this._snapped || this._placed < 2 || this.share <= 0 || Vector3.DistanceSquared(at, was) > 1.5) return;
        out.set(at.x + (at.x - was.x) * this.share, at.y + (at.y - was.y) * this.share, at.z + (at.z - was.z) * this.share);
    }

    public snap(): void {
        this._snapped = true;
        this.position.copyFrom(this._desiredPos);
        this.target.copyFrom(this._desiredTarget);
        this.fov = this._desiredFov;
    }

    public shake(amount: number, time = 0.35): void {
        this._shake = Math.max(this._shake, amount);
        this._shakeTime = Math.max(this._shakeTime, time);
    }

    public kickFov(amount: number): void {
        this._fovKick += amount;
    }

    /** Somebody else has the camera (capture mode): it goes exactly where this says. */
    public override: (() => Shot) | null = null;

    /** dt here is real (unscaled) time so camera motion stays smooth in slow motion. */
    public update(dt: number): void {
        this._t += dt;
        if (this.override) {
            const s = this.override();
            this.position.copyFrom(s.position);
            this.target.copyFrom(s.target);
            this.fov = s.fov ?? this.fov;
            this._camera.position.copyFrom(s.position);
            this._camera.fov = this.fov;
            this._camera.setTarget(s.target);
            return;
        }
        if (this._shotFn) {
            const s = this._shotFn(dt);
            this._desiredPos.copyFrom(s.position);
            this._desiredTarget.copyFrom(s.target);
            if (s.fov) this._desiredFov = s.fov;
        }
        const kp = 1 - Math.exp(-dt * this.stiffness);
        const kt = 1 - Math.exp(-dt * this.targetStiffness);
        Vector3.LerpToRef(this.position, this._desiredPos, kp, this.position);
        Vector3.LerpToRef(this.target, this._desiredTarget, kt, this.target);
        this.fov += (this._desiredFov - this.fov) * (1 - Math.exp(-dt * 4));
        this._fovKick *= Math.exp(-dt * 5);

        const cam = this._camera;
        this._carry(this.position, this._was, cam.position);
        this._carry(this.target, this._wasTarget, this._aim);
        if (this._shakeTime > 0) {
            this._shakeTime -= dt;
            const k = this._shake * Math.max(0, this._shakeTime) * 3;
            cam.position.x += Math.sin(this._t * 61) * k;
            cam.position.y += Math.sin(this._t * 73 + 1) * k;
            cam.position.z += Math.sin(this._t * 67 + 2) * k;
            if (this._shakeTime <= 0) this._shake = 0;
        }
        // shots are framed for landscape; a portrait phone widens the view (the fov is vertical) so
        // it keeps at least the shot's square middle instead of a sliver of it
        const fov = this.fov + this._fovKick;
        const aspect = cam.getEngine().getAspectRatio(cam);
        cam.fov = aspect < PORTRAIT_KEEP ? 2 * Math.atan((Math.tan(fov / 2) * PORTRAIT_KEEP) / aspect) : fov;
        cam.setTarget(this._aim);
    }

    private readonly _aim = new Vector3();
}
