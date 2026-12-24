import { chance } from "../core/chance";
import { SEATS, type Seat } from "../core/input";
import { query } from "../debug";
import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import { BLOOPERS, type BlooperId } from "../game/bloopers";
import type { Game } from "../game/game";
import type { ReplayCam } from "../game/replay";
import { shortName } from "../game/nations";
import { callName } from "../game/team";
import { freshHands } from "../game/hands";
import { Sofa } from "../game/sofa";
import { Drill, DRILLS } from "../game/warmup";
import { Stage } from "./stage";
import { TONE, seatTag } from "../ui/tone";
import { formatValue, isBetter, rankRows, type Competitor, type EventId, type EventInfo, type EventOutcome, type ResultRow } from "../game/types";
import type { Controls } from "../core/input";
import { playtest } from "../game/playtest";
import { loud, t } from "../text/t";

export { EventAborted, type Tagged } from "./stage";

/**
 * Base for every sport. Events are written as async "scripts" (intro -> competition ->
 * finish) using `await this.wait(seconds)` / `await this.until(cond)`, which advance with
 * game time (so pausing or slow motion just work), plus a per-frame `tick` for gameplay.
 */
export abstract class SportEvent extends Stage<EventOutcome> {
    /** Player-1 stats collected during the event (read by the coach's notes). */
    public readonly stats: Record<string, number> = {};
    /** What the others do while one of them is up (parties, in the events that take turns). */
    protected readonly sofa: Sofa | null = this.game.party && !this.together ? new Sofa(this.game) : null;
    /**
     * Live practice reps are running (see reps): nothing counts, and the event stops each rep at
     * its deciding frame. `practiceRep` is the rep number (0: not practising).
     */
    public practicing = false;
    protected practiceRep = 0;

    constructor(
        game: Game,
        public readonly info: EventInfo,
        field: Competitor[]
    ) {
        super(game, info.name, field);
        if (__PP_DEBUG__) freshHands();
    }

    public override get eventId(): EventId {
        return this.info.id;
    }

    public override get sharp(): boolean {
        return this.info.id === "archery";
    }

    public get player(): Competitor | undefined {
        return this.field.find((c) => c.isPlayer);
    }

    protected override meanwhile(realDt: number): void {
        this.sofa?.update(realDt);
    }

    /** Counts a player-1 stat. */
    protected bump(key: string, n = 1): void {
        if (this.practicing) return;
        this.stats[key] = (this.stats[key] ?? 0) + n;
    }

    /**
     * A human's moment: the crowd answers whoever made it (into their own stripe, in a party), and
     * the coach's notes count it if it was player 1's.
     */
    protected credit(c: Competitor, hype: number, stat?: string): void {
        if (!c.isPlayer) return;
        if (hype) this.game.hype.add(hype, c);
        if (stat && this.isP1(c)) this.bump(stat);
    }

    /**
     * The deciding frame of a human's attempt: the picture holds for a moment and prints what
     * decided it - the measure, and what it means for the next try. `hold` 0 keeps time running
     * (a race with someone else in it).
     */
    protected decider(c: Competitor, measure: string, what: string, tone: string, hold = 0.5): void {
        if (!c.isPlayer) return;
        this.logDecision(c, measure, what);
        if (hold > 0) this.game.freeze(hold);
        const who = this.game.party && c.playerIndex ? `P${c.playerIndex} · ` : "";
        this.game.hud.stamp(`${who}${measure}`, { sub: what, tone, size: "md", ms: 1600 });
    }

    /** A human's deciding measure goes to the playtest log (`?playtest=1`), with the input used last. */
    protected logDecision(c: Competitor, measure: string, what: string): void {
        playtest({ kind: "decide", event: this.info.id, player: c.playerIndex ?? 1, device: this.game.input.lastDevice, rep: this.practiceRep, measure, what });
    }

    /** How each player's last attempt went wrong, if it did: the replay is built round it. */
    protected readonly blooped = new Map<Competitor, BlooperId>();
    /** In place of the sofa's calls, in an event with no sofa in it: what each seat was best at, and at what. */
    protected calls: { right: number[]; why: string } | null = null;
    /** The ones nobody here had seen before, for the results. */
    private readonly _newBloopers: BlooperId[] = [];

