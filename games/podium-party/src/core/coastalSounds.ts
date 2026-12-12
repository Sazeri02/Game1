/** Material studies for the coastal Games. Synthesised off the render thread. */
import { Layer, RATE, TAU } from "./synth";

/** A fingertip pulls a length of string, then the bridge takes a little high end
 * off each reflection. The fractional delay keeps the tuned fundamental in phase. */
function pluck(hz: number, seconds: number, nylon: boolean): Layer {
    const a = new Layer(seconds);
    const length = RATE / hz - 0.5;
    const delay = Math.floor(length);
    const fraction = length - delay;
    const x = a.data;
    const pick = nylon ? 0.17 : 0.28;
    for (let i = 0; i < delay; i++) {
        const u = i / delay;
        x[i] = (u < pick ? u / pick : (1 - u) / (1 - pick)) - 0.5 + (Math.random() - 0.5) * 0.24;
    }
    const loss = nylon ? 0.987 : 0.96;
    for (let i = delay + 2; i < x.length; i++) {
        const j = i - delay;
        x[i] = (x[j] * (1 - fraction) + x[j - 1] + fraction * x[j - 2]) * loss * 0.5;
    }
    for (let i = 0; i < x.length; i++) x[i] *= Math.min(1, i / 42, (x.length - i) / 860);
    a.air(0, 0.04, nylon ? 3110 : 1120, 2000, 0.18);
    a.ring(0, 0.1, hz * 2.02, 0.2, hz * 2);
    return a;
}

function conga(slap: boolean): Layer {
    const a = new Layer(0.43);
    const hz = slap ? 297 : 192;
    a.air(0, 0.038, slap ? 2740 : 1420, 2240, 0.96);
    for (const mode of [1, 1.54, 2.14, 2.7, 3.43]) {
        a.ring(0.001, (slap ? 0.18 : 0.41) / Math.sqrt(mode), hz * mode, 0.94 / mode, hz * mode * 0.91);
    }
    a.ring(0.001, 0.089, hz * 1.27, 0.48, hz * 0.97);
    return a;
}

/** A muted trumpet at D4. The air column speaks before the bell brightens.
 * A small pitch scoop settles, followed by a lip vibrato on the long notes. */
function horn(): Layer {
    const a = new Layer(2.15);
    let phase = 0;
    for (let i = 0; i < a.data.length; i++) {
        const t = i / RATE;
        const lift = Math.min(1, t * 25);
        const wobble = Math.min(1, t * 3.8) * Math.sin(TAU * (5.18 * t + 0.17 * t * t));
        phase += (TAU * 293.665 / RATE) * (1 - 0.044 * (1 - lift) ** 2 + 0.0041 * wobble);
        const core = Math.sin(phase) + 0.68 * Math.sin(phase * 2 + 0.39) + 0.45 * Math.sin(phase * 3);
        const bell = 0.42 * Math.sin(phase * 4) + 0.33 * Math.sin(phase * 5 + 0.51) + 0.19 * Math.sin(phase * 6) + 0.09 * Math.sin(phase * 8);
        const brightness = lift * (0.54 + 0.68 * Math.exp(-5.2 * t));
        a.data[i] = (core + brightness * bell) * Math.min(1, t * 80, (2.15 - t) * 20) * (1 + wobble * 0.066);
    }
    a.air(0, 0.19, 1340, 1850, 0.45, 0.019);
    a.air(0, 2.14, 3400, 2800, 0.09, 0.08);
    return a;
}

function glass(): Layer {
    const a = new Layer(1.72);
    for (const [ratio, level, length] of [[1, 1, 1.68], [1.003, 0.61, 1.6], [2.01, 0.28, 0.74], [3.98, 0.25, 0.27], [6.43, 0.15, 0.19]]) {
        a.ring(0, length, 587.33 * ratio, level, 587.33 * ratio, 0.003);
    }
    a.air(0, 0.034, 2100, 2070, 0.25);
    return a;
}

/** The break rolls in, turns to foam on the shingle and drains back through pebbles.
 * Two copies run at slightly different rates to hide the seams across the stands. */
function breakers(): Layer {
    const a = new Layer(7.6);
    for (const t of [0, 2.83, 4.95]) {
        a.air(t, 2.62, 175 + Math.random() * 48, 250, 0.9, 0.69);
        a.air(t + 0.24, 2.25, 690, 1020, 0.55, 0.48);
        a.air(t + 0.48, 1.95, 2400, 3200, 0.33, 0.3);
        a.scatter(t + 0.94, 1.46, 196, 0.12);
    }
    return a;
}

/** Daytime gulls call across the stands. Short pairs with a downwards answer. */
function gulls(): Layer {
    const a = new Layer(10.13);
    for (const [t, hz] of [[1.7, 780], [2.19, 893], [2.55, 839], [7.43, 708], [7.94, 664]]) {
        for (const h of [1, 2, 3]) {
            a.ring(t, 0.39, hz * h, 0.55 / h, hz * 1.24 * h, 0.095);
            a.ring(t + 0.103, 0.39, hz * 1.06 * h, 0.67 / h, hz * 0.68 * h, 0.056);
        }
        a.air(t, 0.43, 1490, 1150, 0.18, 0.18);
    }
    return a;
}

