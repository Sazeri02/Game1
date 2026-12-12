/** Short PCM gestures shared by the studio band and the field microphones. */
export const RATE = 24000;
export const TAU = Math.PI * 2;

export class Layer {
    public readonly data: Float32Array;
    constructor(seconds: number) {
        this.data = new Float32Array(Math.ceil(seconds * RATE));
    }

    /** A damped mode with a pitch bend and a short attack. */
    public ring(t: number, dur: number, hz: number, vol: number, end = hz, attack = 0.001): void {
        const start = Math.round(t * RATE);
        const len = Math.min(Math.ceil(dur * RATE), this.data.length - start);
        const on = Math.max(1, RATE * attack);
        const loss = Math.exp(-6 / Math.max(1, len - on));
        let phase = 0;
        for (let i = 0; i < len; i++) {
            this.data[i + start] += Math.sin(phase) * vol * Math.min(1, i / on);
            phase += (TAU / RATE) * (hz + (end - hz) * (i / len));
            if (i >= on) vol *= loss;
        }
    }

    /** A material excited by noise, using a resonant bandpass with constant energy across Q. */
    public air(t: number, dur: number, hz: number, width: number, vol: number, attack = 0.001): void {
        const start = Math.round(t * RATE);
        const len = Math.min(Math.ceil(dur * RATE), this.data.length - start);
        const on = Math.max(1, RATE * attack);
        const loss = Math.exp(-5.6 / Math.max(1, len - on));
        const radius = Math.exp((-Math.PI * width) / RATE);
        const b1 = 2 * radius * Math.cos((TAU * hz) / RATE);
        const b2 = -radius * radius;
        const scale = Math.sqrt(1 - radius);
        let y1 = 0, y2 = 0, x1 = 0, x2 = 0;
        for (let i = 0; i < len; i++) {
            const x = Math.random() * 2 - 1;
            const y = scale * (x - x2) + b1 * y1 + b2 * y2;
            this.data[i + start] += y * vol * Math.min(1, i / on);
            x2 = x1;
            x1 = x;
            y2 = y1;
            y1 = y;
            if (i >= on) vol *= loss;
        }
    }

    /** Scatter tiny hard particles or rising bubbles, denser near the source. */
    public scatter(t: number, dur: number, count: number, vol: number, water = false): void {
        for (let i = 0; i < count; i++) {
            const delay = Math.random() ** 2;
            const v = vol * (0.2 + Math.random() * 0.8) * (1 - delay * 0.9);
            if (water) {
                const hz = 365 + Math.random() ** 2 * 2700;
                this.ring(t + delay * dur, 0.018 + Math.random() * 0.064, hz, v, hz * 1.38);
            } else this.air(t + delay * dur, 0.003 + Math.random() * 0.018, 1250 + Math.random() * 4100, 2100, v);
        }
    }

    public print(): Float32Array {
        const out = this.data;
        let peak = 0.0001;
        for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(this.data[i]));
        for (let i = 0; i < out.length; i++) out[i] = this.data[i] / peak;
        return out;
    }
}