    /**
     * Something has gone wrong in a way worth watching twice (the athlete is already falling over: the event
     * sees to that). The noise and the booth now, the replay in a minute, and a place in the collection.
     */
    protected mishap(id: BlooperId, c: Competitor, shot: { at?: number; cam?: ReplayCam; slow?: number; hold?: number; core?: number; fx?: () => void } = {}): void {
        const g = this.game;
        const { name, lines, noise } = BLOOPERS[id];
        g.audio.comic(noise);
        if (!c.isPlayer || this.practicing) return;
        this.blooped.set(c, id);
        g.replay.mark(loud(name), { cam: "close", slow: 0.34, hold: 1.5, core: 0.9, ...shot, fx: () => (g.audio.comic(noise), shot.fx?.()) });
        const cm = g.commentary;
        cm.say(t(cm.pick([...lines]), { name: cm.name(c) }), 4, 3.2);
        this.logDecision(c, `Blooper: ${name}`, "");
        if (this.isP1(c)) this.bump("bloopers");
        if (g.save.sawBlooper(id)) this._newBloopers.push(id);
    }

    /** Lower-third note for a field-event attempt: a rival's persona on their first, then the count. */
    protected attemptNote(c: Competitor, round: number): string {
        if (this.practicing) return t("Practice, rep {n}", { n: this.practiceRep });
        if (c.rival && round === 1) return this.introNote(c);
        const say = !c.isPlayer ? "{nation}, attempt {n}" : this.game.party ? "{nation}, attempt {n} (player {seat})" : "{nation}, attempt {n} (you)";
        return t(say, { nation: c.nation.name, n: round, seat: c.playerIndex ?? 1 });
    }

    /** Lower-third note for a competitor: rivals get their persona, players their tag. */
    protected introNote(c: Competitor, extra = ""): string {
        if (c.tourOpponent) return t("Tour opponent · {nickname} · {nation}", { nickname: c.rival?.nickname ?? "", nation: c.nation.name });
        if (c.rival) return `${t(c.rival.nickname)}. ${t(c.rival.persona)}`;
        const from = extra ? `${t(c.nation.name)}, ${t(extra)}` : t(c.nation.name);
        return !c.isPlayer ? from : this.game.party ? t("{from} (player {n})", { from, n: c.playerIndex ?? 1 }) : t("{from} (you)", { from });
    }

