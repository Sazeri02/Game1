/**
 * Pure PCM synthesis for the effects library. Sum the resonances, air and
 * individual collisions into a short buffer once. A subsequent shoe strike, wave or camera
 * shutter costs a single source, regardless of how many grains went into the sound.
 */
import type { Venue } from "./acoustics";

const RATE = 24000;
const TAU = Math.PI * 2;

class Layer {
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

/** Spikes bite, sole flexes, grit skitters. The lighter foot drags a fraction longer. */
function spike(drag: number): Layer {
    const a = new Layer(0.18);
    a.air(0, 0.023, 2800, 3200, 0.9);
    a.ring(0.002, 0.083, 226, 0.5, 94);
    a.air(0.004, 0.088, 660, 815, 0.75, 0.003);
    a.ring(0.009, 0.103, 125, 0.8, 66, 0.005);
    a.air(0.018, 0.098, 1710, 1300, 0.34, 0.013);
    a.scatter(0.026 + drag, 0.089, 14, 0.17);
    return a;
}

/** Aerated surface, pressure wave underneath, then the drops falling back in. */
function water(size: number): Layer {
    const a = new Layer(0.34 + size * 0.76);
    a.air(0, 0.08 + 0.21 * size, 3500, 4800, 0.58, 0.004);
    a.air(0.004, 0.23 + 0.42 * size, 1120, 1520, 0.68, 0.02);
    a.air(0.005, 0.21 + 0.42 * size, 345, 380, 0.5, 0.037);
    a.ring(0.01, 0.19 + size * 0.16, 130, 0.4 + size * 0.4, 49, 0.015);
    a.scatter(0.026, 0.19 + 0.66 * size, 24 + size * 72, 0.21, true);
    a.scatter(0.055 + size * 0.2, 0.18 + 0.68 * size, 30 + size * 130, 0.23);
    return a;
}

export const patches = {
    cheer: () => reaction("cheer"),
    aww: () => reaction("aww"),
    clap: () => reaction("clap"),
    poolside,
    heel: () => spike(0),
    toe: () => spike(0.018),
    stroke: () => water(0),
    splash: () => water(0.98),
    rip: () => {
        const a = new Layer(0.58);
        a.air(0, 0.09, 2400, 1450, 0.44);
        a.air(0.002, 0.3, 935, 700, 0.55, 0.012);
        a.air(0.02, 0.42, 256, 350, 0.4, 0.044);
        a.scatter(0.04, 0.38, 32, 0.12, true);
        return a;
    },
    sand: () => {
        const a = new Layer(0.85);
        a.ring(0, 0.2, 107, 1.1, 47, 0.003);
        a.air(0, 0.22, 391, 600, 0.8);
        a.air(0.02, 0.39, 1450, 2100, 0.73, 0.035);
        a.air(0.041, 0.39, 4610, 2800, 0.24, 0.051);
        a.scatter(0.095, 0.72, 312, 0.26);
        return a;
    },
    turf: () => {
        const a = new Layer(0.5);
        a.air(0, 0.088, 780, 1350, 1);
        a.ring(0, 0.18, 192, 0.72, 114);
        a.ring(0.009, 0.26, 84, 0.8, 40, 0.006);
        a.air(0.01, 0.18, 2400, 2200, 0.45, 0.008);
        a.scatter(0.035, 0.4, 96, 0.33);
        return a;
    },
    block: () => {
        const a = new Layer(0.17);
        a.air(0, 0.018, 3300, 3800, 0.5);
        a.ring(0, 0.12, 1050, 1, 1020);
        a.ring(0, 0.068, 1675, 0.48);
        a.ring(0, 0.042, 2640, 0.32);
        return a;
    },
    pulse: () => {
        const a = new Layer(0.21);
        a.air(0, 0.115, 177, 150, 0.43, 0.004);
        a.ring(0.001, 0.186, 93, 0.83, 44, 0.008);
        a.ring(0.01, 0.12, 161, 0.35, 92, 0.007);
        return a;
    },
    hurdle: () => {
        const a = new Layer(0.56);
        for (const [t, k] of [[0, 1], [0.091, 0.64], [0.16, 0.3], [0.199, 0.18]]) {
            a.air(t, 0.05, 2400, 2900, 0.75 * k);
            a.ring(t, 0.13, 277, k, 256);
            for (const hz of [676, 957, 1498, 2482]) a.ring(t, 0.27, hz, 0.23 * k);
        }
        return a;
    },
    medal: () => {
        const a = new Layer(0.89);
        for (const hz of [1158, 1749, 2375, 3162, 4711]) {
            a.ring(0, 0.69, hz, 910 / hz);
            a.ring(0.021, 0.72, hz * 1.004, 460 / hz);
        }
        a.air(0, 0.04, 2800, 2800, 0.23);
        return a;
    },
    string: () => {
        const a = new Layer(0.45);
        a.air(0, 0.046, 2730, 4100, 0.6);
        for (let i = 1; i <= 9; i++) {
            const hz = 186 * i * (1 + i * 0.0008);
            a.ring(0.003, 0.4 / Math.sqrt(i), hz * 1.06, Math.sin(i * 0.69) / i, hz * 0.9);
        }
        a.air(0.032, 0.22, 1370, 2590, 0.18, 0.055);
        return a;
    },
    target: () => {
        const a = new Layer(0.43);
        a.ring(0, 0.16, 195, 1, 167);
        a.ring(0.003, 0.14, 455, 0.51, 410);
        a.air(0, 0.097, 990, 2200, 1);
        a.scatter(0.022, 0.18, 32, 0.23);
        a.ring(0.008, 0.35, 124, 0.6, 98);
        return a;
    },
    shutter: () => {
        const a = new Layer(0.23);
        a.air(0, 0.03, 4300, 4100, 1.05);
        a.ring(0.004, 0.05, 830, 0.8, 360);
        a.air(0.036, 0.07, 1910, 2500, 0.89);
        a.ring(0.04, 0.04, 468, 0.55, 380);
        a.scatter(0.055, 0.108, 9, 0.24);
        return a;
    },
    switch: () => {
        const a = new Layer(0.084);
        a.air(0, 0.022, 1990, 3090, 0.8);
        a.ring(0.002, 0.055, 560, 0.68, 385);
        a.air(0.02, 0.03, 818, 1850, 0.47);
        return a;
    },
    impact: () => {
        const a = new Layer(0.42);
        a.air(0, 0.045, 1720, 2600, 0.61);
        a.ring(0, 0.089, 240, 0.49, 87);
        a.ring(0.005, 0.3, 108, 0.96, 42);
        a.air(0.025, 0.38, 438, 480, 0.49, 0.041);
        return a;
    },
    start: () => {
        const a = new Layer(0.64);
        a.air(0, 0.056, 4210, 4600, 1.5, 0.0004);
        a.air(0, 0.18, 1780, 3200, 1);
        a.air(0.011, 0.35, 580, 960, 0.9);
        a.ring(0, 0.15, 181, 1, 54);
        a.air(0.082, 0.52, 750, 1020, 0.37, 0.028);
        return a;
    },
};

export type Reaction = "cheer" | "aww" | "clap";

function reaction(kind: Reaction): Layer {
    const down = kind === "aww";
    const a = new Layer(down ? 1.72 : 3.72);
    if (kind === "clap") {
        // Palm, cupped resonance, fingers. Render the whole stand to one buffer.
        for (let i = 0; i < 272; i++) {
            const t = Math.random() * 3.62;
            const v = 0.26 + Math.random() ** 3;
            const hz = 690 + 1470 * Math.random();
            a.air(t, 0.028, 3050, 4030, v);
            a.air(t + 0.002, 0.072, hz, hz * 0.55, v * 0.86);
            a.air(t + 0.006, 0.032, 2150, 1310, 0.39 * v);
        }
    } else {
        for (let i = 0; i < 64; i++) {
            const t = 0.016 + Math.random() ** 2 * (down ? 0.39 : 1.84);
            const len = 0.51 + Math.random() * (down ? 0.74 : 1.08);
            const pitch = (down ? 190 : 235) + Math.random() ** 2 * 285;
            const v = 0.28 + Math.random() * 0.36;
            const bend = down ? 0.62 : 1.12 + Math.random() * 0.39;
            const attack = 0.087 + Math.random() * 0.16;
            for (let h = 1; h <= 3; h++) {
                a.ring(t, len, h * pitch, v / h, pitch * h * bend, attack);
            }
            a.air(t, len, 530 + Math.random() * 610, 510, v * 1.05, attack);
            a.air(t, len, 1550 + Math.random() * 800, 1100, v * 0.6, attack);
        }
        if (!down) {
            // A couple of high sliding whistles reaching over the crowd.
            for (const t of [0.47, 1.28]) {
                const p = 1510 + Math.random() * 400;
                a.ring(t, 0.46, p, 0.19, p * 1.31, 0.17);
                a.ring(t + 0.19, 0.37, p * 1.15, 0.12, p, 0.11);
            }
        }
    }
    return a;
}

/** Close to the surface, small wavelets slap the lane ropes and bubbles break. */
function poolside(): Layer {
    const a = new Layer(6.71);
    for (let t = 0; t < 6.2; t += 0.17 + Math.random() * 0.43) {
        const v = 0.25 + Math.random() * 0.66;
        a.air(t, 0.54, 1290 + Math.random() * 1320, 1540, v, 0.095);
        a.air(t + 0.04, 0.39, 431, 560, 0.66 * v, 0.055);
        a.scatter(t, 0.44, 18, 0.52 * v, true);
    }
    return a;
}

/** Early returns from the opposite stand or glass walls followed by a diffuse stereo decay. */
function impulse(sr: number, pool: boolean): Float32Array[] {
    const tail = pool ? 1.18 : 0.74;
    const channels: Float32Array[] = [];
    const returns = pool ? [0.017, 0.028, 0.042, 0.058, 0.077, 0.093] : [0.069, 0.105, 0.161, 0.224];
    for (let ch = 0; ch < 2; ch++) {
        const data = new Float32Array(Math.ceil(sr * tail));
        channels.push(data);
        let low = 0;
        const start = Math.floor(sr * (pool ? 0.03 : 0.095));
        const decay = Math.exp(-7 / data.length);
        let amplitude = (pool ? 0.027 : 0.021) * Math.sqrt(48000 / sr);
        for (let i = start; i < data.length; i++) {
            low += (Math.random() * 2 - 1 - low) * (pool ? 0.56 : 0.28);
            data[i] = low * amplitude;
            amplitude *= decay;
        }
        returns.forEach((delay, i) => {
            const offset = ch === i % 2 ? 0 : pool ? 0.004 : 0.013;
            data[Math.floor(sr * (delay + offset))] += (ch === i % 2 ? 0.42 : 0.24) * Math.pow(0.76, i);
        });
    }
    return channels;
}

export type Effect = keyof typeof patches;
export type Sample = Effect | "noise" | `${Venue}-${number}`;
export type Print = { key: Sample; rate: number; channels: Float32Array[] };

export function printSample(key: Sample): Print {
    if (key === "noise") {
        const data = new Float32Array(96000);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return { key, rate: 48000, channels: [data] };
    }
    if (key.includes("-")) {
        const [venue, rate] = key.split("-");
        return { key, rate: Number(rate), channels: impulse(Number(rate), venue === "pool") };
    }
    return { key, rate: RATE, channels: [patches[key as Effect]().print()] };
}
