import type { Game } from "./game";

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
 * In the Summer Games hype carries over between events (momentum), halved each time, so a stripe
 * banked and never spent is half lost.
 */
export class Hype {
    public static readonly MAX = 5;
    /** Seconds a SHOWTIME lasts. */
    public static readonly LENGTH = 8;
    /** The SHOWTIME ceiling. */
    public static readonly SPEED = 1.03;
    public static readonly DD = 0.25;
    /** How much wider the archery inner ten is during SHOWTIME. */
    public static readonly INNER_TEN = 1.8;
    /** Bands a Director's Retake costs. */
    public static readonly RETAKE = 2;
    public value = 0;
    /** Highest hype reached in the current event. */
    public peak = 0;
    /** Seconds of SHOWTIME left. */
    public showtime = 0;
    /** Times SHOWTIME was called in the current event. */
    public showtimes = 0;
    private _flash = 0;
    private _chant = 0;
    private _readyHinted = false;

    constructor(private readonly _game: Game) {}

    /** Timing windows scale (1 normally, wider during SHOWTIME). */
    public get window(): number {
        return this.showtime > 0 ? 1.4 : 1;
    }

    /** Running and swimming speed scale for the humans (the SHOWTIME ceiling). */
    public get speed(): number {
        return this.showtime > 0 ? Hype.SPEED : 1;
    }

    public get active(): boolean {
        return this.showtime > 0;
    }

    /** A full stripe, banked and waiting to be called. */
    public get ready(): boolean {
        return this.showtime <= 0 && this.value >= Hype.MAX - 1e-6;
    }

    /** Adds (or removes, if negative) hype. */
    public add(amount: number): void {
        if (this.showtime > 0 && amount > 0) return; // burning: the stripe only goes down
        const before = this.value;
        this.value = Math.max(0, Math.min(Hype.MAX, this.value + amount));
        this.peak = Math.max(this.peak, this.value);
        if (Math.floor(this.value) > Math.floor(before)) this._flash = 0.5;
        const save = this._game.save;
        if (amount > 0 && !save.data.hints.includes("crowd")) {
            save.data.hints.push("crowd");
            save.write();
            this._game.ui.toast("The crowd liked that. Fill all five bands, then call SHOWTIME (Shift)", 3800);
        }
        if (this.ready && before < Hype.MAX) this._bank();
        this._render();
    }

    /** Spends bands (the Director's Retake). */
    public spend(bands: number): boolean {
        if (this.showtime > 0 || this.value < bands) return false;
        this.value -= bands;
        this._render();
        return true;
    }

    /** The stripe is full: the crowd starts the chant and waits for the call. */
    private _bank(): void {
        const g = this._game;
        g.hud.popup("SHOWTIME READY", 50, 30, "var(--butter)");
        g.audio.cheer(0.7, 1.5);
        g.stadium.crowd.cheer(0.9, 0.3);
        this._chant = 0;
        if (!this._readyHinted) {
            this._readyHinted = true;
            g.commentary.say(g.commentary.pick(["The crowd is ready to go. Are you?", "Listen to that chant. They want a show!", "Five bands lit. Say the word."]), 2);
        }
    }

    /** The call: SHOWTIME now, if the stripe is full. */
    public trigger(): boolean {
        if (!this.ready) return false;
        const g = this._game;
        this.showtime = Hype.LENGTH;
        this.showtimes++;
        g.hud.banner("SHOWTIME", { sub: "The crowd is carrying you", ms: 1600 });
        g.impact("heavy", { flash: true, stop: false });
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

    /** New event: keep half the momentum in a Games, start cold otherwise. */
    public beginEvent(carry: boolean): void {
        this.value = carry ? this.value * 0.5 : 0;
        this.peak = this.value;
        this.showtime = 0;
        this.showtimes = 0;
        this._readyHinted = false;
        this._render();
    }

    public reset(): void {
        this.value = 0;
        this.peak = 0;
        this.showtime = 0;
        this.showtimes = 0;
    }

    public update(dt: number): void {
        const g = this._game;
        if (this.showtime > 0) {
            this.showtime -= dt;
            // SHOWTIME burns the stripe as it goes
            this.value = Math.max(0, (Hype.MAX * this.showtime) / Hype.LENGTH);
            if (this.showtime <= 0) {
                this.showtime = 0;
                this.value = 0;
                g.stadium.crowd.waving = false;
            }
            this._render();
        } else if (this.ready) {
            // the chant: a clap on every other beat while the stripe waits to be called
            this._chant -= dt;
            if (this._chant <= 0) {
                this._chant = 0.9;
                g.audio.applause(0.25, 0.6);
            }
            const ctl = g.input;
            if (ctl.pressed("showtime") || (ctl.bot && !BOT_HOLD)) this.trigger();
        }
        if (this._flash > 0) {
            this._flash -= dt;
            if (this._flash <= 0) this._render();
        }
    }

    private _render(): void {
        this._game.hud.hype(this.value / Hype.MAX, this.showtime > 0, this._flash > 0, this.ready, () => this.trigger());
    }
}

/** Test harness: `?showtime=hold` keeps a full stripe banked (so a retake can be bought with it). */
const BOT_HOLD = new URLSearchParams(location.search).get("showtime") === "hold";
