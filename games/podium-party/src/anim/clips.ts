import { J } from "../characters/rig";
import { runCycle } from "./locomotion";
import { IK_STRIDE, Pose, type Limb } from "./pose";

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

const TAU = Math.PI * 2;
const { sin, cos, max, min, abs, pow } = Math;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
    x = clamp01(x);
    return x * x * (3 - 2 * x);
};
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

// ---------------------------------------------------------------------------------------
// Semantic helpers (character faces +Z). Positive values read naturally:
//   legSwing > 0 forward, knee > 0 bent, foot > 0 toes down,
//   armSwing > 0 forward, armOut > 0 away from body, elbow > 0 bent.
// ---------------------------------------------------------------------------------------
type Side = "L" | "R";
const sideSign = (s: Side) => (s === "L" ? 1 : -1);

function leg(o: Pose, s: Side, swing: number, knee: number, foot = 0, splay = 0, twist = 0): void {
    o.set(s === "L" ? J.thighL : J.thighR, -swing, twist * sideSign(s), splay * sideSign(s));
    o.set(s === "L" ? J.kneeL : J.kneeR, knee);
    o.set(s === "L" ? J.footL : J.footR, foot);
}

function arm(o: Pose, s: Side, swing: number, out: number, elbow: number, twist = 0, wrist = 0): void {
    o.set(s === "L" ? J.shoulderL : J.shoulderR, -swing, twist * sideSign(s), out * sideSign(s));
    o.set(s === "L" ? J.elbowL : J.elbowR, -elbow);
    o.set(s === "L" ? J.handL : J.handR, wrist);
}

/** Front crawl. The hand catches, pulls under the shoulder and exits at the hip.
 * The high elbow leads the recovery, then unfolds just before re-entry. */
function stroke(o: Pose, s: Side, phase: number, reach: number): void {
    const u = phase - Math.floor(phase);
    const theta = u * TAU;
    const pull = smooth(seg(u, 0.07, 0.24)) * (1 - smooth(seg(u, 0.35, 0.52)));
    const recover = smooth(seg(u, 0.47, 0.72)) * (1 - smooth(seg(u, 0.75, 0.97)));
    const elbow = 0.09 + 1.08 * pull + 1.31 * recover;
    const sweep = Math.PI - theta + 0.24 * sin(theta * 2);
    const entry = sweep >= 0 ? Math.PI : -Math.PI;
    arm(o, s, sweep + (entry - sweep) * reach, 0.29 + (0.5 * recover + 0.08 * pull) * (1 - reach),
        elbow * (1 - reach), -0.25 * recover, (0.31 * pull - 0.36 * recover) * (1 - reach));
}

function torso(o: Pose, spine: number, chest: number, neck: number, head: number, yaw = 0, headYaw = 0, roll = 0): void {
    o.set(J.spine, spine, yaw * 0.4, roll * 0.5);
    o.set(J.chest, chest, yaw * 0.6, roll * 0.5);
    o.set(J.neck, neck, headYaw * 0.4);
    o.set(J.head, head, headYaw * 0.6);
}

/** Plants both feet on the ground (ankle height) at a stance width. */
function plantFeet(o: Pose, d: BodyDims, w = 1, fwdL = 0, fwdR = 0, width = 1.15): void {
    o.setIK("legL", w, d.hipX * width, 0.1, fwdL);
    o.setIK("legR", w, -d.hipX * width, 0.1, fwdR);
}

const hipsRest = (o: Pose, x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0) => {
    o.setHips(x, y, z);
    o.set(J.hips, pitch, yaw, roll);
};

// ---------------------------------------------------------------------------------------
// Keyframed clips with Catmull-Rom interpolation (fluid, no stop-start between keys)
// ---------------------------------------------------------------------------------------
type KeyFn = (o: Pose, d: BodyDims, p: AnimParams) => void;
interface Key {
    t: number;
    k: KeyFn;
}

const kp = [new Pose(), new Pose(), new Pose(), new Pose()];

