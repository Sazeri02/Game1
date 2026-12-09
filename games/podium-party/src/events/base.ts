import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import type { Game } from "../game/game";
import { flagDataUrl, shortName } from "../game/nations";
import { NOTES } from "../game/notes";
import { Drill, DRILLS } from "../game/warmup";
import { TONE } from "../ui/tone";
import { formatValue, isBetter, type Competitor, type EventInfo, type EventOutcome, type ResultRow } from "../game/types";

export class EventAborted extends Error {}

interface Waiter {
    remaining: number;
    cond?: () => boolean;
    resolve: () => void;
    reject: (e: Error) => void;
    real: boolean;
}

/**
 * Base for every sport. Events are written as async "scripts" (intro -> competition ->
 * finish) using `await this.wait(seconds)` / `await this.until(cond)`, which advance with
 * game time (so pausing or slow motion just work), plus a per-frame `tick` for gameplay.
 */
export abstract class SportEvent {
    protected time = 0;
    /** Player-1 stats collected during the event (read by the coach's notes). */
    public readonly stats: Record<string, number> = {};
    private readonly _waiters: Waiter[] = [];
    private _aborted = false;
    private _resolve!: (o: EventOutcome) => void;
    private _reject!: (e: Error) => void;
    public readonly done: Promise<EventOutcome>;

    constructor(
        protected readonly game: Game,
        public readonly info: EventInfo,
        public readonly field: Competitor[]
    ) {
        this.done = new Promise((res, rej) => {
            this._resolve = res;
            this._reject = rej;
        });
    }

    public get player(): Competitor | undefined {
        return this.field.find((c) => c.isPlayer);
    }

    protected ath(c: Competitor): Athlete {
        return this.game.athleteFor(c);
    }

    protected flag(c: Competitor): string {
        return flagDataUrl(c.nation, 48, 32);
    }

    protected short(c: Competitor): string {
        return shortName(c.name);
    }

    /** Counts a player-1 stat. */
    protected bump(key: string, n = 1): void {
        this.stats[key] = (this.stats[key] ?? 0) + n;
    }

    /** Is this competitor player 1 (whose stats and notes count)? */
    protected isP1(c: Competitor): boolean {
        return c.isPlayer && (c.playerIndex ?? 1) === 1;
    }

    /** Lower-third note for a field-event attempt: a rival's persona on their first, then the count. */
    protected attemptNote(c: Competitor, round: number): string {
        if (c.rival && round === 1) return this.introNote(c);
        const you = c.isPlayer ? (this.game.party ? ` (player ${c.playerIndex})` : " (you)") : "";
        return `${c.nation.name}, attempt ${round}${you}`;
    }

    /** Lower-third note for a competitor: rivals get their persona, players their tag. */
    protected introNote(c: Competitor, extra = ""): string {
        const you = c.isPlayer ? (this.game.party ? ` (player ${c.playerIndex})` : " (you)") : "";
        if (c.rival) return `${c.rival.nickname}. ${c.rival.persona}`;
        return `${c.nation.name}${extra ? `, ${extra}` : ""}${you}`;
    }

    /** Called by the game: set up and run the script. */
    public start(): void {
        this.setup();
        this.script()
            .then(() => undefined)
            .catch((e) => {
                if (!(e instanceof EventAborted)) {
                    console.error(e);
                    this._reject(e);
                }
            });
    }

    /** Build props, place athletes. */
    protected abstract setup(): void;
    /** The event flow. Must end by calling `this.finish(...)`. */
    protected abstract script(): Promise<void>;
    /** Per-frame gameplay update (game time). */
    protected abstract tick(dt: number): void;
    /** Remove props etc. */
    public abstract dispose(): void;

    public update(dt: number, realDt: number): void {
        if (this._aborted) return;
        this.time += dt;
        this.tick(dt);
        for (let i = this._waiters.length - 1; i >= 0; i--) {
            const w = this._waiters[i];
            w.remaining -= w.real ? realDt : dt;
            if ((w.cond && w.cond()) || (!w.cond && w.remaining <= 0)) {
                this._waiters.splice(i, 1);
                w.resolve();
            }
        }
    }

    protected wait(seconds: number, real = false): Promise<void> {
        if (this._aborted) return Promise.reject(new EventAborted());
        return new Promise((resolve, reject) => this._waiters.push({ remaining: seconds, resolve, reject, real }));
    }

    protected until(cond: () => boolean): Promise<void> {
        if (this._aborted) return Promise.reject(new EventAborted());
        return new Promise((resolve, reject) => this._waiters.push({ remaining: Infinity, cond, resolve, reject, real: false }));
    }

