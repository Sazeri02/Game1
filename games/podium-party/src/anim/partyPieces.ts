import { SIDES, TAU, abs, arm, cos, hipsRest, max, plantFeet, seg, sideSign, sin, smooth, torso, type Clip } from "./shape";

/** Party pieces: the celebrations that have to be earned (game/unlocks.ts, by the same names). */

/** Which of `n` poses a robot is in, and how far it has jerked into it. */
function tick(t: number, every: number, n: number): [from: number, to: number, u: number] {
    const k = Math.floor(t / every);
    const x = seg(t / every - k, 0, 0.24);
    // motors stop dead, and then rattle
    const u = smooth(x) + (x >= 1 ? 0.035 * sin((t / every - k) * 60) * max(0, 1 - (t / every - k) * 2.2) : 0);
    return [(((k - 1) % n) + n) % n, ((k % n) + n) % n, u];
}
/** [left swing, left twist, right swing, right twist, body yaw, head yaw, dip] */
const ROBOT = [
    [0.2, 0, 0.2, 0, 0, 0, 0], [0.2, -1.57, 0.2, 0, 0.5, 0.6, 0.05], [1.45, 0, 0.2, 0, 0.5, -0.6, 0], [1.45, 0, 1.45, 0, 0, -0.6, 0.08],
    [0.2, 0, 1.45, 0, -0.5, 0, 0], [0.2, 0, 0.2, -1.57, -0.5, 0.6, 0.05], [1.45, -1.2, 1.45, -1.2, 0, 0, 0.1], [0.2, 0.4, 0.2, 0.4, 0, 0, 0],
];

