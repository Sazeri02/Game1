import type { Game } from "./game";

/**
 * Crowd hype: the crowd's mood, shown as the five-band stripe under the scorebug lighting up band
 * by band. Perfect moments, showboating and wins raise it; fouls and crashes cool it down. When
 * all five bands are lit it's SHOWTIME: the crowd roars and for a few seconds every timing window
 * is more forgiving - the stadium carries you.
 *
 * In the Summer Games hype carries over between events (momentum), halved each time.
 */
export class Hype {
    public static readonly MAX = 5;
    public value = 0;
    /** Highest hype reached in the current event. */
    public peak = 0;
    /** Seconds of SHOWTIME left. */
    public showtime = 0;
    /** Times SHOWTIME was reached in the current event. */
    public showtimes = 0;
    private _flash = 0;

    constructor(private readonly _game: Game) {}

    /** Timing windows scale (1 normally, wider during SHOWTIME). */
    public get window(): number {
        return this.showtime > 0 ? 1.4 : 1;
    }

    public get active(): boolean {
        return this.showtime > 0;
    }

    /** Adds (or removes, if negative) hype. */
    public add(amount: number): void {
        if (this.showtime > 0 && amount > 0) return; // already at the top
        const before = this.value;
        this.value = Math.max(0, Math.min(Hype.MAX, this.value + amount));
        this.peak = Math.max(this.peak, this.value);
        if (Math.floor(this.value) > Math.floor(before)) this._flash = 0.5;
        const save = this._game.save;
        if (amount > 0 && !save.data.hints.includes("crowd")) {
            save.data.hints.push("crowd");
            save.write();
            this._game.ui.toast("The crowd liked that. Light all five bands for SHOWTIME", 3600);
        }
        if (this.value >= Hype.MAX && before < Hype.MAX) this._startShowtime();
        this._render();
    }

    private _startShowtime(): void {
        const g = this._game;
        this.showtime = 8;
        this.showtimes++;
        g.hud.banner("SHOWTIME", { sub: "The crowd is carrying you", ms: 1600 });
        g.impact("heavy", { flash: true, stop: false });
        g.commentary.say(g.commentary.pick(["Listen to this crowd!", "The whole stadium is on its feet!", "They're loving this!"]), 3);
        g.audio.cheer(1.3, 4);
        g.audio.fanfare("short");
        g.audio.bandHit();
        g.stadium.crowd.cheer(1.4, 0.6);
        g.stadium.crowd.waving = true;
        g.stadium.crowd.cardStunt({ kind: "showtime" }, 7.5);
        g.cameraFlashes(70, 2);
    }

    /** New event: keep half the momentum in a Games, start cold otherwise. */
    public beginEvent(carry: boolean): void {
        this.value = carry ? this.value * 0.5 : 0;
        this.peak = this.value;
        this.showtime = 0;
        this.showtimes = 0;
        this._render();
    }

    public reset(): void {
        this.value = 0;
        this.peak = 0;
        this.showtime = 0;
        this.showtimes = 0;
    }

    public update(dt: number): void {
        if (this.showtime > 0) {
            this.showtime -= dt;
            if (this.showtime <= 0) {
                this.showtime = 0;
                this.value = 2.5;
                this._game.stadium.crowd.waving = false;
            }
            this._render();
        }
        if (this._flash > 0) {
            this._flash -= dt;
            if (this._flash <= 0) this._render();
        }
    }

    private _render(): void {
        this._game.hud.hype(this.value / Hype.MAX, this.showtime > 0, this._flash > 0);
    }
}