/** Distant ferry and crickets at the edge of the floodlights. */
function harbour(): Layer {
    const a = new Layer(11.83);
    for (let t = 0.17; t < 11.2; t += 0.47 + Math.random() * 1.2) {
        const pitch = 3410 + Math.random() * 670;
        for (let i = 0; i < 5; i++) a.ring(t + i * 0.034, 0.052, pitch, 0.14, pitch * 1.056, 0.009);
    }
    for (const f of [110, 164.8, 220.7, 331.8]) a.ring(4.45, 3.36, f, 70 / f, f * 0.987, 0.41);
    a.air(4.27, 3.84, 420, 490, 0.11, 0.64);
    return a;
}

/** A terrace call with a rounded vowel. Each singer comes in on their own
 * side of the beat, their pitch settling into the same fourth. */
function chant(): Layer {
    const a = new Layer(0.74);
    for (let i = 0; i < 29; i++) {
        const t = Math.random() * 0.063;
        const f = (i % 3 ? 147 : 196) * (0.91 + 0.18 * Math.random());
        const length = 0.36 + Math.random() * 0.28;
        const accent = 0.18 + Math.random() * 0.21;
        for (const h of [1, 2, 3, 4]) a.ring(t, length, h * f, accent * (h === 4 ? 0.5 : 1), h * f * 0.84, 0.051);
        a.air(t, length, 530 + 240 * Math.random(), 490, 0.28, 0.086);
    }
    a.ring(0, 0.25, 103, 1.48, 74);
    a.air(0.029, 0.2, 1500, 1800, 0.96);
    return a;
}

export const coastalSounds = {
    chant,
    pack: () => {
        // Feet from adjacent lanes arrive just behind the athlete's close mic.
        const a = new Layer(0.25);
        for (let i = 0; i < 6; i++) {
            const t = i * 0.026 + Math.random() * 0.014;
            a.air(t, 0.047, 1020 + Math.random() * 1200, 1860, 0.49);
            a.ring(t + 0.005, 0.061, 183 + Math.random() * 76, 0.61, 109);
        }
        return a;
    },
    cloth: () => {
        const a = new Layer(0.28);
        a.air(0, 0.21, 2750, 3000, 0.65, 0.049);
        a.air(0.024, 0.23, 980, 1270, 0.55, 0.066);
        a.scatter(0.031, 0.19, 44, 0.16);
        return a;
    },
    chute: () => {
        // Spray and shingle skittering away from the landing.
        const a = new Layer(0.93);
        a.air(0, 0.49, 1210, 1490, 0.48, 0.044);
        a.scatter(0.018, 0.9, 277, 0.43);
        a.scatter(0.222, 0.66, 168, 0.28);
        return a;
    },
    relay: () => {
        // Solenoid engaging, followed by a short flywheel wind-down.
        const a = new Layer(0.41);
        a.air(0, 0.034, 1620, 2680, 0.54);
        a.ring(0.006, 0.064, 406, 0.63, 230);
        a.air(0.032, 0.041, 2420, 3450, 0.49);
        for (const f of [770, 1550, 2300]) a.ring(0.05, 0.33, f, 0.18, f * 0.23, 0.05);
        return a;
    },
    guitar: () => pluck(146.832, 1.06, true),
    bass: () => pluck(55, 1.31, false),
    conga: () => conga(false),
    slap: () => conga(true),
    glass,
    horn,
    breakers,
    gulls,
    harbour,
    board: () => {
        const a = new Layer(0.28);
        a.air(0, 0.043, 2160, 2070, 0.96);
        for (const [f, v] of [[177, 0.87], [324, 0.53], [626, 0.6], [1550, 0.27]]) a.ring(0.002, 0.19, f, v);
        a.ring(0.011, 0.23, 110, 0.69, 81);
        a.scatter(0.032, 0.13, 18, 0.24);
        return a;
    },
    chain: () => {
        const a = new Layer(0.39);
        for (let i = 0; i < 7; i++) {
            const t = Math.random() * 0.093;
            const base = 893 + Math.random() * 853;
            a.ring(t, 0.2, base, 0.21);
            a.ring(t, 0.14, base * 2.31, 0.23);
            a.air(t, 0.019, 4350, 2870, 0.51);
        }
        return a;
    },
    flutter: () => {
        const a = new Layer(0.46);
        for (let i = 0; i < 12; i++) {
            const t = i * 0.024;
            const v = Math.sin(i * Math.PI / 12);
            a.air(t, 0.063, 1940 - i * 84, 1790, v, 0.006);
            a.ring(t, 0.081, 840 - i * 39, v * 0.22);
        }
        return a;
    },
    bubbles: () => {
        const a = new Layer(1.01);
        a.air(0, 0.76, 208, 284, 0.44, 0.052);
        a.scatter(0, 0.93, 84, 0.32, true);
        for (let i = 0; i < 18; i++) {
            const f = Math.random() * 140 + 110;
            a.ring(Math.random() * 0.72, 0.195, f, 0.35, f * 2.59, 0.012);
        }
        return a;
    },
};
