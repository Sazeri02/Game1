import { SIDES, TAU, abs, arm, clamp01, cos, hipsRest, leg, max, plantFeet, seg, sideSign, sin, smooth, torso, type Clip } from "./shape";

/** The Half-time Show: under a foam head, in a sack, and on the end of a rope. */
export const HALF_TIME = {
    /** Under a foam head: a waddle with the arms out, all of it leaning after the head. aux: the lean, -1..1. */
    waddle: {
        loop: true,
        fn: (o, _t, p, _d) => {
            const th = p.phase * TAU;
            const s = sin(th);
            const lean = p.aux;
            for (const sd of SIDES) {
                const sw = sin(th + (sd === "L" ? 0 : Math.PI));
                leg(o, sd, 0.62 * sw, 0.25 + 0.75 * max(0, cos(th + (sd === "L" ? 0.3 : Math.PI + 0.3))), 0.2 * max(0, -sw), 0.1);
            }
            hipsRest(o, 0.05 * lean, -0.03 + 0.02 * abs(s), 0, 0.12, 0, -0.12 * lean);
            torso(o, 0.05, 0.02, 0, -0.04, 0.1 * s, 0, 0.1 * lean);
            // the arms go up on the side it is not falling
            for (const sd of SIDES) {
                const up = max(0, lean * sideSign(sd));
                arm(o, sd, 0.15 * s * sideSign(sd), 0.85 + 0.9 * up, 0.35 + 0.15 * abs(s));
            }
        },
    },

    /** On the back under a very large head, arms and legs going like a beetle's. */
    beetle: {
        duration: 1.6,
        fn: (o, t, _p, d) => {
            const down = smooth(seg(t, 0, 0.2));
            const up = smooth(seg(t, 1.28, 1.6));
            const flat = down * (1 - up);
            hipsRest(o, 0, -(d.legLength + 0.1 - 0.2) * flat, -0.1 * flat, -1.5 * flat, 0, 0.14 * sin(t * 13) * flat);
            torso(o, 0.1 * flat, 0.05, 0.2 * flat, 0.1);
            for (const sd of SIDES) {
                const a = t * 15 + (sd === "L" ? 0 : Math.PI);
                leg(o, sd, (1.35 + 0.35 * sin(a)) * flat, (0.75 + 0.5 * cos(a)) * flat, 0, 0.28 * flat);
                arm(o, sd, (1.4 + 0.4 * cos(a)) * flat, 0.5 * flat + 0.2, 0.3);
            }
        },
    },

    /** Both feet in a sack, both hands on the top of it. amount: folded up for the push, 0..1. */
    sackHop: {
        loop: true,
        fn: (o, t, p, d) => {
            const k = clamp01(p.amount);
            const up = clamp01(p.aux);
            hipsRest(o, 0, -0.3 * d.legLength * k + 0.02 * up, -0.06 * k, 0.1 + 0.3 * k - 0.12 * up);
            torso(o, 0.1 + 0.22 * k - 0.1 * up, 0.06 + 0.1 * k, -0.08 - 0.12 * k, -0.06 - 0.1 * k, 0, 0.04 * sin(t * 2));
            for (const sd of SIDES) {
                leg(o, sd, 0.12 + 0.85 * k + 0.35 * up, 0.2 + 1.45 * k + 0.6 * up, 0.12 + 0.3 * up, -0.04);
                arm(o, sd, 0.42 - 0.2 * k + 0.35 * up, 0.42, 1.25 - 0.35 * up);
            }
        },
    },

    /** Face down in the grass, still in the sack, looking for a dignified way out of it. */
    caterpillar: {
        duration: 1.5,
        fn: (o, t, _p, d) => {
            const down = smooth(seg(t, 0, 0.15));
            const up = smooth(seg(t, 1.15, 1.5));
            const flat = down * (1 - up);
            const hump = max(0, sin((t - 0.35) * 9)) * smooth(seg(t, 0.35, 0.5)) * flat;
            hipsRest(o, 0, -(d.legLength + 0.1 - 0.17) * flat + 0.3 * hump, 0.1 * flat, (Math.PI / 2 - 0.04) * flat);
            torso(o, -0.05 + 0.45 * hump, 0.05 + 0.3 * hump, -0.45 * flat, -0.4 * flat, 0, 0.35 * flat * sin(t * 6));
            for (const sd of SIDES) {
                leg(o, sd, 0.1 + 0.75 * hump, 0.12 + 1.1 * hump, 0.5 * flat);
                arm(o, sd, 0.4 + 1.9 * flat, 0.4, 1.2 - 0.9 * flat);
            }
        },
    },

    /** On a rope: dug in and leaning back, hands held to it by the event. amount: the heave, aux: giving ground. */
    tug: {
        loop: true,
        fn: (o, t, p, d) => {
            const k = clamp01(p.amount);
            const slip = clamp01(p.aux);
            const strain = 0.014 * sin(t * 31) * (0.35 + 0.65 * k);
            hipsRest(o, strain, -0.17 - 0.13 * k, -0.24 - 0.2 * k + 0.2 * slip, -0.34 - 0.3 * k + 0.3 * slip, 0.35);
            torso(o, 0.1 - 0.05 * k, 0.05, 0.12 + 0.12 * k, 0.1 + 0.3 * k * 0.4, -0.3, 0.2);
            for (const sd of SIDES) arm(o, sd, 1.25, 0.05, 0.35);
            plantFeet(o, d, 1, 0.36 + 0.06 * slip * sin(t * 24), 0.02 - 0.06 * slip * sin(t * 24), 1.35);
        },
    },
} satisfies Record<string, Clip>;
