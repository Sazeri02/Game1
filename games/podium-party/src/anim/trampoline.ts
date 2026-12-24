import { SIDES, TAU, abs, arm, clamp01, cos, hipsRest, leg, max, plantFeet, sideSign, sin, smooth, torso, type Clip } from "./shape";

/** Up and down on a sheet. The root carries where they are and which way up; the body does the rest. */
export const TRAMPOLINE = {
    /**
     * amount: how folded up (0 long, 1 a ball); aux: how deep in the bed (0..1); drive: 1 on the way up, −1 on
     * the way down; wobble: how badly the landing went.
     */
    tramp: {
        loop: true,
        fn: (o, t, p, d) => {
            const f = smooth(p.amount);
            const deep = clamp01(p.aux);
            const up = max(0, p.drive ?? 0) * (1 - f) * (1 - deep);
            const down = max(0, -(p.drive ?? 0)) * (1 - f) * (1 - deep);
            const w = p.wobble ?? 0;
            const tuck = -0.17 * f * d.legLength;
            // the seat drops into the bed with bent knees, the arms come round and throw
            hipsRest(o, 0, -0.035 * f - 0.17 * d.legLength * deep, tuck - 0.04 * deep, 0.03 * f + 0.22 * deep + 0.1 * w * sin(t * 13));
            torso(o, 0.31 * f + 0.12 * deep - 0.05 * up, 0.23 * f - 0.05 * up, 0.22 * f - 0.12 * deep, 0.15 * f + 0.22 * down - 0.05 * up, 0, 0, 0.22 * w * sin(t * 9));
            for (const sd of SIDES) {
                const s = sideSign(sd);
                arm(o, sd, 2.9 * up + 0.35 * down - 0.55 * deep + 0.9 * f + 1.4 * w * abs(sin(t * 9 + s)), 0.14 + 0.18 * up + 1.15 * down + 0.4 * deep + 0.9 * w, 0.08 + 0.32 * f + 0.25 * deep);
                o.setIK(sd === "L" ? "armL" : "armR", smooth(clamp01((f - 0.56) / 0.43)), s * d.hipX * 1.73, d.legLength * 1.03, tuck + d.legLength * 0.345, -1);
                leg(o, sd, 2.18 * f + 0.04 * down, 2.37 * f + 0.06 * down, 1.0 * (1 - deep) - 0.2 * f - 0.55 * down, 0.055 * f + 0.1 * down);
            }
            if (deep > 0.001 && f < 0.3) plantFeet(o, d, deep, 0, 0, 1.6);
        },
    },

    /** Going round with the washing. phase: how far through it. */
    laundry: {
        loop: true,
        fn: (o, t, p) => {
            const a = t * 11;
            hipsRest(o, 0, 0, 0, 0.18 * sin(a * 0.7), 0.4 * sin(a * 0.5));
            torso(o, -0.18 + 0.3 * sin(a * 0.8), -0.1 + 0.2 * cos(a * 0.6), 0.3 * sin(a), 0.3 * cos(a * 0.9), 0.5 * sin(a * 0.6), 0.5 * sin(a * 0.8));
            for (const sd of SIDES) {
                const s = sideSign(sd);
                const k = a + (s > 0 ? 0 : 2.1);
                arm(o, sd, 1.3 + 1.5 * sin(k), 0.9 + 0.6 * cos(k * 0.8), 0.35 + 0.3 * sin(k * 1.3));
                leg(o, sd, 0.45 + 0.85 * sin(k * 0.9 + 1), 0.7 + 0.6 * cos(k * 1.1), 0.5, 0.35 + 0.25 * sin(k));
            }
        },
    },

    /** On the top of the head, arms folded, as if this were the idea. amount: how squashed the hair is. */
    pogo: {
        loop: true,
        fn: (o, t, p) => {
            const sq = clamp01(p.amount);
            hipsRest(o, 0, 0, 0, 0.05 * sin(t * 5));
            torso(o, 0.04, 0.03, -0.05 - 0.1 * sq, -0.1 - 0.14 * sq);
            for (const sd of SIDES) {
                const s = sideSign(sd);
                arm(o, sd, 0.95, 0.12, 1.75, -0.75);
                leg(o, sd, 0.12 + 0.34 * sq + 0.16 * sin(t * 12) * s, 0.2 + 0.95 * sq, 0.7, 0.14 + 0.2 * sq);
            }
        },
    },

    /**
     * One leg gone between the springs, the other one out along the bed, and nothing for it but to turn round and
     * give the cameras a wave. amount: how far along they are with that; side: which end of the bed they found.
     */
    midTheGap: {
        loop: true,
        fn: (o, t, p, d) => {
            const mind = clamp01(p.amount);
            const end = (p.side ?? 1) < 0 ? -1 : 1;
            const [gone, left] = end > 0 ? (["L", "R"] as const) : (["R", "L"] as const);
            const hello = smooth(clamp01(mind * 2 - 0.9));
            hipsRest(o, 0, -d.legLength * 0.84, 0, 0.02, -1.35, -0.1 * end);
            torso(o, 0.06, 0.04, -0.06, 0.1 - 0.16 * hello, 0.08 * sin(t * 3), 0, 0.12 * end);
            leg(o, gone, 0.05 + 0.12 * sin(t * 7), 0.12 + 0.1 * abs(sin(t * 7)), 0.9, 0.06);
            leg(o, left, 0.5 + 0.05 * sin(t * 9), 0.12, -0.35, 1.42);
            arm(o, left, 0.25, 0.75 + 0.1 * sin(t * 5), 0.5);
            arm(o, gone, 0.3 + 0.3 * (1 - hello), 1.05 + 1.35 * hello, 0.5 + 0.45 * hello * sin(t * 11));
        },
    },

    /** Somebody has landed on your trampoline: arms out, and up you go whether you like it or not. */
    startled: {
        loop: true,
        fn: (o, t, _p) => {
            hipsRest(o, 0, 0, 0, -0.08);
            torso(o, -0.14, -0.12, -0.1, -0.16, 0, 0.2 * sin(t * 6));
            for (const sd of SIDES) {
                const s = sideSign(sd);
                arm(o, sd, 0.5 + 0.7 * sin(t * TAU * 2.1 + s), 1.55 + 0.3 * sin(t * TAU * 2.1 + s), 0.3);
                leg(o, sd, 0.2 + 0.45 * sin(t * TAU * 1.7 + s), 0.35 + 0.3 * abs(sin(t * TAU * 1.7 + s)), 0.4, 0.3);
            }
        },
    },
} satisfies Record<string, Clip>;
