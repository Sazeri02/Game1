import { J } from "../characters/rig";
import { IK_STRIDE, Pose } from "./pose";

/**
 * The words the clips are written in: legs, arms, torso and hips in terms that read naturally, keyframes
 * with smooth curves between them, and the parameters gameplay code drives.
 */

/** Parameters shared by every clip of an animator (driven by gameplay code). */
export interface AnimParams {
    /** Locomotion cycle phase in cycles (run/walk/swim). Driven by distance travelled. */
    phase: number;
    /** 0..1 intensity (jog -> sprint, calm -> frantic). */
    speed: number;
    /** Distance in metres per full gait cycle. */
    strideDistance?: number;
    /** Forward drive from blocks or lean, plus unstable pitch near the balance limit. */
    drive?: number;
    wobble?: number;
    /** Final reach to the pool wall or leg extension in the long jump. */
    touch?: number;
    /** Generic 0..1 control value (set progress, bow draw, flight progress...). */
    amount: number;
    /** Secondary generic value (angle, aim...). */
    aux: number;
    /** 1 or -1 for mirrored variants (lead leg etc.). */
    side: number;
}

export interface BodyDims {
    legLength: number;
    hipX: number;
    shoulderX: number;
    shoulderY: number;
    armLength: number;
    height: number;
}

export type ClipFn = (out: Pose, t: number, p: AnimParams, d: BodyDims) => void;

export interface Clip {
    fn: ClipFn;
    /** Length of a one-shot clip in seconds (looping clips ignore it). */
    duration?: number;
    loop?: boolean;
}

export const TAU = Math.PI * 2;
export const { sin, cos, max, min, abs, pow } = Math;
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (x: number) => {
    x = clamp01(x);
    return x * x * (3 - 2 * x);
};
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

// ---------------------------------------------------------------------------------------
// Semantic helpers (character faces +Z). Positive values read naturally:
//   legSwing > 0 forward, knee > 0 bent, foot > 0 toes down,
//   armSwing > 0 forward, armOut > 0 away from body, elbow > 0 bent.
// ---------------------------------------------------------------------------------------
export type Side = "L" | "R";
export const sideSign = (s: Side) => (s === "L" ? 1 : -1);

export function leg(o: Pose, s: Side, swing: number, knee: number, foot = 0, splay = 0, twist = 0): void {
    o.set(s === "L" ? J.thighL : J.thighR, -swing, twist * sideSign(s), splay * sideSign(s));
    o.set(s === "L" ? J.kneeL : J.kneeR, knee);
    o.set(s === "L" ? J.footL : J.footR, foot);
}

export function arm(o: Pose, s: Side, swing: number, out: number, elbow: number, twist = 0, wrist = 0): void {
    o.set(s === "L" ? J.shoulderL : J.shoulderR, -swing, twist * sideSign(s), out * sideSign(s));
    o.set(s === "L" ? J.elbowL : J.elbowR, -elbow);
    o.set(s === "L" ? J.handL : J.handR, wrist);
}

export function torso(o: Pose, spine: number, chest: number, neck: number, head: number, yaw = 0, headYaw = 0, roll = 0): void {
    o.set(J.spine, spine, yaw * 0.4, roll * 0.5);
    o.set(J.chest, chest, yaw * 0.6, roll * 0.5);
    o.set(J.neck, neck, headYaw * 0.4);
    o.set(J.head, head, headYaw * 0.6);
}

export const SIDES = ["L", "R"] as const;

/** Plants both feet on the ground (ankle height) at a stance width. */
export function plantFeet(o: Pose, d: BodyDims, w = 1, fwdL = 0, fwdR = 0, width = 1.15): void {
    o.setIK("legL", w, d.hipX * width, 0.1, fwdL);
    o.setIK("legR", w, -d.hipX * width, 0.1, fwdR);
}

export const hipsRest = (o: Pose, x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0) => {
    o.setHips(x, y, z);
    o.set(J.hips, pitch, yaw, roll);
};

// ---------------------------------------------------------------------------------------
// Keyframed clips with Catmull-Rom interpolation (fluid, no stop-start between keys)
// ---------------------------------------------------------------------------------------
export type KeyFn = (o: Pose, d: BodyDims, p: AnimParams) => void;
export interface Key {
    t: number;
    k: KeyFn;
}

export const kp = [new Pose(), new Pose(), new Pose(), new Pose()];

export function cr(p0: number, p1: number, p2: number, p3: number, u: number): number {
    const u2 = u * u;
    const u3 = u2 * u;
    return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

export function interpolatePoses(out: Pose, a: Pose, b: Pose, c: Pose, e: Pose, u: number): void {
    const arrays: [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array][] = [
        [out.rot, a.rot, b.rot, c.rot, e.rot],
        [out.hips, a.hips, b.hips, c.hips, e.hips],
        [out.ik, a.ik, b.ik, c.ik, e.ik],
    ];
    for (const [o, p0, p1, p2, p3] of arrays) {
        for (let i = 0; i < o.length; i++) o[i] = cr(p0[i], p1[i], p2[i], p3[i], u);
    }
    // IK weights must stay in range, and targets of limbs that are off on one side should not
    // get dragged from the origin
    for (let l = 0; l < 4; l++) {
        const i = l * IK_STRIDE;
        const w1 = b.ik[i];
        const w2 = c.ik[i];
        out.ik[i] = clamp01(w1 + (w2 - w1) * smooth(u));
        if (w1 <= 0 && w2 > 0) for (let k = 1; k < IK_STRIDE; k++) out.ik[i + k] = c.ik[i + k];
        else if (w2 <= 0 && w1 > 0) for (let k = 1; k < IK_STRIDE; k++) out.ik[i + k] = b.ik[i + k];
    }
}

export function keyed(keys: Key[], loop = false): ClipFn {
    const last = keys[keys.length - 1].t;
    return (out, t, p, d) => {
        let time = loop ? ((t % last) + last) % last : min(t, last);
        let i = 0;
        while (i < keys.length - 2 && time >= keys[i + 1].t) i++;
        const k1 = keys[i];
        const k2 = keys[i + 1];
        const idx = (n: number) => (loop ? (n + keys.length - 1) % (keys.length - 1) : Math.max(0, Math.min(keys.length - 1, n)));
        const k0 = keys[idx(i - 1)];
        const k3 = keys[idx(i + 2)];
        const u = (time - k1.t) / Math.max(1e-5, k2.t - k1.t);
        for (let n = 0; n < 4; n++) kp[n].reset();
        k0.k(kp[0], d, p);
        k1.k(kp[1], d, p);
        k2.k(kp[2], d, p);
        k3.k(kp[3], d, p);
        interpolatePoses(out, kp[0], kp[1], kp[2], kp[3], u);
    };
}

// ---------------------------------------------------------------------------------------
// Base poses
// ---------------------------------------------------------------------------------------
export const stand: KeyFn = (o, d) => {
    hipsRest(o, 0, -0.01, 0);
    torso(o, 0.03, -0.02, 0, 0);
    arm(o, "L", 0.05, 0.12, 0.15);
    arm(o, "R", 0.05, 0.12, 0.15);
    plantFeet(o, d);
};
