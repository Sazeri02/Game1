import type { Game } from "./game";
import type { EventId } from "./types";
import { Controls } from "../core/input";
import { short } from "../ui/glyphs";
import { TONE } from "../ui/tone";
import { t, tr } from "../text/t";

/**
 * Warm-ups: an optional, skippable rehearsal of the event's own verb, run from the intro card.
 * Nothing is at stake - a miss costs nothing - but every clean rep banks a little crowd before
 * the real thing starts. Each drill rehearses what that event will actually ask of your hands:
 *
 *   beat - the stride: tap the feet in alternation on the ring (sprint, hurdles, swim)
 *   tap  - one tap as the marker crosses a window that keeps moving (hammer)
 *   hold - hold, then let go inside the window (long jump, javelin, dive, archery)
 */
export type DrillMode = "beat" | "tap" | "hold";

export interface DrillSpec {
    mode: DrillMode;
    title: string;
    /** What the coach says as you start. */
    coach: string;
    reps: number;
    /** Revolution time of the first and last rep (seconds). */
    period: [number, number];
    /** Window centre as a fraction of a lap (per rep for "tap"/"hold"; beats always sit at the top). */
    centers: number[];
    /** Half-width of the window, in laps. */
    half: number;
    /** Beat mode: every n-th beat wants a different hand (e.g. the jump, the breath). */
    special?: { every: number; label: string };
    keys: string[];
    prompt: string;
    /** After the reps: how it went. */
    verdict: { tight: [string, string]; ok: [string, string]; cold: [string, string] };
}

