import { Quaternion, Vector3 } from "../engine/babylon";
import { J, JOINT_COUNT, JOINT_NAMES, JOINT_PARENT } from "../characters/rig";

/** Floats per limb in Pose.ik: weight, x, y, z, pole, foot pitch. */
export const IK_STRIDE = 6;

/** Limbs that can be driven by two-bone IK. */
export const LIMBS = ["legL", "legR", "armL", "armR"] as const;
export type Limb = (typeof LIMBS)[number];
export const LIMB_INDEX: Record<Limb, number> = { legL: 0, legR: 1, armL: 2, armR: 3 };
const LIMB_JOINTS: Record<Limb, [number, number, number]> = {
    legL: [J.thighL, J.kneeL, J.footL],
    legR: [J.thighR, J.kneeR, J.footR],
    armL: [J.shoulderL, J.elbowL, J.handL],
    armR: [J.shoulderR, J.elbowR, J.handR],
};

// A freestyle recovery crosses ±π at full extension. Blend across that seam without
// windmilling through a whole extra revolution on entry to a dive or a wall turn.
function angleDelta(from: number, to: number): number {
    const a = to - from;
    return Math.abs(a) <= Math.PI + 1e-6 ? a : a - Math.sign(a) * 2 * Math.PI;
}

/**
 * A full-body pose:
 *  - per-joint Euler rotations (x = pitch, y = yaw, z = roll; applied roll -> pitch -> yaw)
 *  - an offset for the hips from their rest position
 *  - optional IK targets for each limb (root space) with blend weights.
 * Poses are plain float buffers so they can be blended cheaply every frame.
 */
export class Pose {
    public readonly rot = new Float32Array(JOINT_COUNT * 3);
    public readonly hips = new Float32Array(3);
    /** Per limb: weight, x, y, z (root space), pole hint z, foot pitch (legs: > 0 toes down). */
    public readonly ik = new Float32Array(LIMBS.length * IK_STRIDE);

    public reset(): this {
        this.rot.fill(0);
        this.hips.fill(0);
        this.ik.fill(0);
        return this;
    }

    public copyFrom(o: Pose): this {
        this.rot.set(o.rot);
        this.hips.set(o.hips);
        this.ik.set(o.ik);
        return this;
    }

    public set(j: number, x: number, y = 0, z = 0): this {
        const i = j * 3;
        this.rot[i] = x;
        this.rot[i + 1] = y;
        this.rot[i + 2] = z;
        return this;
    }

    public add(j: number, x: number, y = 0, z = 0): this {
        const i = j * 3;
        this.rot[i] += x;
        this.rot[i + 1] += y;
        this.rot[i + 2] += z;
        return this;
    }

    public setHips(x: number, y: number, z: number): this {
        this.hips[0] = x;
        this.hips[1] = y;
        this.hips[2] = z;
        return this;
    }

    /**
     * Plant a limb end (ankle / wrist) at a root-space position. For a leg, `pitch` tips the
     * planted foot (> 0 up on the ball with the heel raised, < 0 back on the heel, toes up).
     */
    public setIK(limb: Limb, weight: number, x: number, y: number, z: number, pole = 1, pitch = 0): this {
        const i = LIMB_INDEX[limb] * IK_STRIDE;
        this.ik[i] = weight;
        this.ik[i + 1] = x;
        this.ik[i + 2] = y;
        this.ik[i + 3] = z;
        this.ik[i + 4] = pole;
        this.ik[i + 5] = pitch;
        return this;
    }

    /** A disappearing contact loses authority over its target as well as over its limb. */
    private _blendIK(o: Pose, i: number, t: number): void {
        const a = this.ik[i] * (1 - t);
        const b = o.ik[i] * t;
        const sum = a + b;
        if (b > 0) {
            const fraction = b / sum;
            for (let k = i + 1; k < i + IK_STRIDE; k++) this.ik[k] += (o.ik[k] - this.ik[k]) * fraction;
        }
        this.ik[i] = sum;
    }

    /** this = lerp(this, o, t) */
    public lerp(o: Pose, t: number): this {
        if (t <= 0) return this;
        if (t >= 1) return this.copyFrom(o);
        const a = this.rot;
        const b = o.rot;
        for (let i = 0; i < a.length; i++) a[i] += angleDelta(a[i], b[i]) * t;
        for (let i = 0; i < 3; i++) this.hips[i] += (o.hips[i] - this.hips[i]) * t;
        // IK targets: blend positions weighted by which side actually uses them
        for (let i = 0; i < this.ik.length; i += IK_STRIDE) this._blendIK(o, i, t);
        return this;
    }

    /** Lerp only the joints flagged in `mask` (weights 0..1 per joint). */
    public lerpMasked(o: Pose, t: number, mask: Float32Array, includeHips: boolean, limbMask?: Float32Array): this {
        for (let j = 0; j < JOINT_COUNT; j++) {
            const w = mask[j] * t;
            if (w <= 0) continue;
            const i = j * 3;
            for (let k = i; k < i + 3; k++) this.rot[k] += angleDelta(this.rot[k], o.rot[k]) * w;
        }
        if (includeHips) {
            for (let i = 0; i < 3; i++) this.hips[i] += (o.hips[i] - this.hips[i]) * t;
        }
        if (limbMask) {
            for (let l = 0; l < LIMBS.length; l++) {
                const w = limbMask[l] * t;
                if (w <= 0) continue;
                this._blendIK(o, l * IK_STRIDE, w);
            }
        }
        return this;
    }
}

