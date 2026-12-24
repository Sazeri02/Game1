import { SIDES, TAU, arm, clamp01, hipsRest, leg, max, plantFeet, seg, sideSign, sin, smooth, torso, type Clip } from "./shape";

/** The relay: waiting for it, reaching for it, handing it over, and what happens when it goes the wrong way. */
export const BATON = {
    /** Down in a crouch in the box, weight on the front foot, looking back along the lane for them. */
    relayWait: {
        loop: true,
        fn: (o, t, p, d) => {
            // amount: they are nearly here
            const k = clamp01(p.amount);
            const sway = sin(t * (3 + 5 * k)) * (0.02 + 0.02 * k);
            hipsRest(o, sway, -0.1 - 0.05 * k, 0.04 * k, 0.3 + 0.14 * k, -0.28);
            torso(o, 0.16, 0.08, -0.16, -0.12, -0.55, -1.15);
            arm(o, "L", 0.95 + 0.1 * k, 0.12, 1.25);
            arm(o, "R", -0.6 - 0.25 * k, 0.32, 1.05);
            plantFeet(o, d, 1, 0.3, -0.24, 0.9);
        },
    },

    /** Upper-body overlay on the run: one arm straight out behind, palm up, eyes front, trusting them. */
    reachBack: {
        loop: true,
        fn: (o, _t, p, _d) => {
            const s = sin(p.phase * TAU);
            torso(o, 0.12, 0.04, -0.06, -0.08, -0.42, 0.42);
            arm(o, "L", 0.25 - 0.75 * s, 0.14, 1.45);
            arm(o, "R", -1.12, 0.12, 0.04, 0, -0.5);
        },
    },

    /** Upper-body overlay on the run: the baton pushed out ahead at somebody else's hand. */
    reachOn: {
        loop: true,
        fn: (o, _t, p, _d) => {
            const s = sin(p.phase * TAU);
            torso(o, 0.16, 0.08, -0.1, -0.14, 0.5, -0.5);
            arm(o, "L", -0.55 - 0.3 * s, 0.2, 1.5);
            arm(o, "R", 1.42, 0.02, 0.04);
        },
    },

    /** Upper-body overlay: it is in the air, it is in the other hand, it is in the air again. */
    juggle: {
        loop: true,
        fn: (o, t, _p, _d) => {
            torso(o, 0.02, -0.06, -0.12, -0.3 + 0.12 * sin(t * 17), 0.12 * sin(t * 8.5));
            for (const sd of SIDES) {
                const up = max(0, sin(t * 17 + (sd === "L" ? 0 : Math.PI)));
                arm(o, sd, 0.9 + 0.75 * up, 0.12 + 0.1 * up, 1.35 - 0.7 * up);
            }
        },
    },

    /** Right down for something on the floor, and up with it. */
    pickUp: {
        duration: 0.75,
        fn: (o, t, _p, d) => {
            const k = smooth(seg(t, 0, 0.26)) * (1 - smooth(seg(t, 0.42, 0.75)));
            hipsRest(o, 0, -0.46 * d.legLength * k, -0.14 * k, 0.75 * k);
            torso(o, 0.45 * k, 0.35 * k, -0.1 * k, -0.2 * k);
            arm(o, "R", 1.5 * k, 0.05, 0.08);
            arm(o, "L", -0.5 * k, 0.5 * k + 0.1, 0.4);
            plantFeet(o, d, 1, 0.12, -0.14, 1.25);
        },
    },

    /** At the end of the box with nothing in the hand: hopping on the spot, holding it out, telling them to hurry. */
    hurryUp: {
        loop: true,
        fn: (o, t, _p, d) => {
            const hop = max(0, sin(t * 11));
            const flap = sin(t * 14);
            hipsRest(o, 0, 0.1 * hop - 0.05, 0, 0.12, -0.5);
            torso(o, 0.08, 0.02, -0.05, -0.1, -0.7, -0.9);
            arm(o, "R", -0.95 + 0.25 * flap, 0.35, 0.25 + 0.3 * max(0, flap));
            arm(o, "L", 1.5 + 0.7 * flap, 0.45, 0.8 - 0.4 * flap);
            for (const sd of SIDES) leg(o, sd, 0.25 * hop * sideSign(sd), 0.5 * hop, 0.3 * hop, 0.08);
            if (hop < 0.04) plantFeet(o, d, 1, 0.05, -0.05);
        },
    },
} as const satisfies Record<string, Clip>;
