/** The torso gains most ground at the centre of a finish-line dip. */
export const DIP_LEN = 0.55;
export const DIP_PEAK = [0.15, 0.4] as const;

/** Seconds saved, evaluated at the unassisted crossing, before rounding the race clock. */
function dipGain(age: number): number {
    if (age < 0 || age > DIP_LEN) return 0;
    if (age >= DIP_PEAK[0] && age <= DIP_PEAK[1]) return 0.045;
    if (age >= DIP_PEAK[0] - 0.1 && age <= DIP_PEAK[1] + 0.1) return 0.022;
    return 0.008;
}

/**
 * Time from this frame's start to the crossing. Judge the chest as soon as it crosses,
 * even if the hips reach the line on a later frame. A last-instant dip cannot go back
 * in time to take the lead. The pool calls this without a dip, at hand contact.
 */
export function crossing(remaining: number, speed: number, dt: number, dipLeft = 0): { offset: number; gain: number } | null {
    if (dt <= 0 || speed <= 0) return null;
    const eta = Math.max(0, remaining / speed);
    if (eta > dt + (dipLeft > 0 ? 0.045 : 0)) return null;
    const gain = dipLeft > 0 ? Math.min(eta, dipGain(DIP_LEN - dipLeft + eta)) : 0;
    const offset = Math.max(0, eta - gain);
    return offset <= dt ? { offset, gain } : null;
}

/** Seconds between strokes. The meter, audio and judge all use this same clock. */
export const STROKE_PERIOD = 0.44;
export const STROKE_EARLY = 0.14;
export const STROKE_LATE = 0.18;

/** A clean catch earns full propulsion. Repeating an arm or splashing early wastes effort. */
export function strokeGrade(interval: number, sameArm: boolean, scale: number): number {
    const ratio = interval / STROKE_PERIOD;
    if (sameArm) return 0.2;
    if (ratio < 0.7) return 0.12;
    if (ratio < 1 - STROKE_EARLY * scale) return 0.7;
    if (ratio <= 1 + STROKE_LATE * scale) return 1.08;
    return 0.85;
}

/** The orbit gets faster with every turn. Keep the tap windows playable at full
 * speed and use the same angular widths on the meter and in the judge. */
export function turnWindow(speed: number, scale: number): { perfect: number; good: number; near: number } {
    const good = Math.max(0.42, speed * 0.055) * scale;
    return { perfect: Math.max(0.16, speed * 0.027) * scale, good, near: Math.min(good * 2, 2.4) };
}

/** Controls are polled once per frame. Judge the middle of that sample, using
 * an unwrapped target so the late tail of a turn cannot count toward the next. */
export function turnGrade(before: number, after: number, goal: number, speed: number, scale: number) {
    const delta = (before + after) * 0.5 - goal;
    const window = turnWindow(speed, scale);
    if (delta < -Math.PI) return null;
    return {
        ms: Math.round(1000 * delta / speed),
        grade: Math.abs(delta) < window.perfect ? "perfect" : Math.abs(delta) < window.good ? "good" : Math.abs(delta) < window.near ? "near" : "miss",
    } as const;
}
