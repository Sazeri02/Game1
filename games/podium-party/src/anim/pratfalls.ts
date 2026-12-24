import { SIDES, TAU, arm, clamp01, cos, hipsRest, leg, max, plantFeet, seg, sideSign, sin, smooth, torso, type Clip } from "./shape";

/**
 * How it goes wrong. Every one of these is somebody falling over in a way worth seeing twice: they are
 * read side-on from across a stadium, so each has one silhouette nobody else has.
 */

/** A decaying wobble, for whatever has just stopped suddenly. */
const jelly = (t: number, rate = 15, fade = 2.6): number => sin(t * rate) * Math.exp(-t * fade);

export const PRATFALLS = {
    /** Flat on the front, arms out ahead like a swimmer, sliding; then the head comes up to see who was watching. */
    bellySlide: {
        duration: 2.4,
        fn: (o, t, _p, d) => {
            const down = smooth(seg(t, 0, 0.16));
            const look = smooth(seg(t, 1.25, 1.6));
            const kick = jelly(t, 20, 1.7) * 0.4;
            hipsRest(o, 0, -(d.legLength + 0.1 - 0.17) * down, 0.12 * down, (Math.PI / 2 - 0.06) * down + 0.05 * jelly(t, 24, 3));
            // chin on the ground first, then up on the elbows for a look round
            torso(o, -0.1 - 0.35 * look, -0.08 - 0.25 * look, -0.42 - 0.15 * look, -0.5 + 0.12 * look, 0, 0.5 * look * sin((t - 1.5) * 3.2));
            for (const sd of SIDES) {
                arm(o, sd, 2.75 - 1.15 * look, 0.35 + 0.35 * look, 0.12 + 1.35 * look);
                leg(o, sd, -0.12 + kick * sideSign(sd), 0.16 + max(0, 0.9 * jelly(t, 20, 1.7) * sideSign(sd)) + 0.5 * look * max(0, sin(t * 5 + (sd === "L" ? 0 : Math.PI))), 0.6, 0.16);
            }
        },
    },

    /** Head first into the sand, legs in the air, pedalling. */
    ostrich: {
        duration: 2.6,
        fn: (o, t, _p, d) => {
            const over = smooth(seg(t, 0, 0.2));
            const topple = smooth(seg(t, 1.75, 2.25));
            const body = d.height - d.legLength;
            const pedal = (1 - topple) * smooth(seg(t, 0.25, 0.5));
            // hips over a buried head, swaying; then slowly over onto the back
            const pitch = 2.72 * over + 0.12 * sin(t * 6) * pedal + 0.52 * topple;
            const up = (body - 0.42) * (1 - topple) + 0.2 * topple;
            hipsRest(o, 0, up - (d.legLength + 0.1), 0.34 * over + 0.42 * topple, pitch);
            torso(o, 0.12 * over, 0.1 * over, -0.1, -0.12);
            for (const sd of SIDES) {
                const s = sideSign(sd);
                // hands flat either side, pushing
                arm(o, sd, 2.1 - 0.9 * topple, 0.75 + 0.5 * topple, 0.75 - 0.5 * topple + 0.25 * max(0, sin(t * 11)) * pedal);
                leg(o, sd, 0.1 + 0.62 * sin(t * 10) * s * pedal + 0.5 * topple, 0.35 + 0.55 * max(0, sin(t * 10 + 1.2) * s) * pedal + 0.3 * topple, 0.5, 0.2);
            }
        },
    },

    /** Down on the behind with the legs out in front, a bounce, and a long think about it. */
    sitDown: {
        duration: 2.4,
        fn: (o, t, _p, d) => {
            const down = smooth(seg(t, 0, 0.18));
            const b = max(0, jelly(t - 0.18, 14, 5)) * (t > 0.18 ? 1 : 0);
            const daze = smooth(seg(t, 0.5, 0.9));
            hipsRest(o, 0, -(d.legLength - 0.09) * down + 0.18 * b, -0.18 * down, -0.12 * down + 0.1 * b);
            torso(o, 0.12, 0.05, 0.1 - 0.35 * b, 0.05 + 0.12 * daze * sin(t * 3.4), 0, 0.3 * daze * cos(t * 3.4), 0.1 * daze * sin(t * 3.4));
            for (const sd of SIDES) {
                leg(o, sd, 1.5 * down + 0.25 * b, 0.08 + 0.2 * b, -0.35, 0.26);
                arm(o, sd, -0.45 * down + 1.4 * b, 0.45 + 0.6 * b, 0.1);
            }
        },
    },

    /** Up on the toes with the arms going round, trying not to. */
    windmill: {
        loop: true,
        fn: (o, t, p, d) => {
            const lean = 0.2 + 0.16 * sin(t * 5.2) + 0.25 * p.amount;
            hipsRest(o, 0.02 * sin(t * 9), 0.015, -0.1 * lean, lean);
            torso(o, -0.12 - 0.3 * lean, -0.15, -0.1, -0.12);
            for (const sd of SIDES) {
                const a = t * 13 + (sd === "L" ? 0 : Math.PI);
                arm(o, sd, a % TAU, 0.45 + 0.15 * sin(a), 0.12);
            }
            plantFeet(o, d, 1, 0.02, -0.02, 1.1);
            for (const sd of SIDES) o.setIK(sd === "L" ? "legL" : "legR", 1, sideSign(sd) * d.hipX * 1.1, 0.19, 0.03 * sideSign(sd), 1, 0.85);
        },
    },

    /** Crouched, arms over the head, one eye on whatever is coming down. */
    duck: {
        loop: true,
        fn: (o, t, _p, d) => {
            const f = smooth(seg(t, 0, 0.2));
            const shake = 0.02 * sin(t * 42) * f;
            const peek = smooth(seg(sin(t * 2.4), 0.55, 0.9));
            hipsRest(o, shake, -0.52 * d.legLength * f, -0.12 * f, 0.42 * f);
            torso(o, 0.42 * f, 0.3 * f, 0.1 * f - 0.6 * peek, 0.2 * f - 0.55 * peek, 0, 0.35 * peek);
            for (const sd of SIDES) arm(o, sd, 2.3 * f, 0.38, 2.05 * f, -0.3);
            plantFeet(o, d, 1, 0.12, -0.06, 1.6);
        },
    },

    /** The world goes round and the feet try to keep up with it. */
    dizzy: {
        loop: true,
        fn: (o, t, _p, d) => {
            const a = t * 4.1;
            const x = 0.17 * sin(a);
            const z = 0.12 * cos(a);
            const step = sin(a * 1.0);
            hipsRest(o, x, -0.1 + 0.03 * cos(a * 2), z, 0.16 + 0.14 * cos(a), 0.15 * sin(a), -0.24 * sin(a));
            torso(o, 0.12 + 0.14 * cos(a + 0.5), 0.08, 0.12 * cos(a + 1.2), 0.25 * cos(a + 1.6), 0.2 * sin(a), 0.4 * sin(a + 1.6), -0.24 * sin(a + 0.6));
            arm(o, "L", 0.35 + 0.35 * sin(a + 0.8), 0.95 + 0.35 * cos(a), 0.35);
            arm(o, "R", 0.35 - 0.35 * sin(a + 0.8), 0.95 - 0.35 * cos(a), 0.35);
            // one foot crosses over in front of the other to catch up
            o.setIK("legL", 1, d.hipX * 1.5 + 0.16 * max(0, -step) * -1.6 + x * 0.5, 0.1 + 0.09 * max(0, -cos(a)), 0.05 + 0.14 * max(0, -step));
            o.setIK("legR", 1, -d.hipX * 1.5 + 0.16 * max(0, step) * 1.6 + x * 0.5, 0.1 + 0.09 * max(0, cos(a)), 0.05 + 0.14 * max(0, step));
        },
    },

    /** Holding on to something that is leaving without asking. The event lays the body out behind it. */
    towed: {
        loop: true,
        fn: (o, t, _p, _d) => {
            const w = sin(t * 17);
            hipsRest(o, 0, 0, 0, 0.12 * sin(t * 8), 0, 0.12 * sin(t * 6.3));
            torso(o, -0.12, -0.12, -0.1, -0.3, 0, 0.18 * w);
            for (const sd of SIDES) {
                const s = sideSign(sd);
                arm(o, sd, 3.05, 0.04, 0.05);
                leg(o, sd, -0.1 + 0.5 * w * s, 0.35 + 0.35 * max(0, -w * s), 0.7, 0.3 + 0.1 * w);
            }
        },
    },

    /** Heels over head and up again, tucked tight. */
    roll: {
        duration: 1.05,
        fn: (o, t, _p, d) => {
            const u = smooth(seg(t, 0, 0.8));
            const tuck = sin(Math.PI * clamp01(seg(t, 0.05, 0.8)));
            const rise = smooth(seg(t, 0.72, 1.05));
            const r = 0.36;
            hipsRest(o, 0, -(d.legLength + 0.1 - r) * max(tuck, 1 - rise) * smooth(seg(t, 0, 0.12)) + 0.16 * tuck * (0.5 - 0.5 * cos(u * TAU)), 0.1 * tuck, 0.9 * (1 - u) * smooth(seg(t, 0, 0.1)) + TAU * u);
            torso(o, 0.55 * tuck, 0.42 * tuck, 0.45 * tuck, 0.35 * tuck);
            for (const sd of SIDES) {
                leg(o, sd, 0.35 + 1.75 * tuck, 0.35 + 1.85 * tuck, 0.2, 0.06);
                arm(o, sd, 0.6 + 0.6 * tuck, 0.3, 0.6 + 1.1 * tuck);
            }
        },
    },

    /** One leg went forwards and the other had other plans. */
    splits: {
        duration: 1.5,
        fn: (o, t, _p, d) => {
            const f = smooth(seg(t, 0, 0.2)) * (1 - smooth(seg(t, 1.05, 1.5)));
            const b = jelly(t, 22, 3) * f;
            hipsRest(o, 0, -(d.legLength - 0.1) * f + 0.04 * b, 0.02, 0.05 * f);
            torso(o, 0.02 + 0.08 * b, -0.05, 0.05, -0.18 * f + 0.1 * b);
            leg(o, "L", 1.5 * f, 0.03, -0.3 * f, 0.05);
            leg(o, "R", -1.42 * f, 0.12, 0.75 * f, 0.05);
            for (const sd of SIDES) arm(o, sd, 0.5 * f + 0.3 * b, 1.55 * f, 0.5 * f + 0.3 * sin(t * 16) * f, 0, 0.6 * f);
        },
    },

    /** Astride something that is not a horse. */
    astride: {
        duration: 1.5,
        fn: (o, t, _p, d) => {
            const f = smooth(seg(t, 0, 0.1)) * (1 - smooth(seg(t, 1.1, 1.5)));
            const b = jelly(t, 26, 3) * f;
            hipsRest(o, 0, (0.93 - (d.legLength + 0.1)) * f + 0.05 * b, 0, 0.18 * f);
            torso(o, 0.35 * f, 0.28 * f + 0.05 * b, 0.15 * f, 0.1 * f, 0, 0.12 * sin(t * 30) * f);
            for (const sd of SIDES) {
                leg(o, sd, 0.45 * f, 0.55 * f, 0.3, 0.55 * f);
                arm(o, sd, 0.62 * f, 0.02 + 0.12 * (1 - f), 0.75 * f, -0.3 * f);
            }
        },
    },

    /** Wrapped round the pole, arms and legs, going the way it goes. */
    cling: {
        loop: true,
        fn: (o, t, _p, _d) => {
            const s = 0.05 * sin(t * 24);
            hipsRest(o, 0, 0, 0, -0.05);
            torso(o, 0.12, 0.12, -0.25, -0.2 + s, 0, 0.5 * sin(t * 4.5));
            for (const sd of SIDES) {
                arm(o, sd, 1.9, -0.12, 1.0);
                leg(o, sd, 1.55, 1.5, 0.3, -0.12 + s * sideSign(sd));
            }
        },
    },

    /** Hopping, both hands round the other foot. */
    hopFoot: {
        loop: true,
        fn: (o, t, _p, d) => {
            const hop = Math.abs(sin(t * 8.2));
            hipsRest(o, -0.03, -0.1 + 0.16 * hop, 0, 0.22, 0.2 * sin(t * 4.1));
            torso(o, 0.35, 0.2, -0.15, -0.25, 0, 0.35 * sin(t * 4.1));
            o.setIK("legR", 1, -d.hipX * 0.7, 0.1 + 0.16 * hop, 0, 1, 0.35 * hop);
            leg(o, "L", 1.6, 2.0, 0.1, 0.25);
            arm(o, "L", 0.95, 0.12, 0.85, -0.25);
            arm(o, "R", 0.95, -0.12, 0.95, -0.25);
        },
    },

    /** Both hands to the nose, doubled up, stamping. */
    noseHold: {
        loop: true,
        fn: (o, t, _p, d) => {
            const f = smooth(seg(t, 0, 0.14));
            const stamp = sin(t * 9.5);
            hipsRest(o, 0.03 * stamp, -0.09 * f, -0.06 * f, 0.34 * f, 0.12 * stamp);
            torso(o, 0.3 * f, 0.2 * f, 0.05, 0.1 * f + 0.08 * sin(t * 19), 0, 0.16 * sin(t * 6));
            for (const sd of SIDES) arm(o, sd, 1.28 * f, -0.02, 2.0 * f, -0.42 * f);
            o.setIK("legL", 1, d.hipX * 1.3, 0.1 + 0.1 * max(0, stamp), 0.08);
            o.setIK("legR", 1, -d.hipX * 1.3, 0.1 + 0.1 * max(0, -stamp), -0.04);
        },
    },

    /** Met a wall with the top of the head: upright in the water, going round slowly. */
    bonked: {
        loop: true,
        fn: (o, t) => {
            const a = t * 5;
            hipsRest(o, 0.04 * sin(a), -0.05, 0.03 * cos(a), 0.1);
            torso(o, 0.05 + 0.08 * cos(a), 0, 0.2 * cos(a), 0.22 * cos(a), 0, 0.45 * sin(a), 0.16 * sin(a));
            for (const sd of SIDES) {
                arm(o, sd, 0.55, 1.1, 0.5);
                leg(o, sd, 0.35 + 0.2 * sin(a) * sideSign(sd), 0.8, 0.5);
            }
        },
    },
} satisfies Record<string, Clip>;
