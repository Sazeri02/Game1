import type { Channel, Input, Seat } from "./input";

/**
 * What the pad says to the hand. Every pulse means something the eye or the ear is also told, so
 * nobody needs it, but a runner feels their own feet and an archer their own heart.
 */
const PULSES = {
    /** a foot on the beat; a scuffed one is all weak motor */
    step: [0.16, 0.1, 45],
    scuff: [0, 0.3, 60],
    /** the leg that turns a run-up into a throw or a jump */
    plant: [0.85, 0.35, 130],
    lub: [0.4, 0, 70],
    dub: [0.2, 0, 55],
    splash: [0.7, 0.5, 240],
    crash: [1, 0.7, 320],
    gun: [0.6, 0.6, 110],
    land: [0.75, 0.3, 180],
    turn: [0.3, 0.12, 80],
    good: [0.15, 0.35, 90],
    showtime: [0.6, 0.6, 420],
} as const;
export type Pulse = keyof typeof PULSES;

type Actuator = { playEffect?: (type: string, o: { duration: number; startDelay?: number; strongMagnitude: number; weakMagnitude: number }) => Promise<unknown> };

export class Rumble {
    /** 0 off .. 1 */
    public strength = 0.7;
    /** Pulses sent, newest last (test builds look at it). */
    public readonly sent: { pad: number; pulse: Pulse; strength: number }[] = [];

    constructor(private readonly _input: Input) {}

    /** To one player's pad. Playing alone, to the pad in hand; to nobody if that is a keyboard. */
    public play(pulse: Pulse, ch: Channel, scale = 1): void {
        const own = ch === 0 ? null : this._input.deviceOf(ch as Seat);
        const pad = ch === 0 ? (this._input.lastDevice === "gamepad" ? this._input.lastPad : -1) : own?.startsWith("pad") ? Number(own.slice(3)) : -1;
        if (pad >= 0) this.pad(pad, pulse, scale);
    }

    /** To one pad, whoever holds it. */
    public pad(pad: number, pulse: Pulse, scale = 1): void {
        const k = Math.min(1, this.strength * scale);
        if (k <= 0) return;
        if (__PP_DEBUG__) {
            this.sent.push({ pad, pulse, strength: k });
            if (this.sent.length > 400) this.sent.shift();
        }
        const [strong, weak, ms] = PULSES[pulse];
        const act = (navigator.getGamepads()[pad] as (Gamepad & { vibrationActuator?: Actuator }) | null)?.vibrationActuator;
        // a pad without motors, or one that has just gone, refuses: that is its business
        act?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strong * k, weakMagnitude: weak * k }).catch(() => {});
    }
}