    /** Waits for the player to press action/confirm (or the timeout). */
    protected async waitPress(timeout = Infinity): Promise<void> {
        let t = 0;
        await this.until(() => {
            t += this.game.realDt;
            return this.game.input.pressed("action") || this.game.input.pressed("confirm") || t > timeout;
        });
    }

    public abort(): void {
        this._aborted = true;
        for (const w of this._waiters) w.reject(new EventAborted());
        this._waiters.length = 0;
    }

    /** Shows the intro card and resolves when the player is ready. */
    protected async showIntro(): Promise<void> {
        const rec = this.game.save.record(this.info.id);
        const pb = this.game.save.data.personalBests[this.info.id];
        let go = false;
        let warm = false;
        // warm-ups are a solo thing: in party mode two people share one keyboard
        const warmable = !this.game.party;
        const queryWarm = new URLSearchParams(location.search).get("warmup");
        const holder = rec.name && rec.name !== "World Record" ? ` (${shortName(rec.name)})` : "";
        const notes = NOTES[this.info.id].map((n) => ({ text: n.text, done: this.game.save.hasNote(this.info.id, n.id) }));
        this.game.ui.hud.intro(this.info, `${formatValue(this.info, rec.value)}${holder}`, pb !== undefined ? formatValue(this.info, pb) : "", () => (go = true), notes, warmable ? () => (warm = true) : undefined);
        await this.wait(0.3, true);
        if (warmable && queryWarm) warm = true;
        await this.until(() => go || warm || this.game.input.pressed("action") || this.game.input.pressed("confirm") || (warmable && this.game.input.pressed("up")));
        if (warmable && !warm && !go && this.game.input.pressed("up")) warm = true;
        this.game.audio.select();
        this.game.ui.hud.hideIntro();
        if (warm) await this.warmUp(queryWarm === "bot" ? 0.6 : 0);
        this.game.commentary.banter(this.info.id);
    }

    /**
     * The optional warm-up: one short rehearsal of this event's verb with the athlete in a close
     * shot. A miss costs nothing; every clean rep banks a little crowd for the real thing.
     */
    protected async warmUp(botSkill = 0): Promise<void> {
        const g = this.game;
        const spec = DRILLS[this.info.id];
        const p = this.player;
        const a = p ? this.ath(p) : null;
        const cam = g.cam.save();
        // clear the line-up: it's just you and the coach for a minute
        const hidden: Athlete[] = [];
        const playerWasVisible = !!a?.visible;
        for (const c of this.field) {
            const o = this.ath(c);
            if (o !== a && o.visible) {
                o.setVisible(false);
                hidden.push(o);
            }
        }
        if (a) {
            a.setVisible(true);
            a.play("ready", { fade: 0.2 });
            const pos = a.position;
            const fx = Math.sin(a.heading);
            const fz = Math.cos(a.heading);
            // the pool deck is cramped: come in from the other side, a little closer
            const side = this.info.venue === "pool" ? -1 : 1;
            const d = this.info.venue === "pool" ? 3.8 : 4.6;
            g.cam.shot({ position: new Vector3(pos.x + fx * d + fz * 1.9 * side, pos.y + 1.15, pos.z + fz * d - fx * 1.9 * side), target: new Vector3(pos.x - fz * 0.5 * side, pos.y + 0.85, pos.z + fx * 0.5 * side), fov: 0.7 }, true);
        }
        g.hud.warmup(spec.title);
        g.commentary.say(spec.coach, 3, 3.2, "babs");
        g.hud.prompt(spec.keys, spec.prompt);
        let skipped = false;
        await this.wait(spec.mode === "hold" ? 1.3 : 1.6, true);
        const drill = new Drill(g, spec, botSkill);
        drill.onJudge = (ok) => {
            if (!a) return;
            a.squash(ok ? 0.14 : -0.1);
            a.setExpression(ok ? "determined" : "wince", 0.6, "neutral");
        };
        await this.until(() => {
            if (g.input.pressed("confirm")) {
                skipped = true;
                return true;
            }
            drill.update(g.realDt);
            const inWin = drill.dot >= drill.winStart && drill.dot <= drill.winEnd;
            g.hud.ring(drill.dot, drill.winStart, drill.winEnd, drill.label, inWin, "", 76);
            return drill.done;
        });
        g.hud.hideRing();
        g.hud.hidePrompt();
        g.hud.warmup(null);
        if (!skipped) {
            const [word, line] = spec.verdict[drill.result];
            const bank = (drill.hits / spec.reps) * 1.6;
            if (bank > 0.2) g.hype.add(bank);
            g.hud.stamp(word, { sub: line, tone: drill.result === "cold" ? TONE.bad : TONE.great, ms: 2200 });
            if (drill.result !== "cold") g.audio.perfect();
            this.stats.warm = drill.result === "tight" ? 2 : drill.result === "ok" ? 1 : 0;
            await this.wait(1.9, true);
        }
        for (const o of hidden) o.setVisible(true);
        if (a && !playerWasVisible) a.setVisible(false);
        g.cam.restore(cam);
    }

