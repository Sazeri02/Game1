import type { Seat } from "../core/input";
import { SofaCard, type SofaCall } from "../ui/sofa";
import type { Game } from "./game";
import type { Competitor } from "./types";

/** A noise each, and no quicker than this (s). */
const NOISE_GAP = 0.19;

/**
 * Something for whoever isn't up. Each attempt is put to them as a question with two answers (over or
 * under, clears it or knocks it), answered on their own left and right until the moment that decides
 * it; the best eye of the event is worth points in the evening's score. And the action button makes a
 * noise, because it is a sofa.
 */
export class Sofa {
    /** Right calls so far, by seat number. */
    public readonly right = [0, 0, 0, 0, 0];
    private _card: SofaCard | null = null;
    private _waiting: Seat[] = [];
    private _picks = new Map<Seat, boolean>();
    private _over: ((v: number) => boolean) | null = null;
    private _locked = false;
    private _noisy = false;
    private _age = 0;
    private readonly _quiet = [0, 0, 0, 0, 0];

    constructor(private readonly _game: Game) {}

    /** Puts an attempt to everyone but whoever is up. `noisy` off: the action button is busy with something else. */
    public ask(up: Competitor, call: SofaCall, over: (v: number) => boolean, noisy = true): void {
        const g = this._game;
        this._waiting = g.humans().filter((c) => c.id !== up.id).map((c) => c.playerIndex!);
        this._picks = new Map();
        this._over = over;
        this._locked = false;
        this._noisy = noisy;
        this._age = 0;
        this._card = new SofaCard(this._waiting, call, noisy);
        g.hud.custom("sofa", this._card.el);
    }

    public update(realDt: number): void {
        const card = this._card;
        if (!card) return;
        const g = this._game;
        this._age += realDt;
        for (const seat of this._waiting) {
            const ctl = g.controlsOf(seat);
            this._quiet[seat] -= realDt;
            if (this._noisy && this._quiet[seat] <= 0 && ctl.pressed("action")) {
                this._quiet[seat] = NOISE_GAP;
                g.audio.noisemaker(seat);
                g.stadium.crowd.cheer(0.12, 0.1);
                card.bounce(seat);
            }
            if (this._locked) continue;
            // (the bot guesses, a moment after it is asked)
            const guess = ctl.bot && !this._picks.has(seat) && this._age > 0.5 + seat * 0.25 ? Math.random() < 0.5 : null;
            const pick = ctl.pressed("left") ? false : ctl.pressed("right") ? true : guess;
            if (pick === null || this._picks.get(seat) === pick) continue;
            this._picks.set(seat, pick);
            card.pick(seat, pick);
            g.audio.blip(pick ? 1.3 : 1.05);
        }
    }

    /** The moment that decides it has come: no more changes of mind. */
    public lock(): void {
        if (this._locked || !this._card) return;
        this._locked = true;
        this._card.lock();
    }

    /** The mark is in. A foul lands under any line. Returns the seats who called it, or null if nobody was asked. */
    public settle(v: number): Seat[] | null {
        const card = this._card;
        if (!card || !this._over) return null;
        this.lock();
        const high = isFinite(v) && this._over(v);
        const right: Seat[] = [];
        for (const seat of this._waiting) {
            const pick = this._picks.get(seat);
            const ok = pick === undefined ? null : pick === high;
            if (ok) {
                right.push(seat);
                this.right[seat]++;
            }
            card.settle(seat, ok);
        }
        this._over = null;
        this._game.fx.later(2.6, () => this._card === card && this.close());
        return right;
    }

    public close(): void {
        if (!this._card) return;
        this._card = null;
        this._game.hud.custom("sofa", null);
    }
}