export const PARTY_PIECES = {
    /** Every joint on its own motor. */
    robot: {
        loop: true,
        fn: (o, t, _p, d) => {
            const [a, b, u] = tick(t, 0.44, ROBOT.length);
            const at = (i: number) => ROBOT[a][i] + (ROBOT[b][i] - ROBOT[a][i]) * u;
            hipsRest(o, 0, -0.05 - at(6), 0, 0.02, at(4) * 0.35);
            torso(o, 0, 0, 0, 0.02, at(4), at(5));
            arm(o, "L", at(0), 0.16, 1.57, at(1));
            arm(o, "R", at(2), 0.16, 1.57, at(3));
            plantFeet(o, d, 1, 0, 0, 1.35);
        },
    },

    /** One hand on the heart, one swept out, and down; then deeper, in case anybody missed it. */
    bow: {
        loop: true,
        fn: (o, t, _p, d) => {
            const u = (t % 2.6) / 2.6;
            const deep = Math.floor(t / 2.6) % 2 ? 1.15 : 0.95;
            const down = smooth(seg(u, 0.1, 0.36)) * (1 - smooth(seg(u, 0.62, 0.9)));
            const open = smooth(seg(u, 0.0, 0.2)) * (1 - 0.25 * smooth(seg(u, 0.86, 1)));
            hipsRest(o, 0, -0.03 - 0.075 * down, -0.17 * down, 0.12 + 0.62 * down * deep, 0, 0);
            torso(o, 0.36 * down * deep, 0.3 * down, 0.12 - 0.1 * down, 0.05 - 0.05 * down, 0.12 * down, 0.1 * sin(u * TAU));
            arm(o, "R", 0.75 + 0.1 * down, 0.05, 1.95, -0.95, 0.1);
            arm(o, "L", 0.25 + 0.4 * down, 0.45 + 1.0 * open, 0.15, 0.2, -0.25);
            o.setIK("legL", 1, d.hipX * 1.15, 0.1, 0.13);
            o.setIK("legR", 1, -d.hipX * 1.3, 0.1 + 0.02 * down, -0.17, 1, 0.16 * down);
        },
    },

    /** Nothing in the hands and nothing in tune. A windmill every fourth bar. */
    guitar: {
        loop: true,
        fn: (o, t, _p, d) => {
            const beat = t * 4.2;
            const bar = beat % 16;
            const mill = seg(bar, 11, 14);
            const strum = sin(beat * TAU * 0.5);
            const lean = smooth(0.5 + 0.5 * sin(beat * TAU / 16));
            hipsRest(o, 0.03 * sin(beat * Math.PI / 2), -0.16 - 0.03 * abs(sin(beat * Math.PI / 2)), 0.05, 0.02 - 0.16 * lean, -0.4);
            torso(o, -0.1 - 0.16 * lean, -0.08, 0.02, 0.1 + 0.16 * sin(beat * Math.PI), 0.1, 0.35, 0.12 * sin(beat * Math.PI / 4));
            // the neck of it runs up past the left shoulder; the hand walks along it
            const slide = 0.05 * sin(beat * 0.9);
            o.setIK("armL", 1, d.shoulderX + 0.2 + slide, d.shoulderY - 0.16 + slide * 0.6, 0.24);
            if (mill > 0 && mill < 1) arm(o, "R", 0.6 + smooth(mill) * TAU, 0.35, 0.25);
            else o.setIK("armR", 1, -0.05, d.shoulderY - 0.39 + 0.065 * strum, 0.22);
            o.setIK("legL", 1, d.hipX * 2.3, 0.1, 0.13);
            o.setIK("legR", 1, -d.hipX * 2.3, 0.1 + 0.035 * max(0, strum), -0.12, 1, 0.12 * max(0, strum));
        },
    },

    /** Dusts off a shoulder, looks round to see who saw, and nods: yes, that was the plan. */
    meantIt: {
        loop: true,
        fn: (o, t, _p, d) => {
            const u = (t % 4.6) / 4.6;
            const dust = smooth(seg(u, 0.02, 0.1)) * (1 - smooth(seg(u, 0.36, 0.44)));
            const hips = smooth(seg(u, 0.4, 0.5)) * (1 - smooth(seg(u, 0.92, 1)));
            const nod = seg(u, 0.6, 0.86);
            const flick = sin(u * 4.6 * 13) * dust;
            hipsRest(o, 0.035, -0.03, 0, 0.03, 0.12 * hips, 0.05);
            torso(o, -0.03, -0.05 * hips, 0.02, 0.05 + 0.2 * max(0, sin(nod * TAU * 2.5)) * (nod > 0 && nod < 1 ? 1 : 0), 0.05, 0.75 * dust - 0.55 * smooth(seg(u, 0.44, 0.52)) * (1 - smooth(seg(u, 0.56, 0.62))));
            const x = d.hipX + 0.13;
            const y = d.legLength + 0.03;
            for (const s of SIDES) {
                const sg = sideSign(s);
                if (s === "R") {
                    // across to the far shoulder, then down to the hip
                    const w = dust;
                    o.setIK("armR", 1, -x * (1 - w) + (0.15 + 0.03 * flick) * w - 0.1 * (1 - hips) * (1 - w), (y - 0.12 * (1 - hips)) * (1 - w) + (d.shoulderY + 0.1 + 0.03 * flick) * w, 0.02 + 0.13 * w);
                } else o.setIK("armL", 1, sg * (x + 0.1 * (1 - hips)), y - 0.12 * (1 - hips), 0.02);
            }
            plantFeet(o, d, 1, 0.05, -0.03, 1.4);
        },
    },

    /** Weight on one leg, saucer at the chest, little finger out. */
    tea: {
        loop: true,
        fn: (o, t, _p, d) => {
            const u = (t % 3.8) / 3.8;
            const sip = smooth(seg(u, 0.12, 0.3)) * (1 - smooth(seg(u, 0.52, 0.68)));
            const ahh = smooth(seg(u, 0.68, 0.76)) * (1 - smooth(seg(u, 0.9, 1)));
            hipsRest(o, 0.055, -0.035 - 0.01 * ahh, 0, 0.02, 0.1, 0.07);
            torso(o, -0.02, -0.03 - 0.06 * ahh, 0.02, 0.06 - 0.17 * sip + 0.08 * ahh, 0, 0.12 * cos(u * TAU), -0.05);
            o.setIK("armL", 1, 0.09, d.shoulderY - 0.13 + 0.05 * sip, 0.24);
            o.setIK("armR", 1, -0.055 + 0.03 * sip, d.shoulderY - 0.07 + 0.215 * sip, 0.245 - 0.015 * sip);
            // one ankle over the other
            o.setIK("legL", 1, d.hipX * 0.95, 0.1, 0);
            o.setIK("legR", 1, d.hipX * 1.2, 0.128, 0.13, 1, 0.55);
        },
    },
} satisfies Record<string, Clip>;

export type PartyPiece = keyof typeof PARTY_PIECES;
export const PARTY_PIECE_IDS = Object.keys(PARTY_PIECES) as PartyPiece[];
