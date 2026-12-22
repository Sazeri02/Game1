import { query } from "../debug";
import { TIMING } from "./save";
import { worded } from "../ui/glyphs";
import { seatAction, type Seat as InputSeat } from "../core/input";
import type { Game } from "./game";
import type { Competitor } from "./types";

/**
 * Crowd hype: the crowd's mood, shown as the five-band stripe under the scorebug lighting up band
 * by band. Perfect moments, showboating and wins raise it; fouls and crashes cool it down.
 *
 * Five bands is SHOWTIME, and it is yours to call: a full stripe is banked (the crowd chants, the
 * stripe flashes "READY") until you trigger it (Shift, the pad's Select or a stick click, or a tap on
 * the stripe). For eight seconds every timing window is wider, you run and swim 3 % faster, a dive
 * carries +0.25 DD, the archery inner ten opens up, and the band plays a fanfare. It burns the whole
 * stripe as it goes, so it competes with the Director's Retake, which costs two bands: the crowd's
 * goodwill buys one or the other, rarely both.
 *
 * In a party game each player has a stripe of their own (a *seat*): what player 1 earns, player 1
 * spends, on a retake or on a SHOWTIME called with their own key (left Shift / pad 1 Select for
 * player 1, right Shift / pad 2 Select for player 2). Turn-based events point the stripe at whoever
 * is up (`use`); races credit each runner by name (`add(amount, c)`).
 *
 * In the Summer Games hype carries over between events (momentum), halved each time, so a stripe
 * banked and never spent is half lost.
 */
interface Seat {
    value: number;
    /** Highest hype reached in the current event. */
    peak: number;
    /** Seconds of SHOWTIME left. */
    showtime: number;
    /** Times SHOWTIME was called in the current event. */
    showtimes: number;
    flash: number;
    chant: number;
    readyHinted: boolean;
}

const newSeat = (): Seat => ({ value: 0, peak: 0, showtime: 0, showtimes: 0, flash: 0, chant: 0, readyHinted: false });

export class Hype {
    public static readonly MAX = 5;
    /** Seconds a SHOWTIME lasts. */
    public static readonly LENGTH = 8;
    /** The SHOWTIME ceiling. */
    public static readonly SPEED = 1.03;
    public static readonly DD = 0.25;
    /** How much wider the archery inner ten is during SHOWTIME. */
    public static readonly INNER_TEN = 1.8;
    /** Rain: every timing window is a little tighter, and a crowd that sat through it pays more. */
    public static readonly SLICK = 0.88;
    public static readonly DOWNPOUR = 1.35;
    /** Bands a Director's Retake costs. */
    public static readonly RETAKE = 2;
    /** Seat 0 is solo play; seats 1 and 2 are the party players. */
    private readonly _seats: Seat[] = [newSeat(), newSeat(), newSeat()];
    /** The seat untargeted calls read and write (the player who is up, in a party). */
    private _seat = 0;
    /** Party, turn-based: only the player who is up may call their SHOWTIME. 0 = both (races). */
    private _turn = 0;
    private _settling = false;

    constructor(private readonly _game: Game) {}

    private get _party(): boolean {
        return this._game.party;
    }

    /** The seat a competitor's hype lives in (-1: a rival, who has none). */
    public seatOf(c: Competitor | null | undefined): number {
        if (!c) return this._seat;
        if (!c.isPlayer) return -1;
        return this._party ? (c.playerIndex ?? 1) : 0;
    }

    private _s(c?: Competitor | null): Seat | null {
        const i = this.seatOf(c);
        return i < 0 ? null : this._seats[i];
    }

    /**
     * Party, turn-based events: point the stripe at the player who is up (their own bands are the
     * ones won, spent and burnt). `null` hands it back to both (races, and between turns).
     */
    public use(c: Competitor | null): void {
        const i = c ? this.seatOf(c) : this._party ? 1 : 0;
        this._seat = Math.max(0, i);
        this._turn = c && this._party && i > 0 ? i : 0;
        this._render();
    }

    public get value(): number {
        return this._seats[this._seat].value;
    }

    public get peak(): number {
        return this._seats[this._seat].peak;
    }

    public get showtimes(): number {
        return this._seats[this._seat].showtimes;
    }

    /** A player's highest hype this event, and their SHOWTIMEs (player 1's go to the coach's notes). */
    public peakFor(c: Competitor | null): number {
        return this._s(c)?.peak ?? 0;
    }

    public showtimesFor(c: Competitor | null): number {
        return this._s(c)?.showtimes ?? 0;
    }

