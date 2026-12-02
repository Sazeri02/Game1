/** Damped spring (semi-implicit Euler, stable for game time steps). */
export class Spring {
    public value: number;
    public velocity = 0;
    public target: number;

    /**
     * @param omega angular frequency (higher = snappier)
     * @param zeta damping ratio (1 = critically damped, < 1 = bouncy)
     */
    constructor(
        initial = 0,
        public omega = 12,
        public zeta = 1
    ) {
        this.value = initial;
        this.target = initial;
    }

    public update(dt: number): number {
        // sub-step for stability with big frames
        const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
            const f = -2 * this.zeta * this.omega * this.velocity - this.omega * this.omega * (this.value - this.target);
            this.velocity += f * h;
            this.value += this.velocity * h;
        }
        return this.value;
    }

    public snap(v: number): void {
        this.value = v;
        this.target = v;
        this.velocity = 0;
    }

    public kick(impulse: number): void {
        this.velocity += impulse;
    }
}

/** Frame-rate independent exponential smoothing factor. */
export function damp(current: number, target: number, lambda: number, dt: number): number {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let d = target - current;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return current + d * (1 - Math.exp(-lambda * dt));
}
