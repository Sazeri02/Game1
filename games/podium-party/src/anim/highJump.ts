import { SIDES, TAU, abs, arm, clamp01, hipsRest, leg, max, plantFeet, seg, sideSign, sin, smooth, torso, type Clip } from "./shape";

/**
 * Over the bar backwards. The root carries the turn and the tip; the body only has to go tall off the
 * ground, long over the bar, and up at the ends once the middle is across.
 */
export const HIGH_JUMP = {
    /**
     * amount: 0 leaving the ground .. 1 down on the bed; aux: how far arched; drive: how far the heels have
     * been flicked up. side 1: off the left foot, the right knee leading.
     */
    flop: {
        loop: true,
        fn: (o, t, p) => {
            const rise = 1 - smooth(seg(p.amount, 0.1, 0.36));
            const lie = 1 - rise;
            const arch = smooth(p.aux) * lie;
            const kick = smooth(p.drive ?? 0) * lie;
            const free = p.side > 0 ? "R" : "L";
            const plant = p.side > 0 ? "L" : "R";
            // (the shoulders do not drop until they are well across)
            const hang = arch * smooth(seg(p.amount, 0.42, 0.6));
            const slack = lie * (1 - arch) * (1 - kick);
            // the knee that leads, and the leg that did the work
            leg(o, free, 1.5 * rise + 0.62 * slack - 0.62 * arch + 1.5 * kick, 1.55 * rise + 0.75 * slack + 1.5 * arch * (1 - kick) + 0.12 * kick, 0.5, 0.05 + 0.12 * arch);
            leg(o, plant, -0.22 * rise + 0.5 * slack - 0.6 * arch + 1.38 * kick, 0.06 * rise + 0.85 * slack + 1.42 * arch * (1 - kick) + 0.16 * kick, 0.6, 0.05 + 0.12 * arch);
            hipsRest(o, 0, 0, 0, 0.12 * kick);
            torso(o, 0.06 * rise + 0.2 * slack - 0.2 * arch - 0.24 * hang + 0.42 * kick, -0.05 * rise + 0.12 * slack - 0.36 * hang + 0.3 * kick, -0.1 * rise + 0.12 * slack - 0.2 * hang + 0.36 * kick, 0.1 * slack - 0.34 * hang + 0.36 * kick, 0.32 * rise * (p.side > 0 ? 1 : -1), 0.3 * rise);
            for (const sd of SIDES) {
                const lead = sd === free ? 1 : 0.62;
                arm(o, sd, 2.55 * lead * rise + 0.55 * slack - 0.25 * arch + 1.05 * kick, 0.12 + 0.3 * lie + 0.32 * arch + 0.05 * sin(t * 8) * lie * sideSign(sd), 0.2 + 0.4 * rise * (1 - lead) + 0.35 * slack + 0.15 * arch);
            }
        },
    },

    /** Under a bar there was half a metre of room under. */
    limbo: {
        loop: true,
        fn: (o, t, p, d) => {
            const back = smooth(p.amount);
            const step = p.phase * TAU;
            const sway = sin(step);
            // knees over the toes, seat down behind them, and everything above that laid out flat
            hipsRest(o, 0.03 * sway, -0.36 * d.legLength * back, -0.12 * back, -0.62 * back, 0.1 * sway, 0.07 * sway);
            torso(o, -0.4 * back, -0.3 * back, 0.42 * back, 0.55 * back, 0.12 * sway, 0, 0.1 * sway);
            for (const sd of SIDES) arm(o, sd, 0.1 + 0.2 * sin(t * 7 + sideSign(sd)) * back, 0.2 + 1.3 * back, 0.15, 0, 0.3 * sin(t * 9) * back);
            plantFeet(o, d, 1, 0, 0, 1.7);
            o.setIK("legL", 1, d.hipX * 1.7, 0.1 + 0.07 * max(0, sin(step + 1.2)), 0.2 * back + 0.13 * sway);
            o.setIK("legR", 1, -d.hipX * 1.7, 0.1 + 0.07 * max(0, -sin(step + 1.2)), 0.2 * back - 0.13 * sway);
        },
    },

    /** Flat on the front and bent up at both ends, with nothing touching but the middle. */
    banana: {
        loop: true,
        fn: (o, t) => {
            hipsRest(o, 0, 0, 0, 0);
            torso(o, -0.3, -0.34, -0.3, -0.22);
            for (const sd of SIDES) {
                arm(o, sd, -0.5, 0.42 + 0.06 * sin(t * 13), 0.1);
                leg(o, sd, -0.52, 0.62, 0.7, 0.07);
            }
        },
    },

    /** Hung over a bar on the small of the back, both ends down. amount: how much they mind; aux: how much room there is to hang in. */
    draped: {
        loop: true,
        fn: (o, t, p) => {
            const mind = clamp01(p.amount);
            const room = clamp01(p.aux);
            const swing = 0.07 * sin(t * 2.6);
            hipsRest(o, 0, 0, 0, -0.1 + swing * 0.4);
            torso(o, -0.55 * room + swing, -0.5 * room + swing, 0.25 - 0.65 * room, 0.3 - 0.65 * room, 0, 0.5 * mind * sin(t * 4));
            for (const sd of SIDES) {
                const s = sideSign(sd);
                arm(o, sd, 2.75 + 0.35 * mind * sin(t * 10 + s), 0.25 + 0.2 * mind * abs(sin(t * 6 + s)), 0.15);
                leg(o, sd, -0.72 * room + 0.5 * mind * sin(t * 9) * s - swing, 0.15 + 0.9 * room + 0.4 * mind * sin(t * 9 + 1) * s, 0.4, 0.12);
            }
        },
    },

    /** Asking the crowd for it: hands clapped over the head, and the whole body going with them. */
    askClaps: {
        loop: true,
        fn: (o, _t, p, d) => {
            const open = abs(sin(p.phase * Math.PI));
            const dip = 1 - open;
            hipsRest(o, 0, -0.035 - 0.05 * dip, 0, 0.03);
            torso(o, -0.05, -0.08, -0.1, -0.12 + 0.12 * dip);
            for (const sd of SIDES) arm(o, sd, 2.78, 0.1 + 0.55 * open, 0.42 - 0.12 * open);
            plantFeet(o, d, 1, 0.05, -0.05, 1.5);
        },
    },
} satisfies Record<string, Clip>;
