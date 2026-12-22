import { SIDES, abs, arm, clamp01, hipsRest, leg, max, plantFeet, seg, sideSign, sin, smooth, torso, type Clip } from "./shape";

/** How far the seat goes down in the deepest squat there is, in leg lengths (the event needs it: the bar goes down as far). */
export const SQUAT = 0.7;

/** Something heavy, from the floor to as far up as the arms go. The hands are on the bar whatever the body does. */
export const LIFTING = {
    /**
     * amount: how far down (0 stood up .. 1 sat on the floor, nearly); aux: 1 bent over the bar, 0 underneath it;
     * drive: how much it is costing; wobble: which way the weight is taking them (−1..1).
     */
    lift: {
        loop: true,
        fn: (o, t, p, d) => {
            const k = clamp01(p.amount);
            const over = clamp01(p.aux);
            const under = 1 - over;
            const cost = clamp01(p.drive ?? 0);
            const lean = p.wobble ?? 0;
            const shake = cost * (0.6 * sin(t * 41) + 0.4 * sin(t * 57));
            const tall = (1 - k) * over;
            hipsRest(o, 0.05 * lean + 0.004 * shake, -d.legLength * (SQUAT * k * under + 0.4 * k * over) + 0.02 * tall, -0.13 * k * under - 0.24 * k * over, 0.12 * k * under + 0.74 * k * over - 0.06 * tall, 0, -0.12 * lean);
            torso(o, -0.03 * under + 0.2 * k * over - 0.1 * tall, -0.06 * under + 0.12 * k * over - 0.12 * tall, 0.04 * under - 0.4 * k * over, -0.08 * under - 0.32 * k * over + 0.03 * shake, 0, 0.02 * shake, -0.3 * lean + 0.012 * shake);
            for (const sd of SIDES) {
                arm(o, sd, 2.9 * under + 0.3 * over, 0.45, 0.1);
                leg(o, sd, 0.2 * k, 0.4 * k, 0, 0.2);
            }
            // (up on the toes at the very top of the pull)
            const toes = tall * smooth(seg(p.speed, 0.3, 1));
            const w = 2.1 + 0.7 * under * k;
            o.setIK("legL", 1, d.hipX * w, 0.1 + 0.06 * toes, 0.03 * k, 1, 0.6 * toes);
            o.setIK("legR", 1, -d.hipX * w, 0.1 + 0.06 * toes, 0.03 * k, 1, 0.6 * toes);
        },
    },

    /** Everything a great lift has, apart from the bar. amount: how much they are still enjoying it; aux: looking down for it. */
    emptyHanded: {
        loop: true,
        fn: (o, t, p, d) => {
            const joy = clamp01(p.amount);
            const down = smooth(p.aux);
            const shake = joy * (0.6 * sin(t * 43) + 0.4 * sin(t * 61));
            hipsRest(o, 0.004 * shake, -0.05 - 0.03 * down, 0.02 * down, 0.05 * down);
            torso(o, -0.08 + 0.22 * down, -0.1 + 0.16 * down, -0.12 + 0.3 * down, -0.2 + 0.36 * down + 0.02 * shake, 0, 0.25 * down * sin(t * 2.2));
            for (const sd of SIDES) arm(o, sd, 2.85 - 0.5 * down, 0.5 + 0.015 * shake * sideSign(sd), 0.06 + 0.9 * down, 0, -0.5 * joy);
            plantFeet(o, d, 1, 0, 0, 2.2);
        },
    },

    /** Flat on the back, hands still on it, being taken for a ride. phase: how bumpy the ground is. */
    towed: {
        loop: true,
        fn: (o, t, p) => {
            const b = sin(p.phase * 11);
            hipsRest(o, 0, 0.015 * abs(b), 0, 0.05 * b);
            torso(o, 0.05, 0.08, 0.35, 0.35 + 0.08 * b);
            for (const sd of SIDES) {
                const s = sideSign(sd);
                arm(o, sd, 2.95, 0.4, 0.02);
                leg(o, sd, 0.28 + 0.14 * sin(p.phase * 11 + s * 1.3) + 0.2 * max(0, sin(t * 6 + s)), 0.25 + 0.12 * b * s, -0.35, 0.2);
            }
        },
    },

    /** Sat on the floor with a bar across the lap. amount: still trying to shift it; aux: given up, and leaning on it. */
    pinned: {
        loop: true,
        fn: (o, t, p, d) => {
            const push = clamp01(p.amount);
            const rest = smooth(p.aux);
            const heave = push * abs(sin(t * 5.2));
            hipsRest(o, 0, -d.legLength + 0.2, -0.12, 0.05 + 0.05 * heave);
            torso(o, 0.1 + 0.24 * rest - 0.12 * heave, 0.08 + 0.2 * rest, -0.1 - 0.2 * rest - 0.16 * heave, -0.02 + 0.1 * rest, 0, 0.35 * rest * sin(t * 0.9));
            for (const sd of SIDES) {
                const s = sideSign(sd);
                arm(o, sd, 0.75 + 0.35 * rest, 0.2 - 0.1 * rest, 0.5 + 0.9 * rest + 0.3 * heave, -0.4 * rest, rest * 0.3 * max(0, sin(t * 9 + s)));
                leg(o, sd, 1.52, 0.06 + 0.05 * heave, -0.5 + 0.12 * sin(t * 7 + s) * push, 0.2);
            }
        },
    },
} satisfies Record<string, Clip>;