    /** Ranks the rows, checks records/PBs and completes the event. */
    protected finish(rows: { competitor: Competitor; value: number; note?: string }[]): void {
        const info = this.info;
        const sorted = rows.slice().sort((a, b) => {
            if (!isFinite(a.value) && !isFinite(b.value)) return 0;
            if (!isFinite(a.value)) return 1;
            if (!isFinite(b.value)) return -1;
            return info.better === "low" ? a.value - b.value : b.value - a.value;
        });
        const out: ResultRow[] = sorted.map((r, i) => ({ competitor: r.competitor, value: r.value, display: formatValue(info, r.value), note: r.note, rank: i + 1 }));
        // shared ranks for ties
        for (let i = 1; i < out.length; i++) if (out[i].value === out[i - 1].value && isFinite(out[i].value)) out[i].rank = out[i - 1].rank;
        // records/PBs belong to player 1's profile
        const playerRow = out.find((r) => r.competitor.isPlayer && (r.competitor.playerIndex ?? 1) === 1);
        let newRecord = false;
        let personalBest = false;
        const best = out[0];
        if (best && isFinite(best.value) && isBetter(info, best.value, this.game.save.record(info.id).value)) {
            newRecord = this.game.save.submitRecord(info.id, best.value, best.competitor.name, best.competitor.nation.code);
            if (newRecord) {
                best.note = best.note ? `${best.note}, WR` : "WR";
                if (this.game.venue === "stadium") this.game.stadium.crowd.cardStunt({ kind: "record" }, 6);
            }
        }
        if (playerRow && isFinite(playerRow.value)) {
            personalBest = this.game.save.submitPB(info.id, playerRow.value);
            if (personalBest && playerRow.note !== "WR" && !playerRow.note?.includes("WR")) playerRow.note = playerRow.note ? `${playerRow.note}, PB` : "PB";
        }
        const hype = this.game.hype;
        if (playerRow && playerRow.rank === 1 && isFinite(playerRow.value)) hype.add(1);
        const stats = { ...this.stats, peakHype: hype.peak, showtimes: hype.showtimes };
        this._resolve({ eventId: info.id, rows: out, playerRow, newRecord: newRecord && !!best?.competitor.isPlayer, personalBest, stats });
    }
}

// ------------------------------------------------------------------------------------------
// Shared mechanics
// ------------------------------------------------------------------------------------------

/** Converts alternating-button mashing into running speed. */
export class MashRunner {
    public speed = 0;
    public maxSpeed: number;
    public rate = 0;
    private _penalty = 0;

    constructor(maxSpeed = 12.4) {
        this.maxSpeed = maxSpeed;
    }

    /** Returns the target fraction of max speed for the current mash rate. */
    public update(dt: number, mash: { good: number; bad: number }, rate: number, effort = 1): number {
        this.rate = rate;
        if (mash.bad > 0) this._penalty = Math.min(0.6, this._penalty + 0.06 * mash.bad);
        this._penalty = Math.max(0, this._penalty - dt * 0.8);
        const f = 1 - Math.exp(-rate / 5.4);
        const target = this.maxSpeed * Math.min(1, f) * effort * (1 - this._penalty * 0.4);
        const k = target > this.speed ? 1.55 : 2.3;
        this.speed += (target - this.speed) * (1 - Math.exp(-dt * k));
        if (mash.good > 0 && this.speed < 2.5) this.speed += 0.35 * mash.good; // snappy first steps
        return this.speed / this.maxSpeed;
    }
}

/** Gaussian-ish random in [-1, 1]. */
export function noise(r = Math.random): number {
    return (r() + r() + r() - 1.5) / 1.5;
}

export function clamp(x: number, a: number, b: number): number {
    return x < a ? a : x > b ? b : x;
}

export function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

/** Difficulty scaling for AI marks (0 = easy .. 1 = hard). */
export function difficultyFactor(game: Game): number {
    const d = game.save.data.settings.difficulty;
    return d === "easy" ? 0 : d === "hard" ? 1 : d === "legend" ? 1.25 : 0.5;
}

/** Hard and Legend are pure contests: no pack drama in the races, the rivals' traits decide them. */
export function pureRacing(game: Game): boolean {
    return difficultyFactor(game) >= 1;
}

export function runStrideLength(speed: number): number {
    return 1.5 + speed * 0.22;
}
