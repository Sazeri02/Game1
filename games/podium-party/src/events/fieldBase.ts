import { Vector3 } from "../engine/babylon";
import type { Competitor } from "../game/types";
import { SportEvent } from "./base";

/**
 * Shared structure for field events (long jump, javelin, hammer): three rounds, the player
 * competes live, one rival per round is shown live too, the rest get simulated marks, and a
 * running leaderboard is kept on screen.
 */
export abstract class FieldEvent extends SportEvent {
    protected readonly marks = new Map<string, number[]>();
    protected rounds = 3;
    protected round = 0;

    /** Simulated mark for an AI competitor (NaN = foul). */
    protected abstract simulate(c: Competitor): number;
    /** Live attempt; resolves with the mark (NaN = foul). */
    protected abstract attempt(c: Competitor, isShowcase: boolean): Promise<number>;
    /** Where idle competitors wait. */
    protected abstract benchPosition(i: number): { pos: Vector3; heading: number };

    protected best(c: Competitor): number {
        const list = this.marks.get(c.id) ?? [];
        const valid = list.filter((v) => isFinite(v));
        return valid.length ? Math.max(...valid) : NaN;
    }

    protected formatMark(v: number): string {
        return isFinite(v) ? v.toFixed(2) : "X";
    }

    protected placeBench(): void {
        this.field.forEach((c, i) => {
            const a = this.ath(c);
            const b = this.benchPosition(i);
            a.setVisible(true);
            a.teleport(b.pos, b.heading);
            a.play(i % 3 === 0 ? "ready" : i % 3 === 1 ? "idle" : "clap", { fade: 0, time: Math.random() * 3 });
            a.setExpression("neutral");
            a.lookAt(null);
        });
    }

    protected returnToBench(c: Competitor): void {
        const i = this.field.indexOf(c);
        const a = this.ath(c);
        const b = this.benchPosition(i);
        a.teleport(b.pos, b.heading);
        a.position.y = 0;
        a.play("idle", { fade: 0.3 });
    }

    protected standings(): Competitor[] {
        return this.field.slice().sort((a, b) => {
            const va = this.best(a);
            const vb = this.best(b);
            if (!isFinite(va) && !isFinite(vb)) return 0;
            if (!isFinite(va)) return 1;
            if (!isFinite(vb)) return -1;
            return vb - va;
        });
    }

    protected showBoard(): void {
        this.game.hud.leaderboard(
            `ROUND ${this.round} / ${this.rounds}`,
            this.standings().map((c) => ({ flag: this.flag(c), name: this.short(c), value: (this.marks.get(c.id) ?? []).length ? this.formatMark(this.best(c)) : "—", me: c.isPlayer }))
        );
    }

    protected addMark(c: Competitor, v: number): void {
        const list = this.marks.get(c.id) ?? [];
        list.push(v);
        this.marks.set(c.id, list);
    }

    /** Runs all rounds. */
    protected async runRounds(): Promise<void> {
        const humans = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        for (this.round = 1; this.round <= this.rounds; this.round++) {
            const ai = this.field.filter((c) => !c.isPlayer);
            // pick a rival to show live: the current AI leader (or strongest) - rotates per round
            const sorted = ai.slice().sort((a, b) => (this.best(b) || b.skill * 10) - (this.best(a) || a.skill * 10));
            const showcase = sorted[(this.round - 1) % Math.max(1, Math.min(3, sorted.length))];
            for (const c of ai) {
                if (c === showcase) continue;
                this.addMark(c, this.simulate(c));
            }
            this.showBoard();
            this.game.hud.banner(`Round ${this.round}`, { small: true, ms: 1400 });
            if (this.round > 1) {
                const top = this.standings()[0];
                const cm = this.game.commentary;
                if (top && isFinite(this.best(top))) cm.say(top.isPlayer ? `${cm.name(top)} leads with ${this.formatMark(this.best(top))}.` : `${cm.call(top)} leads with ${this.formatMark(this.best(top))}.`, 1, 2.4);
            }
            await this.wait(1.2);
            if (showcase) {
                const v = await this.attempt(showcase, true);
                this._callMark(showcase, v);
                this.addMark(showcase, v);
                this.showBoard();
                this.returnToBench(showcase);
            }
            for (const me of humans) {
                if (this.game.party) this.game.hud.banner(`Player ${me.playerIndex}`, { small: true, ms: 1100 });
                const v = await this.attempt(me, false);
                this._callMark(me, v);
                this.addMark(me, v);
                this.showBoard();
                this.returnToBench(me);
            }
        }
    }

    /** The commentator's call on a live attempt (before it is added to the board). */
    private _callMark(c: Competitor, v: number): void {
        const cm = this.game.commentary;
        if (!isFinite(v)) {
            cm.say(cm.pick([`No mark for ${cm.name(c)}.`, `A foul from ${cm.name(c)}. That'll hurt.`, `Red flag. ${cm.name(c)} has fouled.`]), 3);
            return;
        }
        const lead = Math.max(-Infinity, ...this.field.filter((o) => o !== c).map((o) => this.best(o)).filter((x) => isFinite(x)));
        const mine = this.best(c);
        const m = this.formatMark(v);
        if (!isFinite(lead) || v > lead) cm.say(cm.pick([`${cm.call(c)} goes top with ${m}!`, `${m}! That's the best of the day from ${cm.name(c)}.`]), 3);
        else if (isFinite(mine) && v > mine) cm.say(`${m}, an improvement from ${cm.name(c)}.`, 2);
        else cm.say(cm.pick([`${m} for ${cm.name(c)}.`, `${cm.name(c)} with ${m}.`]), 1);
    }

    protected finishField(): void {
        this.finish(
            this.field.map((c) => {
                const list = this.marks.get(c.id) ?? [];
                return { competitor: c, value: this.best(c), note: list.map((v) => this.formatMark(v)).join("  ") };
            })
        );
    }
}
