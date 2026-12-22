import { EVENT_ORDER, EVENT_INFOS, type EventId } from "./types";
import type { Clip } from "./replay";
import type { Game } from "./game";

/**
 * The end-of-Games highlight reel. During a Summer Games every broadcast replay of your own
 * attempts is offered here with a score for how replayable the moment was (a win, a record, a
 * spectacular failure); the best one per event is kept. When the last medal is handed out the
 * broadcast cuts the Games together: your five best moments, in running order, in whichever
 * venue they happened.
 */
export class HighlightReel {
    private readonly _clips = new Map<EventId, Clip>();
    /** The reel has the picture. */
    public running = false;

    public get size(): number {
        return this._clips.size;
    }

    /** Is a clip with this score worth keeping for this event? (Checked first: keeping costs memory.) */
    public wants(event: EventId, score: number): boolean {
        const old = this._clips.get(event);
        return !old || old.score < score;
    }

    public add(clip: Clip): void {
        this._dispose(this._clips.get(clip.event));
        this._clips.set(clip.event, clip);
    }

    /** Forgets an event's clip (it was abandoned: nothing in it counted). */
    public drop(event: EventId): void {
        this._dispose(this._clips.get(event));
        this._clips.delete(event);
    }

    public clear(): void {
        for (const c of this._clips.values()) this._dispose(c);
        this._clips.clear();
    }

    private _dispose(c?: Clip): void {
        if (!c) return;
        for (const n of c.clones) n.dispose();
        c.clones.length = 0;
    }

    /** The best moments, one per event, in the order the Games ran them. */
    public pick(n: number): Clip[] {
        const best = Array.from(this._clips.values())
            .sort((a, b) => b.score - a.score)
            .slice(0, n);
        return best.sort((a, b) => EVENT_ORDER.indexOf(a.event) - EVENT_ORDER.indexOf(b.event));
    }

    /**
     * Plays the reel. Resolves when it has run (or been skipped with Esc) and the stadium is
     * handed back for the final table.
     */
    public async run(game: Game, count = 5): Promise<void> {
        const clips = this.pick(count);
        if (!clips.length) return;
        const g = game;
        let skipAll = false;
        const hook = () => {
            if (g.input.pressed("back") || g.input.pressed("pause")) {
                skipAll = true;
                g.replay.endNow();
            }
        };
        g.frameHooks.add(hook);
        this.running = true;
        try {
            // let the caller's own fade-in land first, then take the picture back to black
            await new Promise((r) => setTimeout(r, 60));
            await g.ui.fadeOut();
            g.ui.show(null);
            g.hud.clear();
            g.audio.playBand("highlights");
            g.audio.setCrowd(0.45);
            g.setTimeScale(1);
            for (let i = 0; i < clips.length && !skipAll; i++) {
                const clip = clips[i];
                const venue = EVENT_INFOS[clip.event].venue;
                g.hideAllAthletes();
                g.mood.set(clip.time, 0, clip.rain);
                if (g.venue !== venue || i === 0) await g.setVenue(venue);
                if (venue === "pool") g.pool?.setRopes(clip.event === "swim");
                for (const e of clip.take.athletes) {
                    e.restoreKit();
                    e.athlete.setVisible(true);
                }
                // the vault's clip brings its own bar and pegs
                g.stadium.vault.setVisible(clip.event !== "poleVault");
                g.ui.fadeIn();
                await g.replay.playClip(clip, `Highlights ${i + 1}/${clips.length}`, `${EVENT_INFOS[clip.event].name}. ${clip.req.sub ?? ""}`.trim());
                for (const prop of clip.clones) prop.setEnabled(false);
                if (i < clips.length - 1 && (g.venue !== EVENT_INFOS[clips[i + 1].event].venue || clip.time !== clips[i + 1].time || clip.rain !== clips[i + 1].rain)) await g.ui.fadeOut();
            }
        } finally {
            this.running = false;
            g.frameHooks.delete(hook);
            g.audio.playBand(null);
            g.hideAllAthletes();
            await g.ui.fadeOut();
            g.pool?.setRopes(true);
            g.stadium.vault.reset();
            await g.setVenue("stadium");
            this.clear();
        }
    }
}