export function makeMask(joints: number[], weight = 1): Float32Array {
    const m = new Float32Array(JOINT_COUNT);
    for (const j of joints) m[j] = weight;
    return m;
}

export const MASKS = {
    upper: makeMask([J.spine, J.chest, J.neck, J.head, J.shoulderL, J.elbowL, J.handL, J.shoulderR, J.elbowR, J.handR]),
    arms: makeMask([J.shoulderL, J.elbowL, J.handL, J.shoulderR, J.elbowR, J.handR]),
    armR: makeMask([J.shoulderR, J.elbowR, J.handR]),
    armL: makeMask([J.shoulderL, J.elbowL, J.handL]),
    head: makeMask([J.neck, J.head]),
    legs: makeMask([J.thighL, J.kneeL, J.footL, J.thighR, J.kneeR, J.footR]),
};
export const LIMB_MASKS = {
    none: new Float32Array([0, 0, 0, 0]),
    arms: new Float32Array([0, 0, 1, 1]),
    armR: new Float32Array([0, 0, 0, 1]),
    armL: new Float32Array([0, 0, 1, 0]),
    legs: new Float32Array([1, 1, 0, 0]),
    all: new Float32Array([1, 1, 1, 1]),
};

// ------------------------------------------------------------------------------------------
// Pose -> joint rotations (with IK)
// ------------------------------------------------------------------------------------------

/** Rest-pose offsets of each joint relative to its parent (root space for hips). */
export interface RestPose {
    offsets: Vector3[];
}

const PARENT_INDEX = JOINT_NAMES.map((n) => {
    const p = JOINT_PARENT[n];
    return p ? J[p] : -1;
});

const tmpQ = new Quaternion();
const tmpV1 = new Vector3();
const tmpV2 = new Vector3();
const tmpV3 = new Vector3();
const pole = new Vector3();
const xAxis = new Vector3();
const yAxis = new Vector3();
const zAxis = new Vector3();
const FORWARD = new Vector3(0, 0, 1);

function quatFromBasis(x: Vector3, y: Vector3, z: Vector3, out: Quaternion): Quaternion {
    // columns are the basis vectors (standard rotation matrix -> quaternion)
    const m00 = x.x,
        m01 = y.x,
        m02 = z.x;
    const m10 = x.y,
        m11 = y.y,
        m12 = z.y;
    const m20 = x.z,
        m21 = y.z,
        m22 = z.z;
    const trace = m00 + m11 + m22;
    if (trace > 0) {
        const s = 0.5 / Math.sqrt(trace + 1);
        out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s);
    } else if (m00 > m11 && m00 > m22) {
        const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
        out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s);
    } else if (m11 > m22) {
        const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
        out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s);
    } else {
        const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
        out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s);
    }
    return out.normalize();
}

/**
 * Turns a pose into local joint quaternions + hips position. IK limbs are solved
 * analytically (two-bone, law of cosines) in root space and blended over the FK result.
 */
export class PoseSolver {
    public readonly local: Quaternion[] = [];
    public readonly world: Quaternion[] = [];
    public readonly worldPos: Vector3[] = [];
    public readonly hipsPos = new Vector3();
    /** Arms may be this many times their length when they are asked to reach something (1: as they are). */
    public elastic = 1;
    /** How long each joint's bone is now, against its rest. Only elbows and hands are ever anything but 1. */
    public readonly stretch: number[] = new Array(JOINT_COUNT).fill(1);
    private readonly _ikQ = new Quaternion();

    constructor(private readonly _rest: Vector3[]) {
        for (let j = 0; j < JOINT_COUNT; j++) {
            this.local.push(new Quaternion());
            this.world.push(new Quaternion());
            this.worldPos.push(new Vector3());
        }
    }

    public solve(pose: Pose): void {
        const rot = pose.rot;
        this.hipsPos.set(this._rest[J.hips].x + pose.hips[0], this._rest[J.hips].y + pose.hips[1], this._rest[J.hips].z + pose.hips[2]);
        for (let j = 0; j < JOINT_COUNT; j++) {
            Quaternion.RotationYawPitchRollToRef(rot[j * 3 + 1], rot[j * 3], rot[j * 3 + 2], this.local[j]);
        }
        this.stretch.fill(1);
        for (let j = 0; j < JOINT_COUNT; j++) this._forward(j);
        for (let l = 0; l < LIMBS.length; l++) {
            const i = l * IK_STRIDE;
            const w = pose.ik[i];
            if (w > 0.001) {
                this._solveLimb(l, Math.min(1, w), pose.ik[i + 1], pose.ik[i + 2], pose.ik[i + 3], pose.ik[i + 4], pose.ik[i + 5]);
            }
        }
    }