    /** Bands in a competitor's stripe (0 for rivals). */
    public valueFor(c: Competitor): number {
        return this._s(c)?.value ?? 0;
    }

    /** The band's level: the loudest stripe in the house. */
    public get level(): number {
        return this._party ? Math.max(this._seats[1].value, this._seats[2].value) : this._seats[0].value;
    }

    /** Any SHOWTIME burning (the band plays the fanfare level). */
    public get anyActive(): boolean {
        return this._seats.some((s) => s.showtime > 0);
    }

    /** Timing windows scale (1 normally, wider during SHOWTIME). */
    public get window(): number {
        return this.windowFor(null);
    }

    public windowFor(c: Competitor | null): number {
        const s = this._s(c);
        if (!s) return this._game.wet ? Hype.SLICK : 1;
        const own = TIMING[this._game.save.data.settings.timing];
        return Math.min(2.5, (s.showtime > 0 ? 1.4 : 1) * own) * (this._game.wet ? Hype.SLICK : 1);
    }

    /** Running and swimming speed scale for the humans (the SHOWTIME ceiling). */
    public get speed(): number {
        return this.speedFor(null);
    }

    public speedFor(c: Competitor | null): number {
        return (this._s(c)?.showtime ?? 0) > 0 ? Hype.SPEED : 1;
    }

    public get active(): boolean {
        return this.activeFor(null);
    }

    public activeFor(c: Competitor | null): boolean {
        return (this._s(c)?.showtime ?? 0) > 0;
    }

    /** A full stripe, banked and waiting to be called. */
    public get ready(): boolean {
        return this._ready(this._seats[this._seat]);
    }

    private _ready(s: Seat): boolean {
        return s.showtime <= 0 && s.value >= Hype.MAX - 1e-6;
    }

    /** Adds (or removes, if negative) hype: to `c`'s stripe, or the stripe of whoever is up. */
    public add(amount: number, c?: Competitor | null): void {
        const i = c ? this.seatOf(c) : this._seat;
        if (i < 0) return;
        const s = this._seats[i];
        if (s.showtime > 0 && amount > 0) return; // burning: the stripe only goes down
        const before = s.value;
        if (amount > 0 && this._game.wet && !this._settling) amount *= Hype.DOWNPOUR;
        s.value = Math.max(0, Math.min(Hype.MAX, s.value + amount));
        s.peak = Math.max(s.peak, s.value);
        if (Math.floor(s.value) > Math.floor(before)) s.flash = 0.5;
        const save = this._game.save;
        if (amount > 0 && !save.data.hints.includes("crowd")) {
            save.data.hints.push("crowd");
            save.write();
            // after the call that earned it (a stamp in the same lane) has cleared
            const event = this._game.eventId;
            this._game.fx.later(1.7, () => event === this._game.eventId && this._game.ui.toast(worded({ keyboard: "The crowd liked that. Fill all five bands, then press {showtime} for SHOWTIME", gamepad: "The crowd liked that. Fill all five bands, then press {showtime} for SHOWTIME", touch: "The crowd liked that. Fill all five bands, then tap the stripe for SHOWTIME" }), 5200));
        }
        if (this._ready(s) && before < Hype.MAX) this._bank(i);
        this._render();
    }

    /** Puts a stripe at exactly `bands` (practice reps hand back what they stirred up). */
    public settle(bands: number, c: Competitor): void {
        this._settling = true;
        this.add(bands - this.valueFor(c), c);
        this._settling = false;
    }

    /** Spends bands (the Director's Retake) from `c`'s stripe, or the stripe of whoever is up. */
    public spend(bands: number, c?: Competitor | null): boolean {
        const s = c ? this._s(c) : this._seats[this._seat];
        if (!s || s.showtime > 0 || s.value < bands) return false;
        s.value -= bands;
        this._render();
        return true;
    }

    /** The stripe is full: the crowd starts the chant and waits for the call. */
    private _bank(i: number): void {
        const g = this._game;
        const s = this._seats[i];
        g.hud.popup(i > 0 ? `P${i} SHOWTIME READY` : "SHOWTIME READY", i === 2 ? 70 : i === 1 ? 30 : 50, 30, "var(--butter)");
        g.audio.cheer(0.7, 1.5);
        g.stadium.crowd.cheer(0.9, 0.3);
        s.chant = 0;
        g.audio.onCue?.("chant");
        if (!s.readyHinted) {
            s.readyHinted = true;
            const who = i > 0 ? `Player ${i}` : "";
            g.commentary.say(g.commentary.pick(i > 0 ? [`Five bands for ${who}. The crowd is waiting on the call.`, `Listen to that chant. ${who} has a show in the bank!`] : ["The crowd is ready to go. Are you?", "Listen to that chant. They want a show!", "Five bands lit. Say the word."]), 2);
        }
    }

