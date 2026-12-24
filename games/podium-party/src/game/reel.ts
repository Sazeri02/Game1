import { stageInfo, type StageId } from "./types";
import type { Clip } from "./replay";
import type { Game } from "./game";
import { shown, t } from "../text/t";

/**
 * The end-of-Games highlight reel. Every broadcast replay of your own attempts is offered here with a score for how replayable the moment was (a win, a record, a
 * spectacular failure); the best one per event is kept, and can be kept for good as a film. When the last medal is handed out the
 * broadcast cuts the Games together: your five best moments, in running order, in whichever
 * venue they happened.
 */
export class HighlightReel {
    private readonly _clips = new Map<StageId, Clip>();
    /** The reel has the picture. */
    public running = false;

    public get size(): number {
        return this._clips.size;
    }

    /** The clip kept from an event. */
    public of(event: StageId): Clip | undefined {
        return this._clips.get(event);
    }

    /** Is a clip with this score worth keeping for this event? A later one is, if it is as good. (Checked first: keeping costs memory.) */
    public wants(event: StageId, score: number): boolean {
        const old = this._clips.get(event);
        return !old || old.score <= score;
    }

    public add(clip: Clip): void {
        this._dispose(this._clips.get(clip.event));
        this._clips.set(clip.event, clip);
    }

    /** Forgets an event's clip (it was abandoned: nothing in it counted). */
    public drop(event: StageId): void {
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
        const ran = Array.from(this._clips.keys());
        const best = Array.from(this._clips.values())
            .sort((a, b) => b.score - a.score)
            .slice(0, n);
        return best.sort((a, b) => ran.indexOf(a.event) - ran.indexOf(b.event));
    }

    /**
     * Plays the reel. Resolves when it has run (or been skipped with Esc) and the stadium is
     * handed back for the final table. The clips stay for as long as that table is up.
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
                const { venue, name } = stageInfo(clip.event);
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
                g.stadium.high.setVisible(clip.event !== "highJump");
                g.ui.fadeIn();
                await g.replay.playClip(clip, t("Highlights {i}/{n}", { i: i + 1, n: clips.length }), `${shown(name)}. ${shown(clip.req.sub ?? "")}`.trim());
                for (const prop of clip.clones) prop.setEnabled(false);
                if (i < clips.length - 1 && (g.venue !== stageInfo(clips[i + 1].event).venue || clip.time !== clips[i + 1].time || clip.rain !== clips[i + 1].rain)) await g.ui.fadeOut();
            }
        } finally {
            this.running = false;
            g.frameHooks.delete(hook);
            g.audio.playBand(null);
            g.hideAllAthletes();
            await g.ui.fadeOut();
            g.pool?.setRopes(true);
            g.stadium.vault.reset();
            g.stadium.high.reset();
            await g.setVenue("stadium");
        }
    }
}