    /** Shows the intro card and resolves when the player is ready. */
    protected async showIntro(): Promise<void> {
        if (this.game.brisk) return;
        const rec = this.game.save.record(this.info.id);
        // the first visit is for one idea; the notes and the records can wait until the second
        const met = `met-${this.info.id}`;
        const fresh = !this.game.save.data.hints.includes(met) && this.game.save.pbs(1)[this.info.id] === undefined && !this.game.input.bot;
        if (!this.game.save.data.hints.includes(met)) {
            this.game.save.data.hints.push(met);
            this.game.save.write();
        }
        const pb = this.game.save.pbs(1)[this.info.id];
        const mark = (v: number | undefined) => (v !== undefined ? formatValue(this.info, v) : "–");
        const pbs = this.game.party ? SEATS.slice(0, this.game.players).map((s) => `P${s} ${mark(this.game.save.pbs(s)[this.info.id])}`).join(" · ") : pb !== undefined ? mark(pb) : "";
        let go = false;
        let warm = false;
        // party: everyone warms up side by side, each on their own keys and their own stripe
        const warmable = true;
        const queryWarm = __PP_DEBUG__ ? query("warmup") : null;
        const holder = rec.name && rec.name !== "World Record" ? ` (${shortName(rec.name)})` : "";
        const goals = this.game.save.goals(this.info.id);
        const target = this.field.find((c) => c.tourOpponent);
        const goal = this.field.find((c) => c.circuitGoal)?.circuitGoal;
        const intro = goal ? { ...this.info, tagline: t("Sunset Circuit · {goal}", { goal }) } : target ? { ...this.info, tagline: t("Rival Tour · Finish ahead of {name}", { name: target.name }) } : this.info;
        this.game.ui.hud.intro(intro, `${formatValue(this.info, rec.value)}${holder}`, pbs, () => (go = true), goals, warmable ? () => (warm = true) : undefined, this.game.party ? t("Bests") : t("Your best"), fresh);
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
     * Live practice: each human in turn repeats the deciding part of the real thing (`rep`, which
     * stops at its deciding frame - frozen and measured - and says whether it was clean), then
     * chooses: again, or done. Nothing counts; the crowd ends where it started plus a warm-up's
     * worth for clean reps.
     */
    protected async reps(title: string, coach: string, rep: (c: Competitor) => Promise<boolean>, botSkill = 0): Promise<void> {
        const g = this.game;
        const humans = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        const players = g.party ? humans : humans.slice(0, 1);
        const before = players.map((c) => g.hype.valueFor(c));
        const clean = players.map(() => 0);
        this.practicing = true;
        g.hud.warmup(title, false);
        g.commentary.say(coach, 3, 3.2, "babs");
        for (const [i, c] of players.entries()) {
            for (let n = 1; ; n++) {
                this.practiceRep = n;
                g.hype.use(c);
                if (await rep(c)) clean[i]++;
                g.replay.cancel();
                g.setTimeScale(1);
                if (!(await this._again(c, n, botSkill))) break;
            }
        }
        this.practicing = false;
        this.practiceRep = 0;
        g.hud.warmup(null);
        g.hud.hidePrompt();
        g.hud.touch(null);
        players.forEach((c, i) => {
            g.hype.settle(before[i], c);
            if (clean[i]) g.hype.add(Math.min(1.6, 0.4 * clean[i]), c);
        });
        g.hype.use(null);
    }

    /** After a practice rep: again (action) or done (right, or confirm in solo). The bot does two. */
    private async _again(c: Competitor, n: number, botSkill: number): Promise<boolean> {
        const g = this.game;
        const ctl = this.take(c);
        this.promptFor(c, ["action", "right"], t("Rep {n}: again, or done", { n }));
        g.hud.touch(["a", "r"], t("AGAIN"), undefined, t("DONE"));
        const t0 = this.time;
        let again = false;
        await this.until(() => {
            const age = this.time - t0;
            if (ctl.bot) {
                again = n < 2 && botSkill > 0;
                return age > 0.8;
            }
            // a short grace, so the press that ended the rep doesn't start the next one
            if (age < 0.45) return false;
            if (ctl.pressed("action")) again = true;
            return again || ctl.pressed("right") || (!g.party && g.input.pressed("confirm"));
        });
        g.hud.hidePrompt();
        g.hud.touch(null);
        return again;
    }

    /**
     * The optional warm-up: one short rehearsal of this event's verb with the athlete in a close
     * shot. A miss costs nothing; every clean rep banks a little crowd for the real thing. In a party
     * all of them drill at once, side by side, and each banks into their own stripe.
     */
    protected async warmUp(botSkill = 0): Promise<void> {
        const g = this.game;
        const spec = DRILLS[this.info.id];
        const party = g.party;
        const humans = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        const players = party ? humans : humans.slice(0, 1);
        const athletes = players.map((c) => this.ath(c));
        const cam = g.cam.save();
        // clear the line-up: it's just you (or the lot of you) and the coach for a minute
        const hidden: Athlete[] = [];
        const wasVisible = athletes.map((a) => a.visible);
        for (const c of this.field) {
            const o = this.ath(c);
            if (!athletes.includes(o) && o.visible) {
                o.setVisible(false);
                hidden.push(o);
            }
        }
        if (athletes.length) {
            for (const a of athletes) {
                a.setVisible(true);
                a.play("ready", { fade: 0.2 });
            }
            // frame them from their midpoint, backing off with the distance between them
            const pos = athletes.reduce((p, a) => p.addInPlace(a.position), new Vector3()).scaleInPlace(1 / athletes.length);
            const spread = Math.max(0, ...athletes.map((a) => 2 * Vector3.Distance(a.position, pos)));
            const heading = athletes[0].heading;
            const fx = Math.sin(heading);
            const fz = Math.cos(heading);
            // the pool deck is cramped: come in from the other side, a little closer
            const side = this.info.venue === "pool" ? -1 : 1;
            const d = (this.info.venue === "pool" ? 3.8 : 4.6) + spread * 0.9;
            g.cam.shot({ position: new Vector3(pos.x + fx * d + fz * 1.9 * side, pos.y + 1.15 + spread * 0.08, pos.z + fz * d - fx * 1.9 * side), target: new Vector3(pos.x - fz * 0.5 * side, pos.y + 0.85, pos.z + fx * 0.5 * side), fov: 0.7 }, true);
        }
        g.hud.warmup(spec.title, !party);
        g.commentary.say(party ? `${t(spec.coach)} ${t(players.length > 2 ? "All of you." : "Both of you.")}` : spec.coach, 3, 3.2, "babs");
        if (party) for (const c of players) g.hud.seatPrompt(c.playerIndex ?? 1, spec.keys, spec.prompt);
        else g.hud.prompt(spec.keys, spec.prompt);
        let skipped = false;
        await this.wait(spec.mode === "hold" ? 1.3 : 1.6, true);
        const slot = (c: Competitor) => (!party ? { key: "", x: 76 } : { key: `w${c.playerIndex}`, x: g.columnX(c) });
        const drills = players.map((c, i) => {
            const a = athletes[i];
            // the bot only ever plays player 1; an idle partner's hold reps time out on their own
            const d = new Drill(g, spec, botSkill, party ? { ctl: g.controls(c), x: slot(c).x, idle: 3.5 } : {});
            d.onJudge = (ok) => {
                a.squash(ok ? 0.14 : -0.1);
                a.setExpression(ok ? "determined" : "wince", 0.6, "neutral");
            };
            return d;
        });
        await this.until(() => {
            if (!party && g.input.pressed("confirm")) {
                skipped = true;
                return true;
            }
            drills.forEach((drill, i) => {
                const s = slot(players[i]);
                drill.update(g.realDt);
                if (drill.done) return g.hud.hideRing(s.key);
                const inWin = drill.dot >= drill.winStart && drill.dot <= drill.winEnd;
                g.hud.ring(drill.dot, drill.winStart, drill.winEnd, party ? `P${players[i].playerIndex} ${drill.label}`.trim() : drill.label, inWin, s.key, s.x);
            });
            return drills.every((d) => d.done);
        });
        for (const c of players) g.hud.hideRing(slot(c).key);
        g.hud.hidePrompt();
        g.hud.warmup(null);
        if (!skipped && drills.length) {
            drills.forEach((drill, i) => {
                const bank = (drill.hits / spec.reps) * 1.6;
                if (bank > 0.2) g.hype.add(bank, players[i]);
            });
            if (party) {
                // one stamp for all of them: who was loosest, in the event's voice
                const best = drills.reduce((b, d, i) => (d.hits > drills[b].hits ? i : b), 0);
                const word = spec.verdict[drills[best].result][0];
                const level = drills.every((d) => d.hits === drills[0].hits);
                const sub = level ? t("Dead level, {n} each. {verdict}", { n: drills[0].hits, verdict: spec.verdict[drills[0].result][1] }) : `${drills.map((d, i) => `P${players[i].playerIndex} ${d.hits}/${spec.reps}`).join(", ")}.`;
                g.hud.stamp(word, { sub, tone: drills[best].result === "cold" ? TONE.bad : TONE.great, ms: 2200 });
                if (drills[best].result !== "cold") g.audio.perfect();
            } else {
                const drill = drills[0];
                const [word, line] = spec.verdict[drill.result];
                g.hud.stamp(word, { sub: line, tone: drill.result === "cold" ? TONE.bad : TONE.great, ms: 2200 });
                if (drill.result !== "cold") g.audio.perfect();
            }
            const p1 = players.findIndex((c) => this.isP1(c));
            if (p1 >= 0) this.stats.warm = drills[p1].result === "tight" ? 2 : drills[p1].result === "ok" ? 1 : 0;
            await this.wait(1.9, true);
        }
        for (const o of hidden) o.setVisible(true);
        athletes.forEach((a, i) => !wasVisible[i] && a.setVisible(false));
        g.cam.restore(cam);
    }

    /** Ranks the rows, checks records/PBs and completes the event. */
    /** A race's extra page of results: how it was run, and what it was run against. */
    protected traced(): Pick<EventOutcome, "trace" | "ghost"> {
        return {};
    }

    protected finish(rows: Parameters<typeof rankRows>[1]): void {
        const info = this.info;
        const out = rankRows(info, rows);
        // records/PBs belong to player 1's profile
        const playerRow = out.find((r) => r.competitor.isPlayer && (r.competitor.playerIndex ?? 1) === 1);
        if (this.assists.size) for (const r of out) if (r.competitor.isPlayer) r.assist = Array.from(this.assists).join(", ");
        let newRecord = false;
        let personalBest = false;
        const best = out[0];
        if (best && isFinite(best.value) && isBetter(info, best.value, this.game.save.record(info.id).value)) {
            const holder = best.team === undefined ? best.competitor.name : out.filter((r) => r.team === best.team).map((r) => callName(r.competitor)).join(" & ");
            newRecord = this.game.save.submitRecord(info.id, best.value, holder, best.competitor.nation.code, best.assist);
            if (newRecord) {
                // not to be translated
                for (const r of out) if (r === best || (best.team !== undefined && r.team === best.team)) r.note = r.note ? `${r.note}, WR` : "WR";
                if (this.game.venue === "stadium") this.game.stadium.crowd.cardStunt({ kind: "record" }, 6);
            }
        }
        const before = this.game.save.pbs(1)[info.id];
        // everyone's marks go on their own profile
        for (const r of out) {
            if (!r.competitor.isPlayer || !isFinite(r.value)) continue;
            if (!this.game.save.submitPB(info.id, r.value, r.competitor.playerIndex ?? 1)) continue;
            if (r === playerRow) personalBest = true;
            // (the board looks for these two: they are printed as stamps)
            // not to be translated
            if (!r.note?.includes("WR")) r.note = r.note ? `${r.note}, PB` : "PB";
        }
        const extra = this.traced();
        if (extra.trace && playerRow && !playerRow.assist) this.game.save.keepGhost(info.id, extra.trace);
        const hype = this.game.hype;
        // a win warms the winner's crowd (in a party, whichever player won it)
        for (const r of out) if (r.competitor.isPlayer && r.rank === 1 && isFinite(r.value)) hype.add(1, r.competitor);
        const p1 = playerRow?.competitor ?? this.field.find((c) => this.isP1(c)) ?? null;
        const stats = { ...this.stats, peakHype: hype.peakFor(p1), showtimes: hype.showtimesFor(p1), better: personalBest && before !== undefined ? 1 : 0 };
        for (const r of out) if (r.competitor.isPlayer) playtest({ kind: "result", event: info.id, player: r.competitor.playerIndex ?? 1, device: this.game.input.lastDevice, mark: r.display, rank: r.rank, stats: this.isP1(r.competitor) ? stats : undefined });
        this.complete({ eventId: info.id, rows: out, playerRow, newRecord: newRecord && !!best?.competitor.isPlayer, personalBest, stats, calls: this.sofa?.right ?? this.calls?.right, callsFor: this.calls?.why, bloopers: this._newBloopers, ...extra });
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
export function noise(r = chance): number {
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
    const d = game.difficulty;
    return d === "easy" ? 0 : d === "hard" ? 1 : d === "legend" ? 1.25 : 0.5;
}

/** Hard and Legend are pure contests: no pack drama in the races, the rivals' traits decide them. */
export function pureRacing(game: Game): boolean {
    return difficultyFactor(game) >= 1;
}

export function runStrideLength(speed: number): number {
    return 1.5 + speed * 0.22;
}
