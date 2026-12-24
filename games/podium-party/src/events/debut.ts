import { clamp } from "./base";

/**
 * Somebody's very first race. One idea, taught by doing it: a few strides on the spot until the beat
 * is found, then a hundred metres with nothing else to think about (no coil, no lean, no dip, no false
 * starts), against a field that keeps them company. Every other race is run straight.
 */
export const LESSON = {
    /** clean strides that end the lesson */
    clean: 5,
    /** and how long it goes on without them (s) */
    longest: 11,
    /** how hard the legs work on the spot: enough to keep the beat at a walk */
    effort: 0.3,
};

/** Where each rival means to be against the newcomer (m), at the half and at the line, by how clean the running is. */
const COMPANY = {
    half: [1.7, 0.7, -0.9, -2.2, -3.4, -4.6, -6],
    clean: [-0.35, -1.1, -2, -3.1, -4.2, -5.4, -7],
    fair: [0.9, 0.35, -0.6, -1.7, -2.9, -4.2, -6],
    ragged: [2.6, 1.7, 0.9, -0.7, -2, -3.6, -5.4],
};

/** The speed that keeps rival `i` company with a newcomer who is `at` metres out at `speed`, planting `eff` (0..1) cleanly. */
export function companySpeed(i: number, dist: number, at: number, speed: number, eff: number, length: number): number {
    const end = eff > 0.6 ? COMPANY.clean : eff > 0.38 ? COMPANY.fair : COMPANY.ragged;
    const k = clamp((at / length - 0.45) / 0.45, 0, 1);
    const want = (COMPANY.half[i] ?? -7) * (1 - k) + (end[i] ?? -8) * k;
    // they never stop to wait: somebody who puts the pad down still sees a race go by
    return clamp(speed + (at + want - dist) * 0.9, 5.4, 11.6);
}
