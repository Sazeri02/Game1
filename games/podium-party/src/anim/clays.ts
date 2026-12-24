import { SIDES, arm, clamp01, hipsRest, plantFeet, sin, smooth, torso, type Clip } from "./shape";

/** Standing at a stand. The event puts the gun where it goes, and the hands go with it. */
export const CLAYS = {
    /** amount: how far up to the shoulder it is; drive: the kick (0..1); side: which way the shoulders have swung (radians). */
    clayStance: {
        loop: true,
        fn: (o, t, p, d) => {
            const up = smooth(clamp01(p.amount));
            const kick = clamp01(p.drive ?? 0);
            const br = 0.011 * sin(t * 2.3) * (1 - 0.6 * up);
            const swing = p.side ?? 0;
            hipsRest(o, -0.015, -0.055 - 0.03 * up + br, 0.03 * up - 0.09 * kick, 0.07 * up - 0.13 * kick, -0.22 + 0.35 * swing);
            torso(o, 0.06 * up - 0.14 * kick, 0.04 - br, -0.03, 0.06 * up + 0.16 * kick, 0.22 + 0.65 * swing, -0.02, 0);
            // (the cheek goes down on to the stock)
            for (const sd of SIDES) arm(o, sd, 0.9 * up + 0.35, 0.3, 1.1);
            plantFeet(o, d, 1, 0.13, -0.12, 1.75);
        },
    },

    /** Something has just landed on top of the head, and is still there. amount: how squashed they are. */
    clayHat: {
        loop: true,
        fn: (o, t, p, d) => {
            const sq = clamp01(p.amount);
            const w = 0.1 * sin(t * 7) * (1 - sq);
            hipsRest(o, 0.03 * sin(t * 3.5), -0.05 - 0.24 * d.legLength * sq, 0, 0.05 + 0.1 * sq, 0, 0.05 * w);
            torso(o, 0.1 * sq, 0.05, -0.12 * sq + 0.04, -0.1 * sq, 0, 0.35 * sin(t * 1.7) * (1 - sq), w);
            for (const sd of SIDES) arm(o, sd, 0.2, 0.55 + 0.5 * sq, 0.4 + 0.3 * sq);
            plantFeet(o, d, 1, 0.05, -0.05, 1.7);
        },
    },
} satisfies Record<string, Clip>;