function cr(p0: number, p1: number, p2: number, p3: number, u: number): number {
    const u2 = u * u;
    const u3 = u2 * u;
    return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

function interpolatePoses(out: Pose, a: Pose, b: Pose, c: Pose, e: Pose, u: number): void {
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

function keyed(keys: Key[], loop = false): ClipFn {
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
const stand: KeyFn = (o, d) => {
    hipsRest(o, 0, -0.01, 0);
    torso(o, 0.03, -0.02, 0, 0);
    arm(o, "L", 0.05, 0.12, 0.15);
    arm(o, "R", 0.05, 0.12, 0.15);
    plantFeet(o, d);
};

// ---------------------------------------------------------------------------------------
// Clips
// ---------------------------------------------------------------------------------------
/**
 * Whole-body forward pitch through the faceplant clip (e = 0..1 of the tumble): over onto the
 * hands, lower to the chest, hold, then back up.
 */
export function faceplantPitch(e: number): number {
    const sm = (x: number) => smooth(x);
    if (e < 0.24) return 1.2 * sm(e / 0.24);
    if (e < 0.44) return 1.2 + 0.14 * sm((e - 0.24) / 0.2);
    if (e < 0.58) return 1.34;
    return 1.34 * (1 - sm((e - 0.58) / 0.42));
}

/** Scratch pose for clips that start from another one. */
const fromPose = new Pose();

export const CLIPS = {
    idle: {
        loop: true,
        fn: (o, t, _p, d) => {
            const br = sin(t * 2.3);
            const sway = Math.tanh(1.9 * sin(t * 0.83 + 0.42));
            const glance = smooth(seg(sin(t * 0.76), 0.58, 0.94)) * sin(t * 0.36 + 1.1);
            hipsRest(o, 0.033 * sway, -0.025 - 0.004 * br, -0.01, 0.025, 0.045 * sway, 0.046 * sway);
            torso(o, 0.03 + 0.01 * br, -0.035 - 0.017 * br, 0.017, 0.023 * sin(t * 0.9), -0.09 * sway, 0.25 * glance, -0.083 * sway);
            arm(o, "L", 0.05 + 0.045 * sin(t * 0.8), 0.17 + 0.018 * br, 0.25 - 0.08 * sway);
            arm(o, "R", -0.01 + 0.046 * sin(t * 0.8 + 1), 0.17 + 0.018 * br, 0.25 + 0.08 * sway);
            plantFeet(o, d, 1, 0.073, -0.04, 1.31);
        },
    },

    /** Pumped-up warm up bounce on the toes, shaking out the arms. */
    ready: {
        loop: true,
        fn: (o, t, _p, d) => {
            // Light alternating bounces. Every few beats shake loose and settle.
            const phase = t * 1.22 * TAU;
            const work = 0.55 + 0.45 * sin(t * 1.8);
            const shift = sin(phase);
            const b = shift * shift * work;
            const airL = max(0, -shift) * work;
            const airR = max(0, shift) * work;
            hipsRest(o, 0.024 * shift, -0.055 + 0.082 * b, 0, 0.07, 0.09 * shift, -0.04 * shift);
            torso(o, 0.09, 0.03, -0.05, -0.04 + 0.04 * b, -0.22 * shift, 0.13 * shift + 0.09 * sin(t * 0.7));
            const shake = sin(t * 19) * (1 - work) * 0.2;
            arm(o, "L", -0.03 + shake - 0.35 * shift, 0.23, 0.35 + 0.65 * work, -0.1, -shake);
            arm(o, "R", -0.03 - shake + 0.35 * shift, 0.23, 0.35 + 0.65 * work, -0.1, shake);
            o.setIK("legL", 1, d.hipX * 1.3, 0.108 + 0.055 * b + 0.072 * airL, 0.055 - 0.09 * airL, 1, 0.4 * b + 0.24 * airL);
            o.setIK("legR", 1, -d.hipX * 1.3, 0.108 + 0.055 * b + 0.072 * airR, -0.055 - 0.09 * airR, 1, 0.4 * b + 0.24 * airR);
        },
    },

    /** Sprint start: amount 0 = "on your marks" (knee down), 1 = "set" (hips up). */
    blocks: {
        loop: true,
        fn: (o, t, p, d) => {
            const s = smooth(p.amount);
            const coil = clamp01((p.amount - 1) / 0.12);
            const br = sin(t * 3) * 0.004 * (1 - s) + sin(t * 45) * 0.003 * coil;
            const L = d.legLength;
            // hips position relative to rest: low & back for marks, higher for set
            hipsRest(o, 0, -L * (0.575 - 0.155 * s - 0.018 * coil) + br, -0.355 + 0.07 * s + 0.02 * coil, 1.21 + 0.265 * s);
            torso(o, 0.24 + 0.04 * coil, 0.12, -0.62 - 0.05 * s, -0.54 - 0.08 * s);
            // Wrists over the line and soles against the two staggered pedals.
            o.setIK("armL", 1, d.shoulderX * 1.09, 0.081, 0.04);
            o.setIK("armR", 1, -d.shoulderX * 1.09, 0.081, 0.04);
            o.set(J.handL, 0.65);
            o.set(J.handR, 0.65);
            o.setIK("legL", 1, 0.1, 0.194, -0.458, 1, 1.14);
            o.setIK("legR", 1, -0.1, 0.191, -0.106, 1, 0.89);
        },
    },

    run: { loop: true, fn: runCycle },

    walk: {
        loop: true,
        fn: (o, _t, p, _d) => {
            const th = p.phase * TAU;
            const s = sin(th);
            for (const [sd, off] of [
                ["L", 0],
                ["R", Math.PI],
            ] as [Side, number][]) {
                const a = th + off;
                const sw = sin(a);
                leg(o, sd, 0.32 * sw + 0.04, 0.1 + 0.55 * pow(max(0, cos(a + 0.3)), 1.5), 0.15 * max(0, -sw) - 0.1 * max(0, sw));
            }
            hipsRest(o, 0, -0.02 - 0.015 * (0.5 + 0.5 * cos(2 * th)), 0, 0.03, -0.07 * s, 0.025 * sin(2 * th));
            torso(o, 0.04, 0.0, 0, 0.02 * cos(2 * th), 0.12 * s, -0.04 * s);
            arm(o, "L", -0.35 * s, 0.1, 0.25 + 0.15 * max(0, -s));
            arm(o, "R", 0.35 * s, 0.1, 0.25 + 0.15 * max(0, s));
        },
    },

    /** Long jump flight: amount = flight progress (0 take-off .. 1 landing). Hitch kick then reach. */
    jumpAir: {
        loop: true,
        fn: (o, _t, p, d) => {
            const f = clamp01(p.amount);
            // Both heels eventually meet the sand. A timed reach punches them out
            // earlier and visibly changes the silhouette at the deciding moment.
            const reach = max(0.36 * smooth(seg(f, 0.57, 0.84)), smooth(seg(f, 0.82, 0.995)), smooth(p.touch ?? 0));
            // aux > 0: the hitch-kick cycle is driven by the player's taps (radians)
            const th = p.aux > 0 ? p.aux : f * TAU * 1.25;
            // hitch kick: running in the air
            const kick = 1 - reach;
            for (const [sd, off] of [
                ["L", 0],
                ["R", Math.PI],
            ] as [Side, number][]) {
                const sw = -p.side * cos(th + off);
                const swing = (0.91 * sw + 0.37) * kick + 1.45 * reach;
                const knee = (0.46 + 0.86 * max(0, sw) + 0.49 * max(0, sin(th + off))) * kick + 0.15 * reach;
                leg(o, sd, swing, knee, 0.2 * kick - 0.2 * reach, 0.05);
            }
            hipsRest(o, 0, -0.05 * reach, 0, -0.15 * kick + 0.15 * reach);
            torso(o, 0.05 * kick + 0.45 * reach, 0.05 + 0.2 * reach, -0.1 - 0.15 * reach, -0.15, 0.1 * sin(th) * kick);
            // windmill arms then reaching forward
            const wa = p.side * cos(th - 0.24);
            arm(o, "L", (1.48 * wa + 0.81) * kick + 1.5 * reach, 0.25 + 0.2 * kick, 0.36, 0);
            arm(o, "R", (-1.48 * wa + 0.81) * kick + 1.5 * reach, 0.25 + 0.2 * kick, 0.36, 0);
            void d;
        },
    },

    /**
     * Long-jump take-off on the board: the take-off foot stays planted where it struck while the free
     * knee drives up. amount = drive (0..1), aux = planted ankle ahead of the hips (m), side = take-off
     * foot (1 = left).
     */
    takeoff: {
        loop: true,
        fn: (o, _t, p, d) => {
            const k = smooth(clamp01(p.amount));
            const plant: Side = p.side >= 0 ? "L" : "R";
            const free: Side = plant === "L" ? "R" : "L";
            const limb = plant === "L" ? "legL" : "legR";
            const x = d.hipX * (plant === "L" ? 1 : -1);
            hipsRest(o, 0, -0.02, 0, -0.1);
            o.setIK(limb, 1, x, 0.11, p.aux, 1, 0);
            leg(o, free, 1.4, 1.5, 0.15);
            torso(o, -0.05, 0.05, -0.05, -0.1);
            // the arm opposite the driving knee punches up
            arm(o, plant, 1.6, 0.2, 0.7);
            arm(o, free, -0.8, 0.3, 0.5);
            // it grows out of the stride it took off from (frozen where the foot struck), the plant
            // foot pinned from the first frame so the toe stays where it was judged
            if (k < 1) {
                fromPose.reset();
                runCycle(fromPose, 0, p, d);
                // the hips sink onto the board so the struck leg can stand on it
                fromPose.hips[1] -= 0.06;
                fromPose.setIK(limb, 1, x, 0.11, p.aux, 1, 0);
                o.copyFrom(fromPose.lerp(o, k));
            }
        },
    },

    /** Landed in the sand: sit, then stand up (one-shot, 1.6 s). */
    sandLand: {
        duration: 1.8,
        fn: keyed([
            {
                t: 0,
                k: (o, d) => {
                    hipsRest(o, 0, -d.legLength * 0.62, 0.12, 0.1);
                    torso(o, 0.5, 0.25, -0.2, -0.2);
                    leg(o, "L", 1.45, 0.15, -0.2, 0.08);
                    leg(o, "R", 1.45, 0.15, -0.2, 0.08);
                    arm(o, "L", 1.3, 0.3, 0.3);
                    arm(o, "R", 1.3, 0.3, 0.3);
                },
            },
            {
                t: 0.25,
                k: (o, d) => {
                    hipsRest(o, 0, -d.legLength * 0.72, 0.18, -0.1);
                    torso(o, 0.35, 0.2, -0.15, -0.1);
                    leg(o, "L", 1.3, 0.6, -0.1, 0.12);
                    leg(o, "R", 1.3, 0.6, -0.1, 0.12);
                    arm(o, "L", 0.6, 0.5, 0.4);
                    arm(o, "R", 0.6, 0.5, 0.4);
                },
            },
            {
                t: 0.9,
                k: (o, d) => {
                    hipsRest(o, 0, -d.legLength * 0.45, 0.25, 0.6);
                    torso(o, 0.3, 0.1, -0.3, -0.2);
                    o.setIK("legL", 1, d.hipX * 1.3, 0.1, 0.32);
                    o.setIK("legR", 1, -d.hipX * 1.3, 0.1, 0.28);
                    arm(o, "L", 0.7, 0.3, 0.6);
                    arm(o, "R", 0.7, 0.3, 0.6);
                },
            },
            { t: 1.8, k: (o, d) => (stand(o, d, null as any), o.setHips(0, -0.01, 0.3), plantFeet(o, d, 1, 0.3, 0.3)) },
        ]),
    },

    /** Hurdle clearance; amount = progress over the barrier, side = lead leg (1 = left). */
    hurdle: {
        loop: true,
        fn: (o, _t, p, _d) => {
            const f = clamp01(p.amount);
            const high = smooth(seg(f, 0, 0.32)) * (1 - smooth(seg(f, 0.57, 0.97)));
            const kick = smooth(seg(f, 0.12, 0.4));
            const down = smooth(seg(f, 0.48, 1));
            const sweep = smooth(seg(f, 0.19, 0.69));
            const fold = smooth(seg(f, 0.03, 0.38)) * (1 - smooth(seg(f, 0.65, 1)));
            const lead: Side = p.side >= 0 ? "L" : "R";
            const trail: Side = lead === "L" ? "R" : "L";
            // Drive the knee first, unfold the calf, then snap down for a running landing.
            const pitch = 0.09 + 0.16 * high;
            const lift = 0.95 + 0.84 * high - 0.51 * down;
            const bend = 1.38 - 1.26 * kick + 0.27 * down;
            leg(o, lead, lift, bend, 0.02 + 0.03 * high, 0.04);
            const drag = clamp01(p.aux);
            leg(o, trail, -0.51 + 1.53 * sweep * (1 - 0.72 * drag), (0.38 + 1.71 * fold + 1.05 * down) * (1 - 0.58 * drag), 0.42, 1.23 * fold * (1 - drag), -0.57 * fold);
            const side = sideSign(lead);
            hipsRest(o, -0.018 * side * high, -0.028 * down, 0, pitch, side * (-0.16 * high + 0.14 * down), 0.07 * side * fold);
            torso(o, 0.24 + 0.29 * high, 0.07 + 0.19 * high, -0.14 - 0.19 * high, -0.09 - 0.24 * high, side * 0.29 * high, -side * 0.13 * high);
            // The far hand punches across the lead knee, then swings back on touchdown.
            arm(o, trail, 0.91 + 1.41 * high - 1.31 * down, 0.17, 0.98 - 0.82 * high, -0.39 * high);
            arm(o, lead, -0.74 + 0.45 * high + 1.79 * down, 0.29 + 0.68 * high, 1.13 + 0.32 * down);
        },
    },

    /** Upper-body overlay: right hand carries the javelin above the shoulder. */
    javelinCarry: {
        loop: true,
        fn: (o, _t, p, d) => {
            torso(o, 0.08, 0.02, -0.05, -0.05, -0.15);
            o.setIK("armR", 1, -d.shoulderX - 0.03, d.shoulderY + 0.17, -0.08);
            o.set(J.handR, -0.4);
            const s = sin(p.phase * TAU);
            arm(o, "L", 0.9 * s + 0.2, 0.2, 1.2);
        },
    },

    /** Javelin throw sequence (one-shot). p.aux = release angle bias. */
    javelinThrow: {
        duration: 1.5,
        fn: keyed([
            {
                t: 0,
                k: (o, d) => {
                    hipsRest(o, 0, -0.05, 0, -0.05, -0.5);
                    torso(o, -0.2, -0.1, 0, 0.05, -0.7, 0.9);
                    o.setIK("armR", 1, -d.shoulderX - 0.18, d.shoulderY + 0.04, -0.42);
                    arm(o, "L", 1.4, 0.3, 0.3);
                    leg(o, "L", 0.5, 0.15, -0.1);
                    leg(o, "R", -0.3, 0.4, 0.2);
                },
            },
            {
                t: 0.22,
                k: (o, d) => {
                    hipsRest(o, 0, -0.12, 0.05, -0.15, -0.55);
                    torso(o, -0.35, -0.15, 0.05, 0.1, -0.85, 1.0);
                    o.setIK("armR", 1, -d.shoulderX - 0.22, d.shoulderY - 0.02, -0.48);
                    arm(o, "L", 1.6, 0.4, 0.2);
                    leg(o, "L", 0.75, 0.1, -0.15);
                    leg(o, "R", -0.15, 0.7, 0.3);
                },
            },
            {
                t: 0.38,
                k: (o, d) => {
                    hipsRest(o, 0, -0.08, 0.1, 0.15, 0.1);
                    torso(o, 0.15, 0.1, -0.1, -0.15, 0.3, 0.0);
                    o.setIK("armR", 1, -d.shoulderX * 0.5, d.shoulderY + 0.42, 0.18);
                    arm(o, "L", 0.2, 0.6, 1.2);
                    leg(o, "L", 0.55, 0.15, -0.1);
                    leg(o, "R", -0.4, 0.6, 0.3);
                },
            },
            {
                t: 0.55,
                k: (o, d) => {
                    hipsRest(o, 0, -0.1, 0.15, 0.35, 0.35);
                    torso(o, 0.45, 0.25, -0.2, -0.2, 0.6, -0.3);
                    o.setIK("armR", 1, d.shoulderX * 0.2, d.shoulderY - 0.3, 0.38);
                    arm(o, "L", -0.4, 0.5, 1.0);
                    leg(o, "L", 0.3, 0.3, 0);
                    leg(o, "R", 0.2, 1.1, 0.4);
                },
            },
            {
                t: 0.95,
                k: (o, d) => {
                    hipsRest(o, 0, -0.06, 0.22, 0.2, 0.2);
                    torso(o, 0.25, 0.1, -0.1, -0.25, 0.2, -0.1);
                    arm(o, "R", 0.5, 0.2, 0.5);
                    arm(o, "L", -0.2, 0.3, 0.6);
                    o.setIK("legL", 1, d.hipX * 1.4, 0.1, 0.05);
                    o.setIK("legR", 1, -d.hipX * 1.2, 0.1, 0.35);
                },
            },
            {
                t: 1.5,
                k: (o, d) => {
                    hipsRest(o, 0, -0.03, 0.22, 0.05, 0.1);
                    torso(o, 0.1, 0.0, -0.1, -0.2, 0, 0);
                    arm(o, "R", 0.2, 0.15, 0.4);
                    arm(o, "L", 0.1, 0.15, 0.4);
                    o.setIK("legL", 1, d.hipX * 1.3, 0.1, 0.05);
                    o.setIK("legR", 1, -d.hipX * 1.2, 0.1, 0.35);
                },
            },
        ]),
    },

    /**
     * Hammer spin: arms extended holding the handle. p.aux = hammer angle relative to the body
     * facing (radians), p.speed = spin intensity (more lean back when faster).
     */
    hammerSpin: {
        loop: true,
        fn: (o, _t, p, d) => {
            const a = p.aux;
            const k = clamp01(p.speed);
            const reach = d.armLength * 0.92 + 0.05;
            // handle position on a tilted circle in front of the body
            const lowPoint = cos(a);
            const hx = sin(a) * reach * 0.85;
            const hz = 0.12 + max(0.05, cos(a)) * reach * 0.8;
            const hy = d.shoulderY - 0.25 - 0.18 * lowPoint * (0.6 + 0.4 * k);
            o.setIK("armL", 1, hx + 0.03, hy, hz);
            o.setIK("armR", 1, hx - 0.03, hy, hz);
            // footwork, once per turn (p.phase = turns): the left foot is the pivot, back on its
            // heel for the first half and up on the ball for the second; the right foot is down
            // for the double support, then lifts and sweeps round the left before it lands again
            const ph = ((p.phase % 1) + 1) % 1;
            const sw = ph > 0.42 ? (ph - 0.42) / 0.58 : 0;
            const lift = sin(sw * Math.PI);
            const ball = smooth(seg(ph, 0.4, 0.55)) * (1 - smooth(seg(ph, 0.9, 1)));
            const drop = 0.04 * k * (1 - lift);
            hipsRest(o, 0, -0.08 - 0.06 * k - drop, -0.04 * k, -0.12 * k, sin(a) * 0.15 + 0.12 * lift, 0);
            torso(o, -0.08 - 0.08 * k, 0.04, -0.05, 0.0, sin(a) * 0.35, sin(a) * 0.25, -sin(a) * 0.1);
            o.setIK("legL", 1, d.hipX * 1.4, 0.1 + 0.045 * ball, 0.02, 1, -0.28 * (1 - ball) * (1 - lift) + 0.5 * ball);
            o.setIK("legR", 1, -d.hipX * (1.5 - 0.35 * lift), 0.1 + (0.12 + 0.08 * k) * lift, -0.02 - 0.16 * lift * cos(sw * Math.PI * 0.5), 1, 0.35 * lift);
        },
    },

    /** Hammer release & follow-through (one-shot). */
    hammerRelease: {
        duration: 1.2,
        fn: keyed([
            {
                t: 0,
                k: (o, d) => {
                    hipsRest(o, 0, -0.12, 0, -0.15, 0);
                    torso(o, -0.15, 0.05, -0.05, 0);
                    o.setIK("armL", 1, 0.02, d.shoulderY - 0.45, 0.45);
                    o.setIK("armR", 1, -0.02, d.shoulderY - 0.45, 0.45);
                    // both feet down, wide: the left heel digs in to brace the block
                    o.setIK("legL", 1, d.hipX * 1.55, 0.1, 0.04, 1, -0.12);
                    o.setIK("legR", 1, -d.hipX * 1.55, 0.1, -0.04);
                },
            },
            {
                t: 0.25,
                k: (o, d) => {
                    hipsRest(o, 0, 0.02, 0, -0.25, 0.4);
                    torso(o, -0.35, -0.2, 0.15, 0.25, 0.5, 0.6);
                    o.setIK("armL", 1, 0.25, d.shoulderY + 0.4, 0.25);
                    o.setIK("armR", 1, 0.15, d.shoulderY + 0.4, 0.25);
                    // the release: a straight left leg braced on its heel, the right foot driving
                    // round on the ball
                    o.setIK("legL", 1, d.hipX * 1.55, 0.1, 0.04, 1, -0.16);
                    o.setIK("legR", 1, -d.hipX * 1.4, 0.15, -0.06, 1, 0.6);
                },
            },
            {
                t: 0.6,
                k: (o, d) => {
                    hipsRest(o, 0, -0.02, 0, -0.05, 0.9);
                    torso(o, 0.0, 0.0, -0.05, -0.05, 0.4, -0.9);
                    arm(o, "L", 0.6, 0.6, 0.4);
                    arm(o, "R", 0.4, 0.5, 0.4);
                    o.setIK("legL", 1, d.hipX * 1.2, 0.1, 0.12);
                    o.setIK("legR", 1, -d.hipX * 1.6, 0.1, -0.1);
                },
            },
            {
                t: 1.2,
                k: (o, d) => {
                    stand(o, d, null as any);
                    o.set(J.hips, 0, 0.6, 0);
                    torso(o, 0.05, 0, 0, -0.05, 0.2, -0.6);
                },
            },
        ]),
    },

    /** The flip is a tight somersault. The root supplies the rotation about the hips. */
    flipTurn: {
        loop: true,
        fn: (o, _t, p) => {
            const f = smooth(p.amount);
            hipsRest(o, 0, 0, 0, Math.PI / 2 + 0.13 * f);
            torso(o, 0.42 * f, 0.34 * f, -0.22 + 0.43 * f, 0.16 * f);
            arm(o, "L", 0.33 * f, 0.25, 0.36 + 0.58 * f);
            arm(o, "R", 0.33 * f, 0.25, 0.36 + 0.58 * f);
            leg(o, "L", 1.79 * f, 2.27 * f, 0.84 - 0.55 * f, 0.12 * f);
            leg(o, "R", 1.79 * f, 2.27 * f, 0.84 - 0.55 * f, 0.12 * f);
        },
    },
    /**
     * The flip turn's push (amount 0: coiled on the wall, soles flat against it; 1: streamlined, the
     * dive's last frame). The body lies along the hips' pitch, arms locked overhead.
     */
    wallPush: {
        loop: true,
        fn: (o, _t, p) => {
            const k = smooth(clamp01(p.amount));
            const c = 1 - k;
            hipsRest(o, 0, 0, 0, Math.PI / 2 + 0.25);
            torso(o, -0.15 * c, 0, -0.2, 0);
            arm(o, "L", Math.PI, 0.32, 0);
            arm(o, "R", Math.PI, 0.32, 0);
            leg(o, "L", 1.2 * c, 2.2 * c, 0.9 * k - 1.25 * c);
            leg(o, "R", 1.2 * c, 2.2 * c, 0.9 * k - 1.25 * c);
        },
    },
    /** Front crawl. The ribcage rolls around the long axis of the body. */
    swim: {
        loop: true,
        fn: (o, _t, p, _d) => {
            const th = p.phase * TAU;
            const k = clamp01(p.speed);
            const touch = p.touch ?? 0;
            const breath = p.aux * (1 - touch);
            const roll = -0.46 * sin(th - 0.28) * (1 - touch) + 0.28 * breath;
            hipsRest(o, 0, 0, 0, Math.PI / 2 - 0.045, 0, 0.035 * sin(th));
            // Sight the wall on the last stroke so the hand leads the forehead.
            torso(o, -0.045 - 0.09 * abs(breath), 0.025, -0.34 - 0.23 * touch, -0.16 - 0.23 * touch, roll, 1.16 * breath - 0.4 * roll);
            stroke(o, "L", p.phase, p.side > 0 ? touch : 0);
            stroke(o, "R", p.phase + 0.5, p.side < 0 ? touch : 0);
            // Three kicks per arm. The knee trails the thigh and the ankle trails the knee.
            const kick = sin(th * 3) * (0.15 + 0.13 * k);
            const bend = sin(th * 3 - 1.1);
            leg(o, "L", 0.12 + kick, 0.09 + 0.39 * max(0, bend), 1.0 + 0.14 * bend, 0.04);
            leg(o, "R", 0.12 - kick, 0.09 + 0.39 * max(0, -bend), 1.0 - 0.14 * bend, 0.04);
        },
    },

    /** Swimming start dive; amount 0 = crouched on the block, 1 = fully streamlined. */
    dive: {
        loop: true,
        fn: (o, _t, p, d) => {
            const f = clamp01(p.amount);
            const crouch = 1 - smooth(seg(f, 0, 0.32));
            const stream = smooth(seg(f, 0.06, 0.39));
            const descend = smooth(seg(f, 0.28, 0.84));
            hipsRest(o, 0, -d.legLength * 0.39 * crouch, -0.04 * crouch, 1.18 + 0.64 * descend);
            torso(o, 0.31 * crouch, 0.24 * crouch, -0.46 * crouch - 0.19 * stream, -0.36 * crouch);
            arm(o, "L", 1.28 + (Math.PI - 1.28) * stream, 0.32, 0.25 * crouch);
            arm(o, "R", 1.28 + (Math.PI - 1.28) * stream, 0.32, 0.25 * crouch);
            leg(o, "L", 0.3 * crouch, 0.45 * crouch, 0.95);
            leg(o, "R", 0.45 * crouch, 0.6 * crouch, 0.95);
            o.setIK("legL", crouch, d.hipX * 1.3, 0.12, 0.16, 1, 0.11);
            o.setIK("legR", crouch, -d.hipX * 1.3, 0.18, -0.2, 1, 0.87);
        },
    },

    /** Archery: bow arm (left) pointing at the target, p.amount = string draw 0..1. */
    bowDraw: {
        loop: true,
        fn: (o, t, p, d) => {
            const f = smooth(p.amount);
            const br = sin(t * 2.2) * 0.008;
            hipsRest(o, 0, -0.02, 0, 0, -0.1);
            torso(o, 0.0, -0.03 - br, 0.05, 0.08, 0.15, 1.2, 0.04);
            // bow hand at shoulder height straight out to the left (+X = toward the target)
            const bowX = d.shoulderX + d.armLength * 0.98;
            o.setIK("armL", 1, bowX, d.shoulderY + 0.03 + p.aux, 0.04);
            o.set(J.handL, 0, 0, 0);
            // string hand from the bow to the anchor under the chin
            const sx = bowX - 0.05 + (0.02 - (bowX - 0.05)) * f;
            o.setIK("armR", 1, sx, d.shoulderY + 0.04 + 0.04 * f + p.aux * (1 - f), 0.06 + 0.12 * f);
            plantFeet(o, d, 1, 0, 0, 1.6);
        },
    },

    /** Victory jump with fists in the air (loop). */
    celebrateJump: {
        loop: true,
        fn: keyed(
            [
                {
                    t: 0,
                    k: (o, d) => {
                        hipsRest(o, 0, -0.16, 0, 0.25);
                        torso(o, 0.2, 0.1, -0.2, -0.1);
                        arm(o, "L", 0.3, 0.4, 1.4);
                        arm(o, "R", 0.3, 0.4, 1.4);
                        plantFeet(o, d);
                    },
                },
                {
                    t: 0.22,
                    k: (o) => {
                        hipsRest(o, 0, 0.32, 0, -0.1);
                        torso(o, -0.1, -0.1, 0.1, 0.15);
                        arm(o, "L", 2.9, 0.35, 0.3);
                        arm(o, "R", 2.9, 0.35, 0.3);
                        leg(o, "L", 0.3, 1.2, 0.4, 0.1);
                        leg(o, "R", 0.1, 0.9, 0.4, 0.1);
                    },
                },
                {
                    t: 0.42,
                    k: (o) => {
                        hipsRest(o, 0, 0.22, 0, -0.05);
                        torso(o, -0.05, -0.05, 0.1, 0.1);
                        arm(o, "L", 2.7, 0.45, 0.6);
                        arm(o, "R", 2.7, 0.45, 0.6);
                        leg(o, "L", 0.1, 0.4, 0.4);
                        leg(o, "R", 0.1, 0.4, 0.4);
                    },
                },
                {
                    t: 0.62,
                    k: (o, d) => {
                        hipsRest(o, 0, -0.14, 0, 0.2);
                        torso(o, 0.15, 0.1, -0.15, -0.05);
                        arm(o, "L", 0.6, 0.5, 1.3);
                        arm(o, "R", 0.6, 0.5, 1.3);
                        plantFeet(o, d);
                    },
                },
                {
                    t: 0.9,
                    k: (o, d) => {
                        hipsRest(o, 0, -0.16, 0, 0.25);
                        torso(o, 0.2, 0.1, -0.2, -0.1);
                        arm(o, "L", 0.3, 0.4, 1.4);
                        arm(o, "R", 0.3, 0.4, 1.4);
                        plantFeet(o, d);
                    },
                },
            ],
            true
        ),
    },

    /** Arms out "aeroplane" celebration, banking side to side. */
    celebrateAirplane: {
        loop: true,
        fn: (o, t, _p, d) => {
            const b = sin(t * 2.5);
            const shift = sin(t * 1.18 * TAU);
            hipsRest(o, 0.04 * shift - 0.025 * b, -0.068 + 0.036 * abs(shift), 0, 0.15, 0, 0.1 * b);
            torso(o, 0.15, 0.05, -0.1, -0.15, 0, -0.38 * b, 0.31 * b);
            arm(o, "L", 0.15, 1.51 + 0.09 * b, 0.1, -0.3, 0.24 + 0.18 * b);
            arm(o, "R", 0.15, 1.51 - 0.09 * b, 0.1, -0.3, 0.24 - 0.18 * b);
            const liftL = max(0, -shift);
            const liftR = max(0, shift);
            o.setIK("legL", 1, d.hipX * 1.3, 0.101 + 0.23 * liftL, -0.18 * liftL, 1, 0.6 * liftL);
            o.setIK("legR", 1, -d.hipX * 1.3, 0.101 + 0.23 * liftR, -0.18 * liftR, 1, 0.6 * liftR);
        },
    },

    /** Double bicep flex with a bounce. */
    celebrateFlex: {
        loop: true,
        fn: (o, t, _p, d) => {
            const b = smooth(abs(sin(t * 3.2 + 0.5)));
            const turn = sin(t * 1.6);
            hipsRest(o, 0.026 * turn, -0.09 + 0.05 * b, 0, 0.06, 0.11 * turn);
            torso(o, -0.04, -0.11 - 0.09 * b, 0.06, 0.055, 0.16 * turn, 0.11 * turn, 0.045 * turn);
            // Turn the elbow hinge outward so both fists come up above the biceps.
            arm(o, "L", 1.35 + 0.2 * b, 0.08, 1.69 + 0.25 * b, 1.4, -0.13);
            arm(o, "R", 1.35 + 0.2 * b, 0.08, 1.69 + 0.25 * b, 1.4, -0.13);
            plantFeet(o, d, 1, 0.04, -0.04, 1.85);
        },
    },

    /** A disco two-step with a diagonal reach and a toe tap on the off beat. */
    celebrateDance: {
        loop: true,
        fn: (o, t, _p, d) => {
            const beat = t * 2.02 * Math.PI;
            const s = sin(beat);
            const b = s * s;
            const highL = smooth(seg(sin(beat - 0.2), -0.55, 0.92));
            const highR = smooth(seg(-sin(beat - 0.2), -0.55, 0.92));
            hipsRest(o, 0.074 * s, -0.13 + 0.072 * b, 0, 0.05, 0.29 * s, 0.16 * s);
            torso(o, 0.044, -0.1 * b, 0, 0.068 * sin(2 * beat - 0.9), -0.49 * s, 0.35 * s, -0.31 * s);
            arm(o, "L", 0.2 + 2.1 * highL, 0.25 + 0.31 * highL, 1.39 - 1.26 * highL, highL - 0.33);
            arm(o, "R", 0.2 + 2.1 * highR, 0.25 + 0.31 * highR, 1.39 - 1.26 * highR, highR - 0.33);
            const stepL = max(0, -s);
            const stepR = max(0, s);
            o.setIK("legL", 1, d.hipX * 1.61 + 0.13 * stepL, 0.101 + 0.094 * stepL, 0.11 * stepL, 1, 0.64 * stepL);
            o.setIK("legR", 1, -d.hipX * 1.61 - 0.13 * stepR, 0.101 + 0.094 * stepR, 0.11 * stepR, 1, 0.64 * stepR);
        },
    },

    /** Hands on head in disbelief. */
    sadHands: {
        loop: true,
        fn: (o, t, _p, d) => {
            const br = sin(t * 2.8);
            hipsRest(o, 0, -0.02, 0, -0.02, 0.1 * sin(t * 0.6));
            torso(o, -0.05 + 0.015 * br, -0.08, 0.1, 0.2, 0.1 * sin(t * 0.6), 0.25 * sin(t * 0.9));
            o.setIK("armL", 1, 0.17, d.shoulderY + 0.47, 0.02);
            o.setIK("armR", 1, -0.17, d.shoulderY + 0.47, 0.02);
            plantFeet(o, d, 1, 0.03, -0.03);
        },
    },

    /** Bent over, hands on knees, panting. */
    tired: {
        loop: true,
        fn: (o, t, _p, d) => {
            const br = sin(t * 7);
            hipsRest(o, 0, -0.12 + 0.01 * br, -0.08, 0.35);
            torso(o, 0.35 + 0.03 * br, 0.15, -0.4, -0.25);
            o.setIK("armL", 1, d.hipX * 1.6, d.legLength * 0.55, 0.16);
            o.setIK("armR", 1, -d.hipX * 1.6, d.legLength * 0.55, 0.16);
            plantFeet(o, d, 1, 0.05, 0.05, 1.5);
        },
    },

    /** Friendly wave with the right arm. */
    wave: {
        loop: true,
        fn: (o, t, _p, d) => {
            const w = sin(t * 9.2);
            const tilt = sin(t * 3.1);
            hipsRest(o, 0.015 + 0.018 * tilt, -0.029 - 0.012 * tilt, 0, 0.02, 0.06, 0.035);
            torso(o, 0, -0.059, 0.025, 0.04 + 0.044 * tilt, 0.09, -0.14, -0.085);
            arm(o, "R", 2.06 + 0.14 * w, 0.16, 0.96 + 0.32 * w, 1.19, 0.31 * sin(t * 9.2 - 0.5));
            arm(o, "L", -0.09, 0.17, 0.42 + 0.07 * tilt);
            plantFeet(o, d, 1, 0.075, -0.04, 1.31);
        },
    },

    /** Proud podium stance: one arm raised high, waving gently. */
    podium: {
        loop: true,
        fn: (o, t, p, d) => {
            const w = sin(t * 2.4);
            const up = clamp01(p.amount);
            const gold = p.side > 0 ? up : 0;
            hipsRest(o, 0.014 * w, -0.022 + 0.008 * w, 0, 0, 0.047 * w);
            torso(o, -0.026, -0.068, 0.04, 0.03, 0.045 * w, 0.23 * sin(t * 1.1));
            arm(o, "R", 1.35 + 0.97 * up + 0.11 * w, 0.22, 1.04 - 0.83 * up + 0.11 * w, 1.2, 0.21 * sin(6 * t));
            arm(o, "L", 0.05 + 2.19 * gold, 0.17 + 0.05 * gold, 0.26 + 0.09 * w, 1.15 * gold);
            plantFeet(o, d, 1, 0.04, -0.04, 1.4);
        },
    },

    /** Applause. */
    clap: {
        loop: true,
        fn: (o, t, _p, d) => {
            const c = abs(sin(t * (8.55 + d.hipX * 6)));
            const sway = sin(t * 2.1);
            const spread = 0.036 + 0.129 * c;
            const y = d.shoulderY - 0.13 + 0.033 * sway;
            hipsRest(o, 0.013 * sway, -0.025 - 0.012 * c, 0, 0, 0.05 * sway);
            torso(o, 0.03, -0.04, 0, 0.04 * c, 0.045 * sway, 0.09 * sway);
            o.setIK("armL", 1, spread, y, 0.29);
            o.setIK("armR", 1, -spread, y - 0.015, 0.29);
            plantFeet(o, d, 1, 0.042, -0.037, 1.35);
        },
    },

    /** Stumble after clipping a hurdle (one-shot). */
    stumble: {
        duration: 0.7,
        fn: keyed([
            {
                t: 0,
                k: (o) => {
                    hipsRest(o, 0, -0.05, 0, 0.2);
                    torso(o, 0.3, 0.1, -0.2, -0.1);
                    leg(o, "L", 0.4, 0.5, 0.1);
                    leg(o, "R", -0.3, 0.6, 0.2);
                    arm(o, "L", 0.3, 0.6, 0.6);
                    arm(o, "R", 0.3, 0.6, 0.6);
                },
            },
            {
                t: 0.25,
                k: (o) => {
                    hipsRest(o, 0, -0.12, 0, 0.55, 0.2, 0.15);
                    torso(o, 0.5, 0.2, -0.3, -0.2, 0.2, 0, 0.2);
                    leg(o, "L", 0.7, 1.0, 0.2);
                    leg(o, "R", -0.5, 0.4, 0.3);
                    arm(o, "L", 1.2, 1.1, 0.4);
                    arm(o, "R", -0.5, 1.2, 0.3);
                },
            },
            {
                t: 0.7,
                k: (o) => {
                    hipsRest(o, 0, -0.06, 0, 0.25);
                    torso(o, 0.3, 0.1, -0.2, -0.1);
                    leg(o, "L", 0.3, 0.6, 0.1);
                    leg(o, "R", -0.2, 0.5, 0.2);
                    arm(o, "L", -0.3, 0.2, 1.3);
                    arm(o, "R", 0.4, 0.2, 1.3);
                },
            },
        ]),
    },

    /**
     * Over-leaned out of the blocks (one-shot, 1 s; the race pitches the whole body with
     * faceplantPitch on the same clock): arms thrown out ahead, a two-handed catch on the track,
     * elbows giving until the chest meets the track, then a push back up into the run.
     */
    faceplant: {
        duration: 1.0,
        fn: (o, t, _p, d) => {
            const e = clamp01(t);
            const P = faceplantPitch(e);
            const plant = smooth(seg(e, 0.12, 0.24)) * (1 - smooth(seg(e, 0.72, 0.9)));
            const give = smooth(seg(e, 0.26, 0.44)) * (1 - smooth(seg(e, 0.56, 0.74)));
            const rise = smooth(seg(e, 0.6, 1));
            // hands under the shoulders on the track: in the pitched body that is straight ahead
            // of the shoulders, as far as the lean puts the ground (elbows bend as it gets closer)
            const hy = d.shoulderY - 0.04;
            const hz = Math.min(d.armLength * 1.05, hy / Math.tan(Math.max(0.35, P)));
            hipsRest(o, 0, -0.05 - 0.05 * give + 0.03 * rise, 0, 0.15 * (1 - rise));
            // the head comes up off the track; the back arches a little on the catch
            torso(o, 0.05 - 0.15 * give, 0.05 - 0.1 * give, -0.35 * plant, -0.45 * plant - 0.25 * give);
            for (const s of [1, -1]) {
                const x = s * (d.shoulderX + 0.06 + 0.05 * give);
                const reach = 1 - plant;
                o.setIK(s === 1 ? "armL" : "armR", 1, x, hy + 0.12 * reach, hz + 0.08 * reach, -1);
            }
            // legs: trailing as the body goes down, then a knee comes through to stand up
            leg(o, "L", -0.25 + 0.9 * rise, 0.3 + 0.9 * rise * (1 - rise) * 2, 0.4 * (1 - rise));
            leg(o, "R", -0.4 + 0.3 * rise, 0.25, 0.5 * (1 - rise));
        },
    },

    /** Finish-line dip: chest thrown forward, arms swept back. */
    dip: {
        loop: true,
        fn: (o, t) => {
            // The judging interval is 0.15–0.4 s. The arms follow the chest.
            const drive = smooth(seg(t, 0, 0.15)) * (1 - smooth(seg(t, 0.4, 0.57)));
            const trail = smooth(seg(t, 0.035, 0.175)) * (1 - smooth(seg(t, 0.43, 0.61)));
            torso(o, 0.26 + 0.36 * drive, 0.14 + 0.23 * drive, -0.22 - 0.2 * drive, -0.19 - 0.13 * drive, -0.12 * drive, 0.09 * drive);
            arm(o, "L", -0.42 - 0.57 * trail, 0.35 + 0.16 * trail, 0.73 - 0.56 * trail);
            arm(o, "R", 0.4 - 1.17 * trail, 0.29 + 0.14 * trail, 1.0 - 0.79 * trail);
        },
    },

    /** Watching a throw fly, hand shading the eyes. */
    watch: {
        loop: true,
        fn: (o, t, _p, d) => {
            hipsRest(o, 0, -0.02, 0, 0.05);
            torso(o, 0.08, 0.02, -0.05, -0.15 + 0.03 * sin(t * 1.5), 0, 0);
            o.setIK("armR", 1, -0.08, d.shoulderY + 0.36, 0.25);
            arm(o, "L", 0.1, 0.2, 0.4);
            plantFeet(o, d, 1, 0.12, -0.05, 1.4);
        },
    },

    /** Platform diver at the edge: up on the toes, arms stretched overhead, settling. */
    platformStand: {
        loop: true,
        fn: (o, t, _p, d) => {
            const br = sin(t * 2.1);
            hipsRest(o, 0, 0.03 + 0.004 * br, 0, -0.02);
            torso(o, -0.03, -0.04 - 0.012 * br, 0.04, 0.06);
            arm(o, "L", 2.95, 0.12 + 0.02 * br, 0.05);
            arm(o, "R", 2.95, 0.12 + 0.02 * br, 0.05);
            o.setIK("legL", 1, d.hipX * 0.7, 0.155, 0.02, 1, 0.45);
            o.setIK("legR", 1, -d.hipX * 0.7, 0.155, 0.02, 1, 0.45);
        },
    },

    /** Loading the spring: amount 0 = tall, 1 = deep crouch with the arms swung back. */
    platformSpring: {
        loop: true,
        fn: (o, t, p, d) => {
            const f = smooth(p.amount);
            const tremble = sin(t * 31) * 0.01 * f;
            hipsRest(o, 0, 0.03 - d.legLength * 0.4 * f, -0.08 * f, 0.5 * f);
            torso(o, 0.3 * f, 0.2 * f, -0.3 * f, -0.25 * f + tremble);
            const sw = 2.95 - 3.7 * f;
            arm(o, "L", sw, 0.12 + 0.1 * f, 0.05 + 0.25 * f);
            arm(o, "R", sw, 0.12 + 0.1 * f, 0.05 + 0.25 * f);
            o.setIK("legL", 1, d.hipX * 0.7, 0.155 - 0.055 * f, 0.02 - 0.05 * f, 1, 0.45 * (1 - f));
            o.setIK("legR", 1, -d.hipX * 0.7, 0.155 - 0.055 * f, 0.02 - 0.05 * f, 1, 0.45 * (1 - f));
        },
    },

    /**
     * Platform dive in flight. amount = tuck (0 = long and straight, arms overhead, toes
     * pointed; 1 = a tight ball, hands on the shins). The somersault itself is the root's.
     */
    diveAir: {
        loop: true,
        fn: (o, t, p, _d) => {
            const f = smooth(p.amount);
            const flutter = sin(t * 9) * 0.02 * (1 - f);
            hipsRest(o, 0, 0, 0, 0);
            torso(o, 0.42 * f - 0.05 * (1 - f), 0.35 * f, 0.3 * f, 0.25 * f + flutter);
            // straight: arms overhead, hands together; tucked: arms wrapped round the shins
            arm(o, "L", Math.PI * (1 - f) + 1.05 * f, -0.04 * (1 - f) + 0.22 * f, 1.45 * f, 0, 0.2 * (1 - f));
            arm(o, "R", Math.PI * (1 - f) + 1.05 * f, -0.04 * (1 - f) + 0.22 * f, 1.45 * f, 0, 0.2 * (1 - f));
            leg(o, "L", 2.2 * f, 2.35 * f, 0.9 - 0.3 * f, 0.03 * f);
            leg(o, "R", 2.2 * f, 2.35 * f, 0.9 - 0.3 * f, 0.03 * f);
        },
    },

    /** A flat landing on the water (belly flop): spread-eagle, everything wrong. */
    diveFlop: {
        loop: true,
        fn: (o, t, _p, _d) => {
            const s = sin(t * 14) * 0.08;
            hipsRest(o, 0, 0, 0, 0);
            torso(o, -0.25, -0.2, 0.3, 0.3);
            arm(o, "L", 1.4 + s, 1.3, 0.3);
            arm(o, "R", 1.4 - s, 1.3, 0.3);
            leg(o, "L", -0.3, 0.6, 0.5, 0.5);
            leg(o, "R", -0.3, 0.6, 0.5, 0.5);
        },
    },

    /** Treading water at the wall after a race (head above water, arms sculling). */
    tread: {
        loop: true,
        fn: (o, t, _p, _d) => {
            const s = sin(t * 3.5);
            hipsRest(o, 0, -0.1, 0, 0.2, 0, 0);
            torso(o, -0.1, 0.0, 0.0, 0.0);
            arm(o, "L", 0.5 + 0.3 * s, 1.0 + 0.2 * s, 0.6);
            arm(o, "R", 0.5 - 0.3 * s, 1.0 - 0.2 * s, 0.6);
            leg(o, "L", 0.4 + 0.3 * s, 1.0, 0.6);
            leg(o, "R", 0.4 - 0.3 * s, 1.0, 0.6);
        },
    },

    /** Weightlifting-free "flex & roar" for big moments (one shot). */
    roar: {
        duration: 1.6,
        fn: keyed([
            {
                t: 0,
                k: (o, d) => stand(o, d, null as any),
            },
            {
                t: 0.35,
                k: (o, d) => {
                    hipsRest(o, 0, -0.12, 0, 0.1);
                    torso(o, -0.2, -0.15, 0.15, 0.2);
                    arm(o, "L", 0.2, 1.1, 1.8, -0.3, 0.2);
                    arm(o, "R", 0.2, 1.1, 1.8, -0.3, 0.2);
                    plantFeet(o, d, 1, 0, 0, 1.7);
                },
            },
            {
                t: 1.2,
                k: (o, d) => {
                    hipsRest(o, 0, -0.14, 0, 0.12);
                    torso(o, -0.25, -0.15, 0.2, 0.25);
                    arm(o, "L", 0.25, 1.2, 1.9, -0.3, 0.2);
                    arm(o, "R", 0.25, 1.2, 1.9, -0.3, 0.2);
                    plantFeet(o, d, 1, 0, 0, 1.7);
                },
            },
            {
                t: 1.6,
                k: (o, d) => stand(o, d, null as any),
            },
        ]),
    },
} satisfies Record<string, Clip>;

export type ClipName = keyof typeof CLIPS;

export const CELEBRATIONS: ClipName[] = ["celebrateJump", "celebrateAirplane", "celebrateFlex", "celebrateDance"];
export const DISAPPOINTMENTS: ClipName[] = ["sadHands", "tired"];

// re-export helper for limb typing elsewhere
export type { Limb };
