/** Flight, the diver's opening cue and the automated player share one rotation model. */
export const GRAVITY = 9.81;
export const OMEGA_OPEN = 2.3;
export const OMEGA_TUCK = 13;
export const TUCK_RATE = 11;
const SPIN = OMEGA_TUCK - OMEGA_OPEN;

export interface DiveMotion {
    theta: number;
    tuck: number;
    com: { y: number };
    vel: { y: number };
}

/**
 * The tuck follows a first-order response. Integrating its curve exactly keeps the
 * early fold and late extension consistent at 30 Hz, 120 Hz and in slow motion.
 */
function rotate(theta: number, tuck: number, target: number, t: number): number {
    const folded = target * t + (tuck - target) * -Math.expm1(-TUCK_RATE * t) / TUCK_RATE;
    return theta + OMEGA_OPEN * t + SPIN * folded;
}

const fold = (tuck: number, target: number, t: number) => target + (tuck - target) * Math.exp(-TUCK_RATE * t);

export class DiveFlight {
    constructor(private readonly feet: number, private readonly hands: number, private readonly water = 0) {}

    public clearance(y: number, theta: number, tuck: number): number {
        const up = Math.cos(theta) * (1 - 0.5 * tuck);
        return y - this.water - Math.max(-up * this.hands, up * this.feet, 0.32);
    }

    /** Find the first touch between samples, even on a long frame. */
    private contact(y: number, vy: number, theta: number, tuck: number, target: number, end: number): number {
        let lo = 0;
        let hi = end;
        for (let i = 0; i < 15; i++) {
            const t = (lo + hi) / 2;
            const height = y + (vy - 0.5 * GRAVITY * t) * t;
            if (this.clearance(height, rotate(theta, tuck, target, t), fold(tuck, target, t)) > 0) lo = t;
            else hi = t;
        }
        return hi;
    }

    /** Rotation at entry if the diver opens after another `delay` seconds of tuck. */
    public opening(d: DiveMotion, delay = 0): number {
        const y = d.com.y + (d.vel.y - 0.5 * GRAVITY * delay) * delay;
        const vy = d.vel.y - GRAVITY * delay;
        const theta = rotate(d.theta, d.tuck, 1, delay);
        const tuck = fold(d.tuck, 1, delay);
        const end = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(0, y - this.water))) / GRAVITY;
        return rotate(theta, tuck, 0, this.contact(y, vy, theta, tuck, 0, end));
    }

    /** Advance the flight only as far as the surface. The twist uses the same time. */
    public step(d: DiveMotion, dt: number, tucking: boolean): number {
        const target = tucking ? 1 : 0;
        const { theta, tuck } = d;
        const y = d.com.y;
        const vy = d.vel.y;
        const clear = this.clearance(y + (vy - 0.5 * GRAVITY * dt) * dt, rotate(theta, tuck, target, dt), fold(tuck, target, dt));
        const h = clear > 0 ? dt : this.contact(y, vy, theta, tuck, target, dt);
        d.theta = rotate(theta, tuck, target, h);
        d.tuck = fold(tuck, target, h);
        d.com.y = y + (vy - 0.5 * GRAVITY * h) * h;
        d.vel.y = vy - GRAVITY * h;
        return h;
    }
}