export const DRILLS: Record<EventId, DrillSpec> = {
    sprint: {
        mode: "beat",
        title: tr("BUILD THE CADENCE"),
        coach: tr("Start slow. The stride finds its own speed."),
        reps: 8,
        period: [0.62, 0.36],
        centers: [1],
        half: 0.13,
        keys: ["left", "right"],
        prompt: tr("Alternate on the beat. It speeds up"),
        verdict: {
            tight: [tr("LOOSE"), tr("Hamstrings: informed. Gun: bring it.")],
            ok: [tr("WARM-ISH"), tr("Good enough for a first round.")],
            cold: [tr("STILL COLD"), tr("Nothing's pulled. Probably.")],
        },
    },
    hurdles: {
        mode: "beat",
        title: tr("THREE TO THE HURDLE"),
        coach: tr("Three strides, then up. Always three."),
        reps: 8,
        period: [0.5, 0.42],
        centers: [1],
        half: 0.13,
        special: { every: 4, label: tr("JUMP") },
        keys: ["left", "right", "action"],
        prompt: tr("Alternate, then {action} on every fourth"),
        verdict: {
            tight: [tr("CLEARED"), tr("Three, three, three. You could do this asleep.")],
            ok: [tr("CLIPPED A FEW"), tr("The hurdles will forgive you. Once.")],
            cold: [tr("TRIPPED UP"), tr("That was a drill. The hurdles are taller.")],
        },
    },
    longJump: {
        mode: "hold",
        title: tr("FIND THE BOARD"),
        coach: tr("Load it up. Let it go at the top."),
        reps: 3,
        period: [1.1, 0.9],
        centers: [0.5, 0.5, 0.5],
        half: 0.065,
        keys: [tr("hold action")],
        prompt: tr("Hold {action}, let go in the bright band"),
        verdict: {
            tight: [tr("BOARD FOUND"), tr("Toe on the line, not over it.")],
            ok: [tr("NEARLY"), tr("The board is exactly where you left it.")],
            cold: [tr("NO-JUMP"), tr("Red flag. Practice flag. Still a flag.")],
        },
    },
    javelin: {
        mode: "hold",
        title: tr("THE THROWING ARM"),
        coach: tr("Load the arm. Release when it feels forty."),
        reps: 3,
        period: [1.3, 1.0],
        centers: [0.44, 0.5, 0.4],
        half: 0.06,
        keys: [tr("hold action")],
        prompt: tr("Hold {action}, let go in the bright band"),
        verdict: {
            tight: [tr("ARM LOOSE"), tr("Shoulder: warm. Ego: also warm.")],
            ok: [tr("GETTING THERE"), tr("Close enough. The wind will do the rest.")],
            cold: [tr("SHOULDER CRACK"), tr("That was just the sound of the shoulder warming up.")],
        },
    },
    hammer: {
        mode: "tap",
        title: tr("THE SWING"),
        coach: tr("Let it come round. Tap when it crosses."),
        reps: 6,
        period: [1.3, 0.8],
        centers: [0.3, 0.55, 0.8, 0.35, 0.65, 0.25],
        half: 0.085,
        keys: ["action"],
        prompt: tr("Tap {action} as the marker crosses the gold"),
        verdict: {
            tight: [tr("IN THE GROOVE"), tr("The ball is on a string. You are the string.")],
            ok: [tr("WOBBLY"), tr("A hammer round the ear is a learning moment.")],
            cold: [tr("DIZZY"), tr("Look at the horizon. It's the one that isn't moving.")],
        },
    },
    poleVault: {
        mode: "tap",
        title: tr("PLANT, INVERT, FLY"),
        coach: tr("Three taps. The pole does the rest, if you let it."),
        reps: 6,
        period: [1.2, 0.85],
        centers: [0.5, 0.35, 0.7, 0.5, 0.35, 0.7],
        half: 0.08,
        keys: ["action"],
        prompt: tr("Tap {action} as the marker crosses the gold"),
        verdict: {
            tight: [tr("SPRING LOADED"), tr("The pole and you have an understanding.")],
            ok: [tr("A BIT BENT"), tr("The pole is meant to be. You, less so.")],
            cold: [tr("SNAPPED"), tr("That was the practice pole. Don't touch the good one.")],
        },
    },
    highJump: {
        mode: "beat",
        title: tr("CLAP, CLAP, CLAP"),
        coach: tr("They clap quicker and quicker. So do you."),
        reps: 9,
        period: [0.5, 0.32],
        centers: [1],
        half: 0.1,
        keys: ["left", "right"],
        prompt: tr("Tap {left} {right} on every clap"),
        verdict: {
            tight: [tr("ON THE CLAP"), tr("Eight thousand people, and you all agree.")],
            ok: [tr("NEAR THE CLAP"), tr("The bar will not notice. The bar notices everything.")],
            cold: [tr("OFF THE CLAP"), tr("That was a very small round of applause, all on your own.")],
        },
    },
    swim: {
        mode: "beat",
        title: tr("STROKE, STROKE, BREATHE"),
        coach: tr("Pull, pull, pull, breathe. Lungs are not optional."),
        reps: 8,
        period: [0.8, 0.62],
        centers: [1],
        half: 0.14,
        special: { every: 4, label: tr("BREATHE") },
        keys: ["left", "right", "action"],
        prompt: tr("Alternate, then {action} to breathe on every fourth"),
        verdict: {
            tight: [tr("STREAMLINED"), tr("Water: displaced efficiently.")],
            ok: [tr("SOME SPLASH"), tr("Splash is a form of expression.")],
            cold: [tr("SWALLOWED THE POOL"), tr("The pool is no shorter. You are no drier.")],
        },
    },
    trampoline: {
        mode: "hold",
        title: tr("ROUND, AND STOP"),
        coach: tr("Hold to go round. Let go to stop. The bit in between is the sport."),
        reps: 3,
        period: [1.3, 0.95],
        centers: [0.72, 0.84, 0.78],
        half: 0.07,
        keys: [tr("hold action")],
        prompt: tr("Hold {action}, let go in the gold"),
        verdict: {
            tight: [tr("FEET FIRST"), tr("Every time. The bed is almost disappointed.")],
            ok: [tr("NEARLY UPRIGHT"), tr("Which is what they say about the pier.")],
            cold: [tr("SPIN CYCLE"), tr("Forty degrees, no pre-wash.")],
        },
    },
    clays: {
        mode: "tap",
        title: tr("ONE PRESS"),
        coach: tr("Look where it is going. Not where it is. It has left."),
        reps: 5,
        period: [1.25, 0.8],
        centers: [0.55, 0.8, 0.42, 0.68, 0.9],
        half: 0.055,
        keys: ["action"],
        prompt: tr("Tap {action} as it goes through"),
        verdict: {
            tight: [tr("CLEAN BREAKS"), tr("Somebody will be sweeping that up for a week.")],
            ok: [tr("CHIPPED A FEW"), tr("They will remember you.")],
            cold: [tr("ALL STILL FLYING"), tr("There is a lot of sky. You have found most of it.")],
        },
    },
    weightlifting: {
        mode: "beat",
        title: tr("HUP, HUP, HUP"),
        coach: tr("They shout. You push. It works for pianos as well."),
        reps: 7,
        period: [0.72, 0.6],
        centers: [1],
        half: 0.11,
        keys: ["action"],
        prompt: tr("Tap {action} on every shout"),
        verdict: {
            tight: [tr("ALL TOGETHER"), tr("Eight thousand people and one pair of legs.")],
            ok: [tr("MOSTLY TOGETHER"), tr("The legs heard it. They were thinking it over.")],
            cold: [tr("ON YOUR OWN"), tr("It is much lighter when everybody pushes at once.")],
        },
    },
    dive: {
        mode: "hold",
        title: tr("HOLD THE TUCK"),
        coach: tr("Hold it, hold it, hold it... and spring."),
        reps: 3,
        period: [1.5, 1.2],
        centers: [0.92, 0.88, 0.95],
        half: 0.05,
        keys: [tr("hold action")],
        prompt: tr("Hold {action}, let go at the very top"),
        verdict: {
            tight: [tr("NERVES OF STEEL"), tr("The judges can feel the confidence from here.")],
            ok: [tr("SPRINGY"), tr("Technically a spring. Technically.")],
            cold: [tr("LEGS OF JELLY"), tr("Ten metres is a long way to think about this.")],
        },
    },
    archery: {
        mode: "hold",
        title: tr("SETTLE THE BREATH"),
        coach: tr("Draw. Breathe out. Let go on the empty lung."),
        reps: 3,
        period: [2.2, 1.9],
        centers: [0.8, 0.72, 0.85],
        half: 0.06,
        keys: [tr("hold action")],
        prompt: tr("Hold {action}, let go when the breath is out"),
        verdict: {
            tight: [tr("STEADY"), tr("Pulse: unremarkable. Excellent.")],
            ok: [tr("A LITTLE SHAKY"), tr("Bow arm: caffeinated.")],
            cold: [tr("TWANG"), tr("The bow has opinions about your breathing.")],
        },
    },
    relay: {
        mode: "tap",
        title: tr("GO, THEN HANDS"),
        coach: tr("One to set off, one for the baton. Never both at once."),
        reps: 6,
        period: [1.1, 0.9],
        centers: [0.55, 0.75, 0.5, 0.75, 0.6, 0.75],
        half: 0.08,
        keys: ["action"],
        prompt: tr("Tap {action} as the marker crosses the gold"),
        verdict: {
            tight: [tr("SAFE HANDS"), tr("You could be trusted with a tray of drinks.")],
            ok: [tr("MOSTLY SAFE"), tr("Trusted with a tray. Not with drinks on it.")],
            cold: [tr("BUTTER ON EVERYTHING"), tr("That was a practice baton. It has been through a lot.")],
        },
    },
};