    /** Joints are parent-first. Re-evaluate only the chain that changed after a solve. */
    private _forward(j: number): void {
        const p = PARENT_INDEX[j];
        if (p < 0) {
            this.world[j].copyFrom(this.local[j]);
            this.worldPos[j].copyFrom(this.hipsPos);
        } else {
            this.world[p].multiplyToRef(this.local[j], this.world[j]);
            this._rest[j].applyRotationQuaternionToRef(this.world[p], tmpV1);
            if (this.stretch[j] !== 1) tmpV1.scaleInPlace(this.stretch[j]);
            this.worldPos[p].addToRef(tmpV1, this.worldPos[j]);
        }
    }

    private _solveLimb(limbIndex: number, weight: number, tx: number, ty: number, tz: number, poleSign: number, footPitch = 0): void {
        const limb = LIMBS[limbIndex];
        const [j0, j1, j2] = LIMB_JOINTS[limb];
        const isLeg = limbIndex < 2;
        let a = this._rest[j1].length();
        let b = this._rest[j2].length();
        const S = this.worldPos[j0];
        const u = tmpV2.set(tx - S.x, ty - S.y, tz - S.z);
        const length = u.length();
        if (!isLeg && this.elastic > 1) {
            const k = 1 + (Math.min(this.elastic, Math.max(1, length / (0.985 * (a + b)))) - 1) * weight;
            this.stretch[j1] = this.stretch[j2] = k;
            a *= k;
            b *= k;
        }
        const c = Math.min(Math.max(length, Math.abs(a - b) + 1e-4), a + b - 1e-4);
        if (length > 1e-6) u.scaleInPlace(1 / length);
        else u.set(0, -1, 0);
        // bend plane: legs bend toward the body's forward (knee forward), arms elbows go back
        const parentQ = this.world[PARENT_INDEX[j0]];
        const fwd = FORWARD.applyRotationQuaternionToRef(parentQ, tmpV3);
        if (isLeg) {
            // A deep crouch points the pelvis at the track. Keep the knee pole on
            // the horizon so that it cannot pass through the shin and flip the leg.
            fwd.y = 0;
        } else {
            // arms: blend in some downward hint so elbows hang naturally
            fwd.y -= 0.35;
        }
        fwd.scaleInPlace(poleSign);
        const p = pole.copyFrom(fwd);
        u.scaleToRef(Vector3.Dot(fwd, u), tmpV1);
        p.subtractInPlace(tmpV1);
        if (p.lengthSquared() < 1e-8) {
            // A limb reaching directly along the hint still needs a perpendicular axis.
            if (Math.abs(u.y) < 0.9) p.set(0, 1, 0);
            else p.set(0, 0, 1);
            u.scaleToRef(Vector3.Dot(p, u), tmpV1);
            p.subtractInPlace(tmpV1);
        }
        p.normalize();
        const cosA = Math.min(1, Math.max(-1, (a * a + c * c - b * b) / (2 * a * c)));
        const sign = isLeg ? 1 : -1;
        // upper bone basis: local -Y along the bone, local X = hinge axis
        u.scaleToRef(-cosA, yAxis);
        p.scaleToRef(-Math.sqrt(1 - cosA * cosA) * sign, tmpV1);
        yAxis.addInPlace(tmpV1);
        Vector3.CrossToRef(yAxis, p, xAxis);
        if (xAxis.lengthSquared() < 1e-8) xAxis.set(1, 0, 0);
        xAxis.normalize();
        Vector3.CrossToRef(xAxis, yAxis, zAxis);
        zAxis.normalize();
        quatFromBasis(xAxis, yAxis, zAxis, this._ikQ);
        // local = inverse(parentWorld) * desiredWorld
        Quaternion.InverseToRef(parentQ, tmpQ);
        tmpQ.multiplyToRef(this._ikQ, tmpQ);
        Quaternion.SlerpToRef(this.local[j0], tmpQ, weight, this.local[j0]);
        // hinge
        const cosB = (a * a + b * b - c * c) / (2 * a * b);
        const bend = Math.PI - Math.acos(Math.min(1, Math.max(-1, cosB)));
        Quaternion.RotationYawPitchRollToRef(0, bend * sign, 0, tmpQ);
        Quaternion.SlerpToRef(this.local[j1], tmpQ, weight, this.local[j1]);
        this._forward(j0);
        this._forward(j1);
        if (isLeg) {
            // keep the sole flat (foot world rotation = the hips' yaw), or tipped onto heel / ball
            const hipsYaw = this.world[J.hips];
            // extract yaw of the hips
            const yaw = Math.atan2(2 * (hipsYaw.w * hipsYaw.y + hipsYaw.x * hipsYaw.z), 1 - 2 * (hipsYaw.y * hipsYaw.y + hipsYaw.x * hipsYaw.x));
            Quaternion.RotationYawPitchRollToRef(yaw, footPitch, 0, this._ikQ);
            Quaternion.InverseToRef(this.world[j1], tmpQ);
            tmpQ.multiplyToRef(this._ikQ, tmpQ);
            Quaternion.SlerpToRef(this.local[j2], tmpQ, weight, this.local[j2]);
        }
        this._forward(j2);
    }
}
