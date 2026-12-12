import { J } from "../characters/rig";
import type { ClipFn } from "./clips";
import type { Pose } from "./pose";

const { sin, cos, min, max, PI } = Math;
const clamp = (x: number) => min(1, max(0, x));
const smooth = (v: number) => {
    const t = clamp(v);
    return t * t * (3 - 2 * t);
};

/** The toe of a flat spike on the strike. The board finder projects the same contact. */
export const strikeToe = (legLength: number) => 0.31 * legLength;

/** Cubic Hermite segment. Velocities are in metres (or radians) per segment. */
function curve(t: number, from: number, to: number, leave: number, arrive: number): number {
    const a = 1 - t;
    return from + (to - from) * (3 - 2 * t) * t * t + t * a * (a * leave - t * arrive);
}

// Sole dimensions in ankle space, from the spike's rounded contact patch.
const TOE = 0.16;
const SOLE = 0.101;
export const rollZ = (angle: number) => TOE * (1 - cos(angle)) + SOLE * sin(angle);
export const rollY = (angle: number) => TOE * sin(angle) + SOLE * cos(angle);

/**
 * A foot is pinned in track space from strike through toe-off. The ankle travels back at
 * ground speed, then pivots over the ball of the shoe as the heel peels up. In flight the
 * heel folds up behind the hips, the knee drives through and the foot sweeps back into
 * contact. Match horizontal velocity on both sides of the seam so a loop never skates.
 */
function foot(o: Pose, left: boolean, u: number, stride: number, contact: number, scale: number, x: number, front: number, k: number): void {
    const push = 0.59 + 0.34 * k;
    let z: number;
    let y: number;
    let pitch: number;
    let open = 0;
    if (u < contact) {
        const load = u / contact;
        pitch = push * smooth((load - 0.27) / 0.73);
        z = front - stride * u + rollZ(pitch);
        y = rollY(pitch);
    } else {
        const flight = 1 - contact;
        const t = (u - contact) / flight;
        const back = front - stride * contact + rollZ(push);
        const trail = -(0.32 + 0.14 * k) * scale;
        const carry = -(0.21 + 0.04 * k) * scale;
        const reach = (0.26 + 0.13 * k) * scale;
        const high = SOLE + (0.22 + 0.24 * k) * scale;
        const swing = SOLE + (0.14 + 0.15 * k) * scale;
        const strikeVelocity = -stride * flight;
        open = sin(PI * t);
        if (t < 0.15) {
            const a = t / 0.15;
            z = curve(a, back, trail, 0.15 * strikeVelocity, 0);
            pitch = curve(a, push, 1.05 + 0.35 * k, 0, 0.15);
        } else if (t < 0.42) {
            const a = (t - 0.15) / 0.27;
            z = curve(a, trail, carry, 0, 0.4 * scale);
            pitch = curve(a, 1.05 + 0.35 * k, 1.12 + 0.32 * k, 0.27, -0.53);
        } else if (t < 0.83) {
            const a = (t - 0.42) / 0.41;
            z = curve(a, carry, reach, 0.61 * scale, 0);
            pitch = curve(a, 1.12 + 0.32 * k, -0.14, -0.8, 0);
        } else {
            const a = (t - 0.83) / 0.17;
            z = curve(a, reach, front, 0, 0.17 * strikeVelocity);
            pitch = -0.14 * (1 - smooth(a));
        }
        if (t < 0.35) {
            y = curve(t / 0.35, rollY(push), high, 0.48 * scale, 0);
        } else if (t < 0.8) {
            y = curve((t - 0.35) / 0.45, high, swing, 0, -0.35 * scale);
        } else {
            y = curve((t - 0.8) / 0.2, swing, SOLE, -0.156 * scale, 0);
        }
    }
    const width = x * (1.06 + open * 0.21);
    o.setIK(left ? "legL" : "legR", 1, left ? width : -width, y, z, 1, pitch);
}

function pump(o: Pose, left: boolean, phase: number, k: number, drive: number): void {
    // The elbow starts the return before the hand. The wrist relaxes behind it.
    const swing = sin(phase - 0.48);
    const lead = (swing + 1) * 0.5;
    const side = left ? 1 : -1;
    const pitch = 0.08 + 0.36 * drive + (0.49 + 0.62 * k) * swing;
    // The open palm sweeps past the ear, outside even a broad cheek.
    const flare = 0.25 + 0.09 * lead;
    o.set(left ? J.shoulderL : J.shoulderR, -pitch, side * (0.18 * lead - 0.1), side * flare);
    o.set(left ? J.elbowL : J.elbowR, -1.25 - 0.09 * k - 0.3 * sin(phase - 0.69));
    o.set(left ? J.handL : J.handR, 0.13 * cos(phase - 0.68), -0.12 * side);
}

/** Shared by track, run-ups and the long jump's planted take-off. */
export const runCycle: ClipFn = (o, _t, p, d) => {
    const k = clamp(p.speed);
    const phase = p.phase - Math.floor(p.phase);
    const th = phase * PI * 2;
    const scale = (d.legLength - 0.1) / 0.7;
    const stride = max(0.85, p.strideDistance ?? (1.5 + 2.6 * k));
    const contact = min(0.24, ((0.41 + 0.136 * k) * scale) / stride);
    const drive = clamp(p.drive ?? 0);
    const front = strikeToe(d.legLength) - 0.172;
    const step = phase % 0.5;
    const compression = step < contact ? sin((step / contact) * PI) : 0;
    const air = step > contact ? sin(((step - contact) / (0.5 - contact)) * PI) : 0;
    const shift = cos(th - contact * PI);
    const turn = sin(th - 0.25);
    const low = (0.029 + 0.013 * k) * compression + 0.025 * drive;
    const rise = (0.043 + 0.046 * k) * air;
    o.setHips(0.012 * shift, (-0.034 - low + rise) * scale, 0);
    o.set(J.hips, 0.045 + 0.05 * k + 0.05 * drive, (0.055 + 0.067 * k) * turn, -0.038 * shift);
    foot(o, true, phase, stride, contact, scale, d.hipX, front, k);
    foot(o, false, (phase + 0.5) % 1, stride, contact, scale, d.hipX, front, k);

    // Oppose the pelvis with the shoulders, keep the eyes almost level. A drive or
    // loss of balance pitches the upper body without levering the spikes off the track.
    const lean = 0.09 + 0.19 * k + 0.36 * drive + 0.025 * compression + (p.wobble ?? 0);
    const twist = -(0.17 + 0.23 * k) * sin(th - 0.4);
    o.set(J.spine, lean * 0.66, twist * 0.43, 0.025 * shift);
    o.set(J.chest, lean * 0.34, twist * 0.57, 0.042 * shift);
    o.set(J.neck, -0.05 - 0.48 * lean, -0.27 * twist);
    o.set(J.head, -0.28 * lean + 0.02 * air, -0.35 * twist, -0.025 * shift);
    pump(o, true, th, k, drive);
    pump(o, false, th + PI, k, drive);
};