type Verdict = "tight" | "ok" | "cold";

export interface DrillOptions {
    /** Whose keys drive the drill (solo: every key; party: that player's own set). */
    ctl?: Controls;
    /** Horizontal position (%) for the drill's popups: centred solo, each player's half in a party. */
    x?: number;
    /**
     * Seconds a hold rep may wait for its first press before it counts as missed (party: the other
     * player can't skip for you, so an idle partner never stalls the warm-up).
     */
    idle?: number;
}

/** The timing engine behind a drill; the event hosts it and reacts to what it reports. */
export class Drill {
    public hits = 0;
    public done = false;
    /** Reps resolved so far. */
    public resolved = 0;
    /** Dot position (laps), window, label for the ring. */
    public dot = 0;
    public winStart = 0;
    public winEnd = 0;
    public label = "";
    public holding = false;

    private _t = 0;
    private readonly _starts: number[] = [];
    private readonly _lens: number[] = [];
    private readonly _res: (boolean | undefined)[];
    private _lastFoot: "left" | "right" | null = null;
    private _heldT = 0;
    private _holdRep = 0;
    private _gap = 0;
    private _endT = -1;
    private _wait = 0;
    private readonly _ctl: Controls;
    private readonly _x: number;
    private readonly _idle: number;

    constructor(
        private readonly _game: Game,
        public readonly spec: DrillSpec,
        private readonly _botSkill = 0,
        opts: DrillOptions = {}
    ) {
        this._ctl = opts.ctl ?? new Controls(_game.input, 0);
        this._x = opts.x ?? 50;
        this._idle = opts.idle ?? Infinity;
        let s = 0;
        this._res = new Array(spec.reps).fill(undefined);
        for (let k = 0; k < spec.reps; k++) {
            const f = spec.reps > 1 ? k / (spec.reps - 1) : 0;
            const len = spec.period[0] + (spec.period[1] - spec.period[0]) * f;
            this._starts.push(s);
            this._lens.push(len);
            s += len;
        }
        // the first beat gets a lead-in so nobody is judged before the ring has even moved
        this._gap = spec.mode === "hold" ? 0.5 : 0;
    }