    /** The call: SHOWTIME now, if the stripe is full (a party player calls their own). */
    public trigger(seat = this._seat): boolean {
        const s = this._seats[seat];
        if (!this._ready(s)) return false;
        // party, turn-based: a SHOWTIME on the other player's attempt would only burn your bands
        if (this._turn && seat !== this._turn) return false;
        const g = this._game;
        s.showtime = Hype.LENGTH;
        s.showtimes++;
        g.hud.banner("SHOWTIME", { sub: seat > 0 ? `The crowd is carrying Player ${seat}` : "The crowd is carrying you", ms: 1600 });
        g.impact("heavy", { flash: true, stop: false });
        g.rumble.play("showtime", seat as 0 | 1 | 2);
        g.commentary.say(g.commentary.pick(["Listen to this crowd!", "The whole stadium is on its feet!", "They're loving this!"]), 3);
        g.audio.cheer(1.3, 4);
        g.audio.fanfare("gold");
        g.audio.bandHit();
        g.stadium.crowd.cheer(1.4, 0.6);
        g.stadium.crowd.waving = true;
        g.stadium.crowd.cardStunt({ kind: "showtime" }, Hype.LENGTH - 0.5);
        g.cameraFlashes(70, 2);
        this._render();
        return true;
    }

    /** Bands in each stripe (solo, P1, P2), for a Games checkpoint. */
    public snapshot(): number[] {
        return this._seats.map((s) => s.value);
    }

    /** Puts a checkpoint's stripes back (a resumed Games keeps its momentum). */
    public restore(values: number[]): void {
        this._seats.forEach((s, i) => (s.value = Math.max(0, Math.min(Hype.MAX, values[i] ?? 0))));
        this._render();
    }

    /** New event: keep half the momentum in a Games, start cold otherwise. */
    public beginEvent(carry: boolean): void {
        for (const s of this._seats) {
            s.value = carry ? s.value * 0.5 : 0;
            s.peak = s.value;
            s.showtime = 0;
            s.showtimes = 0;
            s.flash = 0;
            s.readyHinted = false;
        }
        this._seat = this._party ? 1 : 0;
        this._turn = 0;
        this._render();
    }

    public reset(): void {
        for (const s of this._seats) Object.assign(s, newSeat());
        this._seat = 0;
        this._turn = 0;
    }

    public update(dt: number): void {
        const g = this._game;
        const seats = this._party ? [1, 2] : [0];
        let dirty = false;
        for (const i of seats) {
            const s = this._seats[i];
            if (s.showtime > 0) {
                s.showtime -= dt;
                // SHOWTIME burns the stripe as it goes
                s.value = Math.max(0, (Hype.MAX * s.showtime) / Hype.LENGTH);
                if (s.showtime <= 0) {
                    s.showtime = 0;
                    s.value = 0;
                    if (!this.anyActive) g.stadium.crowd.waving = false;
                }
                dirty = true;
            } else if (this._ready(s)) {
                // the chant: a clap on every other beat while the stripe waits to be called
                s.chant -= dt;
                if (s.chant <= 0) {
                    s.chant = 0.9;
                    g.audio.applause(0.25, 0.6);
                }
                const ctl = g.input;
                if (ctl.pressed(i === 0 ? "showtime" : seatAction(i as InputSeat, "showtime")) || (ctl.bot && i <= 1 && !BOT_HOLD)) this.trigger(i);
            }
            if (s.flash > 0) {
                s.flash -= dt;
                if (s.flash <= 0) dirty = true;
            }
        }
        if (dirty) this._render();
    }

    private _render(): void {
        const hud = this._game.hud;
        if (this._party) {
            for (const i of [1, 2] as const) {
                const s = this._seats[i];
                const off = this._turn > 0 && this._turn !== i;
                hud.hype(s.value / Hype.MAX, s.showtime > 0, s.flash > 0, this._ready(s) && !off, () => this.trigger(i), i, off);
            }
        } else {
            const s = this._seats[0];
            hud.hype(s.value / Hype.MAX, s.showtime > 0, s.flash > 0, this._ready(s), () => this.trigger(0));
        }
        hud.showtimeLines(this.anyActive);
    }
}

/** Test harness: `?showtime=hold` keeps a full stripe banked (so a retake can be bought with it). */
const BOT_HOLD = __PP_DEBUG__ && query("showtime") === "hold";