    private _center(k: number): number {
        const c = this.spec.centers;
        return c[Math.min(k, c.length - 1)];
    }

    /** Beats sit at the end of the lap (the ring's top); taps and holds drift with the centres. */
    private _target(k: number): number {
        return this._starts[k] + this._lens[k] * (this.spec.mode === "beat" ? 1 : this._center(k));
    }

    private _first(): number {
        const i = this._res.findIndex((r) => r === undefined);
        return i < 0 ? this.spec.reps : i;
    }

    private _expects(k: number): "left" | "right" | "action" {
        const sp = this.spec.special;
        if (sp && (k + 1) % sp.every === 0) return "action";
        return this._lastFoot === "left" ? "right" : "left";
    }

    private _judge(k: number, ok: boolean, text: string): void {
        if (this._res[k] !== undefined) return;
        this._res[k] = ok;
        this.resolved++;
        if (ok) this.hits++;
        const g = this._game;
        g.hud.popup(text, this._x, 31, ok ? TONE.great : TONE.bad);
        if (ok) {
            g.audio.blip(1 + 0.08 * this.hits);
            g.audio.beep(true);
        } else g.audio.bad();
        this.onJudge?.(ok, k);
        if (this.resolved >= this.spec.reps) this._endT = this._t + 0.7;
    }

    public onJudge?: (ok: boolean, rep: number) => void;

    public get result(): Verdict {
        const f = this.hits / this.spec.reps;
        return f >= 0.85 ? "tight" : f >= 0.45 ? "ok" : "cold";
    }

    public update(dt: number): void {
        if (this.done) return;
        this._t += dt;
        const sp = this.spec;
        if (this._endT >= 0) {
            if (this._t >= this._endT) this.done = true;
            return;
        }
        if (sp.mode === "hold") this._updateHold(dt);
        else this._updateTiming();
        // ring: dot on the lap of the pending rep, with its window
        const k = Math.min(this._first(), sp.reps - 1);
        if (sp.mode === "hold") {
            const c = this._center(this._holdRep);
            this.winStart = c - sp.half;
            this.winEnd = c + sp.half;
            this.dot = this.holding ? this._heldT / this._lens[this._holdRep] : 0;
            this.label = this.holding ? "" : `${this.hits}/${sp.reps}`;
        } else {
            // time-rep whose lap we are on
            let tk = 0;
            for (let j = 0; j < sp.reps; j++) if (this._t >= this._starts[j]) tk = j;
            this.dot = ((this._t - this._starts[tk]) / this._lens[tk]) % 1;
            const c = sp.mode === "beat" ? 1 : this._center(k);
            this.winStart = c - sp.half;
            this.winEnd = c + sp.half;
            const want = sp.mode === "beat" && k < sp.reps ? this._expects(k) : "action";
            this.label = want === "action" && sp.special ? sp.special.label : sp.mode === "beat" ? short(want === "left" ? "left" : "right", this._ctl.channel) : `${this.hits}/${sp.reps}`;
            if (sp.mode === "beat" && want === "action" && !sp.special) this.label = "";
        }
    }

    // -------------------------------------------------------------- beat & tap
    private _updateTiming(): void {
        const sp = this.spec;
        const inp = this._ctl;
        const k = this._first();
        if (k >= sp.reps) return;
        const T = this._target(k);
        const len = this._lens[k];
        // a bot rehearses perfectly: it presses on the beat (with a touch of human wobble)
        let pressed: "left" | "right" | "action" | null = null;
        if (inp.bot) {
            const aim = T + (this._botSkill > 0 ? (Math.sin(k * 2.7) * this._botSkill * sp.half * len) : 0);
            if (this._t >= aim) pressed = sp.mode === "beat" ? this._expects(k) : "action";
        } else if (inp.pressed("left")) pressed = "left";
        else if (inp.pressed("right")) pressed = "right";
        else if (inp.pressed("action")) pressed = "action";

        if (pressed && this._t >= T - len * 0.38) {
            const d = (this._t - this._game.lag - T) / len;
            const want = sp.mode === "beat" ? this._expects(k) : "action";
            const inWindow = Math.abs(d) <= sp.half;
            if (!inWindow) this._judge(k, false, d < 0 ? t("EARLY") : t("LATE"));
            else if (pressed !== want) this._judge(k, false, want === "action" ? t("WRONG HAND") : pressed === "action" ? t("NOT YET") : t("SAME FOOT"));
            else {
                this._judge(k, true, Math.abs(d) < sp.half * 0.4 ? t("ON IT") : t("GOOD"));
                if (pressed === "left" || pressed === "right") this._lastFoot = pressed;
            }
            if (pressed === "left" || pressed === "right") this._lastFoot = pressed;
        }
        // let one slip past without a press
        if (this._res[k] === undefined && this._t - this._game.lag > T + len * sp.half) this._judge(k, false, t("MISSED"));
    }

    // -------------------------------------------------------------------- hold
    private _updateHold(dt: number): void {
        const sp = this.spec;
        const inp = this._ctl;
        const k = this._first();
        if (k >= sp.reps) return;
        this._holdRep = k;
        const c = this._center(k);
        const len = this._lens[k];
        if (this._gap > 0) {
            this._gap -= dt;
            return;
        }
        if (!this.holding) {
            const start = inp.bot ? true : inp.pressed("action");
            if (start) {
                inp.grip();
                this.holding = true;
                this._heldT = 0;
                this._wait = 0;
                this._game.audio.beep(false);
            } else if ((this._wait += dt) > this._idle) {
                // nobody home: the rep goes by (a party partner can't skip it for you)
                this._wait = 0;
                this._judge(k, false, t("MISSED"));
                this._gap = 0.4;
            }
            return;
        }
        this._heldT += dt;
        const p = this._heldT / len;
        const release = inp.bot ? p >= c + (this._botSkill > 0 ? Math.sin(k * 2.1) * this._botSkill * sp.half : 0) : inp.letGo || !inp.held;
        if (release) {
            this.holding = false;
            const ok = Math.abs(p - c) <= sp.half;
            this._judge(k, ok, ok ? (Math.abs(p - c) < sp.half * 0.4 ? t("ON IT") : t("GOOD")) : p < c ? t("TOO SOON") : t("TOO LATE"));
            this._gap = 0.55;
        } else if (p > c + sp.half + 0.1) {
            // held it past the gold: that one is spoilt, let go whenever
            this.holding = false;
            this._judge(k, false, t("TOO LATE"));
            this._gap = 0.9;
        }
    }
}
