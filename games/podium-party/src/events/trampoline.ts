import { chance } from "../core/chance";
import type { Controls, Seat } from "../core/input";
import { TransformNode, Vector3, type Mesh } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import type { Athlete } from "../characters/athlete";
import { CELEBRATIONS, DISAPPOINTMENTS } from "../anim/clips";
import type { BlooperId } from "../game/bloopers";
import { BLOOPERS } from "../game/bloopers";
import type { Game } from "../game/game";
import { slipAt } from "../game/hands";
import type { Competitor, EventInfo } from "../game/types";
import { loud, quiet, t, tr } from "../text/t";
import { BounceDial, RoutineCard } from "../ui/bounce";
import { h } from "../ui/dom";
import { SEAT_LOOK, TONE, seatTag } from "../ui/tone";
import { APART, BED_Y, MAT_Y, Trampoline as Bed, buildCrashMat } from "../world/trampoline";
import { EVENTS_LAYOUT } from "../world/layout";
import { SportEvent, clamp, difficultyFactor, lerp, noise, type Tagged } from "./base";
import { AIR, BED, Bouncer, Brain, COUNT, IN_BED, type Fall, type Hands, type Landing } from "./bounce";

/**
 * Trampoline. Four of them in a row and everybody at once: press as the bed bottoms out and it throws you
 * higher, hold to go round, let go to come down on your feet. Ten bounces, each with more room in it than the
 * last, and each time round leaving less to land on (events/bounce.ts has the rules of it).
 */
const L = EVENTS_LAYOUT.trampoline;
/** The crowd carrying you is worth this much longer in the air, which is what a fourth time round takes. */
const CARRIED = 1.16;
/** Beds in the row. */
const ROW = 4;
/** What going wrong costs, in bounces, and how long it takes to be over (s). */
const COST: Record<Fall, number> = { dryer: 1, pogo: 1, springs: 1, nextDoor: 2 };
const LONG: Record<Fall, number> = { dryer: 2.3, pogo: 2.5, springs: 2.1, nextDoor: 2.5 };
const ROUND = [tr("Straight up"), tr("Single"), tr("Double"), tr("Triple"), tr("Quadruple"), tr("Quintuple")] as const;
const FALL_ID: Record<Fall, BlooperId> = { dryer: "tumbleDryer", pogo: "headFirst", springs: "mindTheGap", nextDoor: "nextDoor" };

interface Rider {
    c: Competitor;
    a: Athlete;
    seat: Seat | 0;
    ctl: Controls | null;
    /** Which bed, and the middle of it. */
    bed: number;
    x: number;
    b: Bouncer;
    brain: Brain | null;
    dial: BounceDial | null;
    card: RoutineCard | null;
    com: Vector3;
    /** Where the bed is being pushed, and how far: kept with the replay. */
    dent: TransformNode;
    /** The routines so far, and the one that counts. */
    marks: number[];
    best: number;
    /** Seconds into a fall, which way they went, and what is left to happen in it. */
    down: number;
    side: number;
    knocks: number;
    startled: number;
    /** Finished this routine: seconds ago. */
    home: number;
    wobble: number;
    faced: number;
    shown: number;
    clip: string;
}

/** The best (or the worst) thing anybody playing did in a routine. */
interface Moment {
    r: Rider;
    from: number;
    to: number;
    label: string;
    fall: Fall | null;
    worth: number;
    turns: number;
}

export class Trampolining extends SportEvent {
    private readonly _beds: Bed[] = [];
    private readonly _mats: Mesh[] = [];
    private readonly _riders: Rider[] = [];
    private readonly _others: { c: Competitor; score: number }[] = [];
    private _phase: "pre" | "go" | "post" = "pre";
    private _layer: HTMLElement | null = null;
    private _round = 0;
    private _best: Moment | null = null;
    private _oops: Moment | null = null;
    private _tall = 3;
    private _said = 0;
    private readonly _tags: Tagged[] = [];

    constructor(game: Game, info: EventInfo, field: Competitor[]) {
        super(game, info, field);
    }

    public override get together(): boolean {
        return true;
    }

    private get _goes(): number {
        return Math.min(2, this.game.house.attempts ?? 2);
    }

    private get _mine(): Rider[] {
        return this._riders.filter((r) => r.c.isPlayer);
    }

    private _tag(c: Competitor): string {
        return this.game.party && c.playerIndex ? `${seatTag(c.playerIndex)} ` : "";
    }

    // ------------------------------------------------------------------ who, and where
    protected setup(): void {
        const g = this.game;
        const players = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        const rest = this.field.filter((c) => !c.isPlayer).sort((a, b) => Number(!!b.tourOpponent) - Number(!!a.tourOpponent) || b.skill - a.skill);
        const here = rest.splice(0, Math.max(0, ROW - players.length));
        // whoever is playing is in the middle of the row, side by side, in the order they sit on the sofa
        const n = players.length + here.length;
        const row: Competitor[] = [];
        const left = Math.floor(here.length / 2);
        row.push(...here.slice(0, left), ...players, ...here.slice(left));
        // the rest have been already, and this is what they got
        for (const c of rest) this._others.push({ c, score: this._simulate(c) });
        const at = (i: number) => L.x + (i - (n - 1) / 2) * APART;
        const layer = (this._layer = h("div", { class: `bounce-dials${players.length > 2 ? " many" : ""}` }));
        row.forEach((c, i) => {
            const seat = c.isPlayer ? (g.party ? (c.playerIndex ?? 1) : 0) : 0;
            const tint = seat ? SEAT_LOOK[seat].color : c.isPlayer ? PALETTE.vermilion : [PALETTE.teal, PALETTE.cobalt, PALETTE.tangerine, PALETTE.plum][i];
            const bed = new Bed(g.scene, at(i), L.z, tint);
            this._beds.push(bed);
            for (const m of [bed.frame, bed.sheet]) g.renderer.addShadowCaster(m);
            const a = this.ath(c);
            const ctl = c.isPlayer ? g.controls(c) : null;
            const dial = c.isPlayer ? new BounceDial(seat) : null;
            if (dial) layer.append(dial.el);
            const r: Rider = {
                c, a, seat, ctl, bed: i, x: at(i), b: new Bouncer(), brain: null, dial, card: null, com: new Vector3(), dent: new TransformNode(`dent${i}`, g.scene), marks: [], best: NaN,
                down: 0, side: 1, knocks: 0, startled: 0, home: -1, wobble: 0, faced: 0, shown: 0, clip: "",
            };
            this._riders.push(r);
            if (c.isPlayer) this._tags.push({ seat, at: new Vector3() });
            a.setVisible(true);
            a.setBib(String(i + 1));
        });
        for (const s of [-1, 1]) {
            const m = buildCrashMat(g.scene, at(s < 0 ? 0 : n - 1) + s * (APART / 2 + 1.36), L.z, s);
            this._mats.push(m);
            g.renderer.addShadowCaster(m);
        }
        for (const o of rest) this.ath(o).setVisible(false);
        for (const r of this._riders) this._stand(r);
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, loud(this.info.name), t("FINAL"), this.info.color);
        g.stadium.crowd.excitement = 0.3;
    }

    /** On the cross, waiting. */
    private _stand(r: Rider): void {
        const g = this.game;
        r.b = new Bouncer();
        r.brain = r.ctl && !r.ctl.bot ? null : r.ctl ? this._bot(r) : this._rival(r.c);
        r.down = r.knocks = r.startled = r.wobble = 0;
        r.home = -1;
        r.clip = "";
        r.a.pivotHeight = r.a.dims.legLength * 1.05;
        r.a.pivot = null;
        r.a.tumble = 0;
        r.a.bank = 0;
        r.a.anim.clearOverlays();
        r.a.teleport(new Vector3(r.x, BED_Y, L.z), Math.PI / 2);
        r.a.play("ready", { fade: 0, time: chance() * 2 });
        r.a.setExpression("determined");
        r.dent.position.set(0, 0, 0);
        this._beds[r.bed].push(0, 0);
        r.a.lookAt(g.party || !r.c.isPlayer ? null : g.cam.position.clone());
    }

    /** Somebody who has done this before. Persona and level both show: steadier hands, and more nerve. */
    private _rival(c: Competitor): Brain {
        const spread = clamp(0.29 - 0.17 * c.skill - 0.065 * difficultyFactor(this.game), 0.012, 0.24);
        const dare = lerp(0.4, 0.14, clamp(c.skill, 0, 1));
        return new Brain(() => noise() * spread, () => dare + noise() * 0.06);
    }

    /** The very best have a bit more in the legs when it matters (the player has the crowd for that). */
    private _legs(c: Competitor, b: Bouncer): number {
        return b.n >= 7 ? 1 + 0.13 * clamp((c.skill + difficultyFactor(this.game) * 0.2 - 0.95) / 0.3, 0, 1) : 1;
    }

    private _bot(r: Rider): Brain {
        const id = `${r.c.playerIndex ?? 1}:${this._round}`;
        return new Brain((what) => slipAt(`${id}:${what}:${r.b.n}`, 1), () => 0.13);
    }

    private _simulate(c: Competitor): number {
        let best = 0;
        for (let k = 0; k < this._goes; k++) {
            const b = new Bouncer();
            const brain = this._rival(c);
            let down = 0;
            for (let i = 0; i < 60 * 60 && b.phase !== "done"; i++) {
                b.lift = this._legs(c, b);
                b.step(1 / 60, brain.hands(b));
                if (b.phase === "down" && (down += 1 / 60) > LONG[b.fallen!]) (b.up(COST[b.fallen!]), (down = 0));
            }
            best = Math.max(best, b.score);
        }
        return best;
    }

    public dispose(): void {
        for (const b of this._beds) {
            for (const m of [b.frame, b.sheet]) this.game.renderer.removeShadowCaster(m);
            b.dispose();
        }
        for (const m of this._mats) {
            this.game.renderer.removeShadowCaster(m);
            m.dispose();
        }
        for (const r of this._riders) {
            r.dent.dispose();
            r.a.pivot = null;
            r.a.tumble = r.a.bank = 0;
            r.a.anim.clearOverlays();
        }
        this.game.hud.custom("dials", null);
        for (const r of this._riders) this.game.hud.custom(`routine${r.seat}`, null);
    }

    // ------------------------------------------------------------------ script
    protected async script(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        const mid = this._middle();
        g.cam.shot({ position: new Vector3(mid + 5.5, 2.5, L.z + 9.5), target: new Vector3(mid, 1.7, L.z), fov: 0.66 }, true);
        hud.badge(this.info, t("Final"));
        await this.showIntro();
        await this._introductions();
        for (this._round = 0; this._round < this._goes; this._round++) {
            if (this._round) for (const r of this._riders) this._stand(r);
            await this._routine();
        }
        this._phase = "post";
        await this._celebrate();
        const best = Math.max(...this._mine.map((r) => r.best));
        const top = [0, 0, 0, 0, 0];
        if (g.party) for (const r of this._mine) if (r.best >= best - 1e-6) top[r.c.playerIndex ?? 1] = 1;
        this.calls = { right: top, why: t("the best routine") };
        this.finish([
            ...this._riders.map((r) => ({ competitor: r.c, value: r.best, note: r.marks.length > 1 ? r.marks.map((m) => m.toFixed(1)).join(", ") : undefined })),
            ...this._others.map((o) => ({ competitor: o.c, value: o.score })),
        ]);
    }

    private _middle(): number {
        const xs = (this._mine.length ? this._mine : this._riders).map((r) => r.x);
        return (Math.min(...xs) + Math.max(...xs)) / 2;
    }

    private async _introductions(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        if (g.brisk === "all") return;
        let skip = false;
        hud.skip();
        if (this._others.length) {
            g.commentary.say(g.commentary.pick([t("Four of them have been already. This is what there is to beat."), t("The first four are down, dressed and pretending not to look at the board.")]), 3, 3);
            this._board();
        }
        for (const r of this._riders) {
            if (skip) break;
            g.cam.shot({ position: new Vector3(r.x + 2.7, 2.35, L.z + 4.1), target: new Vector3(r.x, BED_Y + 0.95, L.z), fov: 0.62 });
            r.a.play(r.c.isPlayer || chance() < 0.5 ? "wave" : "celebrateFlex", { fade: 0.3 });
            r.a.lookAt(g.cam.position.clone());
            hud.lowerThird(String(r.bed + 1), this.flag(r.c), r.c.name, this.introNote(r.c), this.seatOf(r.c));
            g.audio.blip(0.8);
            let age = 0;
            await this.until(() => {
                age += g.realDt;
                if (g.input.anyAction) skip = true;
                return skip || age > (r.c.isPlayer ? 1.5 : 1.15);
            });
        }
        hud.hideSkip();
        hud.hideLowerThird();
        for (const r of this._riders) {
            r.a.play("ready", { fade: 0.2 });
            r.a.lookAt(null);
        }
    }

    private async _routine(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        hud.hideLeaderboard();
        this._tall = 3;
        this._best = this._oops = null;
        this._said = 0;
        g.cam.follow(() => this._shot(), this._round > 0, 3, 4);
        const slim = this._mine.length > 1;
        for (const r of this._mine) {
            r.card = new RoutineCard(slim ? seatTag(r.seat) : t("Your routine"), slim ? r.seat : 0, slim ? g.columnX(r.c) : 50, slim, this._goes > 1 ? (this._round ? t("Second go") : t("First go, best one counts")) : "");
            hud.custom(`routine${r.seat}`, r.card.el);
            r.card.next(0);
        }
        hud.cue(this._round ? t("Once more") : t("Ready"), 1, 1100);
        g.audio.beep(false);
        g.audio.setCrowd(0.3);
        await this.wait(this._round ? 1.1 : 1.3);
        this._prompts();
        hud.custom("dials", this._layer);
        g.replay.begin(this._riders.map((r) => r.a), [...this._riders.map((r) => r.dent), ...this._beds.flatMap((b) => [b.frame, b.sheet]), ...this._mats]);
        this._phase = "go";
        for (const r of this._mine) r.ctl?.loosen();
        g.audio.whistle();
        g.stadium.crowd.excitement = 0.5;
        for (const r of this._riders) {
            // (up on the toes, and off)
            r.a.pivot = r.com;
            r.clip = "tramp";
            r.a.play("tramp", { fade: 0.1 });
            g.audio.boing(0.5, r.c.isPlayer ? 0.5 : 0.15);
        }
        await this.until(() => this._riders.every((r) => r.home > (r.c.isPlayer ? 1.1 : 0)) || this._mine.every((r) => r.home > 6));
        this._phase = "post";
        hud.custom("dials", null);
        hud.hidePrompt();
        for (const r of this._mine) hud.hideSeatPrompt(r.seat || 1);
        hud.touch(null);
        for (const r of this._riders) {
            // (anybody still going is marked on what they have done)
            r.marks.push(r.b.score);
            r.best = Math.max(isFinite(r.best) ? r.best : 0, r.b.score);
        }
        this._stats();
        for (const r of this._mine) hud.custom(`routine${r.seat}`, null);
        await this._replay();
        this._board();
        const lead = this._table()[0];
        const you = this._mine.length === 1 ? this._mine[0] : null;
        if (you) hud.mark(you.b.score.toFixed(1), { name: this.short(you.c), flag: this.flag(you.c), tag: this._table()[0].c === you.c ? t("Takes the lead") : t("Best is {n}", { n: lead.score.toFixed(1) }), tone: this._table()[0].c === you.c ? TONE.great : undefined, ms: 2300 });
        await this.wait(this._round + 1 < this._goes ? 2.4 : 1.6);
    }

    /** What to press, until they have got the hang of it. */
    private _prompts(): void {
        const g = this.game;
        if (this._mine.length > 1) for (const r of this._mine) g.hud.seatPrompt(r.seat || 1, ["action"], tr("Press low, hold to spin"));
        else if (this._mine[0]) this.promptFor(this._mine[0].c, ["action"], tr("Press as you sink. Keep holding to somersault, let go to land"));
        g.hud.touch(["l", "r", "a"], t("HOLD"));
    }

    /** Player 1's routine, in numbers. */
    private _stats(): void {
        const r = this._mine.find((x) => this.isP1(x.c));
        if (!r) return;
        const ls = r.b.landings;
        const keep = (key: string, v: number) => {
            this.stats[key] = Math.max(this.stats[key] ?? 0, v);
        };
        keep("cleanRoutine", ls.length === COUNT && ls.every((l) => !l.fall && l.turns > 0) ? 1 : 0);
        keep("golds", ls.filter((l) => l.grade === "perfect" && l.turns > 0).length);
        keep("turns", ls.reduce((n, l) => n + (l.fall ? 0 : l.turns), 0));
    }

    private _table(): { c: Competitor; score: number }[] {
        return [...this._others, ...this._riders.map((r) => ({ c: r.c, score: isFinite(r.best) ? r.best : -1 }))].sort((a, b) => b.score - a.score);
    }

    private _board(): void {
        const rows = this._table().filter((x) => x.score >= 0);
        this.game.hud.leaderboard(t("BEST ROUTINE"), rows.map((x) => ({ flag: this.flag(x.c), name: x.c.name, value: x.score.toFixed(1), me: x.c.isPlayer, seat: this.seatOf(x.c) })));
    }

    // ------------------------------------------------------------------ every frame
    protected tick(dt: number): void {
        const g = this.game;
        for (const r of this._riders) {
            if (this._phase === "go") {
                if (r.home >= 0) r.home += dt;
                else if (r.b.phase === "down") this._fallen(r, dt);
                else this._bounce(r, dt);
            }
            this._pose(r, dt);
        }
        if (this._phase === "go") {
            for (const r of this._mine) if (r.b.phase === "air" && r.b.y > 2) void g.introduceShowtime(r.c);
            const high = Math.max(...this._mine.map((r) => (r.b.phase === "air" ? r.b.top : 0)), 0);
            g.stadium.crowd.excitement = clamp(0.35 + high * 0.09, 0, 1);
        }
    }

    private _hands(r: Rider): Hands {
        const c = r.ctl;
        if (r.brain) return r.brain.hands(r.b);
        // (which way is along depends on whether the television is the right way round)
        const way = this.game.house.mirror ? -1 : 1;
        return { press: c!.pressed("action") && !c!.letGo, held: c!.held, steer: way * (Number(c!.down("right")) - Number(c!.down("left"))), lag: this.game.lag };
    }

    private _bounce(r: Rider, dt: number): void {
        const g = this.game;
        const b = r.b;
        b.lift = !r.c.isPlayer ? this._legs(r.c, b) : g.hype.activeFor(r.c) ? CARRIED : 1;
        const hands = this._hands(r);
        if (r.c.isPlayer && b.phase !== "done") {
            const key = `bed${r.bed}:${this._round}:${b.n}`;
            g.beat(key, b.toBottom, (at) => g.audio.tock(b.last ? 1.5 : 1.1, 0.16, at));
        }
        for (const e of b.step(dt, hands, r.c.isPlayer ? g.hype.windowFor(r.c) : g.wet ? 0.92 : 1)) {
            if (e.kind === "press" && r.c.isPlayer) this._pressed(r, e.grade, e.ms);
            else if (e.kind === "leave") {
                g.audio.boing(clamp((e.air - 0.9) / 1.8, 0, 1), r.c.isPlayer ? 0.42 : 0.12);
                r.a.squash(-0.12);
                if (r.c.isPlayer && b.last) this._lastOne(r);
            } else if (e.kind === "land") this._landed(r, e.landing);
        }
        if ((b.phase as string) === "done") this._home(r);
    }

    private _pressed(r: Rider, grade: string, ms: number): void {
        const g = this.game;
        const when = t(ms < 0 ? "{n} ms early" : "{n} ms late", { n: Math.abs(ms) });
        this.logDecision(r.c, `Press: ${when}`, "");
        if (grade === "perfect") {
            g.hype.add(0.14, r.c);
            g.audio.perfect();
            g.buzz("step", r.c);
            if (this._mine.length === 1) g.hud.popup(t("Right at the bottom"), 50, 66, TONE.great);
        } else if (grade === "late") g.hud.popup(`${this._tag(r.c)}${when}`, this._mine.length === 1 ? 50 : g.shoutX(r.c), 66, TONE.warn);
    }

    private _lastOne(r: Rider): void {
        const g = this.game;
        if (this._mine.length === 1) g.hud.slate(t("Last one"), t("It counts double"), 1200);
        else g.hud.popup(`${this._tag(r.c)}${t("Last one, double")}`, g.shoutX(r.c), 30, TONE.info);
        if (!(this._said & 1)) {
            this._said |= 1;
            g.commentary.say(g.commentary.pick([t("Last bounce, and it counts double!"), t("One more, Babs, and it is worth two.")]), 2, 2);
        }
    }

    private _landed(r: Rider, l: Landing): void {
        const g = this.game;
        const party = this._mine.length > 1;
        r.card?.land(l);
        r.card?.next(l.n);
        r.card?.score(r.b.score);
        // (somebody who taps instead of holding, and never tapped to open: the next one is a press again)
        if (!r.b.pressed) r.ctl?.loosen();
        // (three landings and they know what the button does)
        if (r.b.n === 3 && r.c.isPlayer) {
            this._mine.length > 1 ? g.hud.hideSeatPrompt(r.seat || 1) : g.hud.hidePrompt();
            r.card?.settle();
        }
        r.a.squash(l.fall ? 0.2 : 0.1);
        g.audio.thud(l.fall ? 0.5 : r.c.isPlayer ? 0.3 : 0.08);
        if (l.fall) return this._fall(r, l);
        r.wobble = l.grade === "wobble" ? 1 : l.grade === "good" ? 0.15 : 0;
        if (l.grade === "wobble") r.a.setExpression("wince", 0.7, "determined");
        if (!r.c.isPlayer) return;
        const x = party ? g.shoutX(r.c) : 50;
        const y = party ? 38 : 50;
        const how = !l.turns ? "" : l.off ? t(l.off > 0 ? "{n}° over" : "{n}° short", { n: Math.abs(l.off) }) : t("Dead straight");
        const name = t(ROUND[Math.min(l.turns, ROUND.length - 1)]);
        this.logDecision(r.c, how ? `${name}: ${how}` : name, l.turns ? `${l.ms} ms` : "");
        if (!l.turns) {
            if (r.b.n === 3 && !party) g.hud.popup(t("Hold on to somersault"), 50, 55, TONE.info);
        } else if (l.grade === "perfect") {
            g.hud.popup(`${name}! ${how}`, x, y, TONE.great);
            g.audio.perfect();
            g.buzz("good", r.c);
            g.impact("light", { stop: false });
        } else g.hud.popup(l.boxed ? `${name}, ${how}` : t("{what}, {how}. Mind the edge", { what: name, how }), x, y, l.grade === "good" ? TONE.good : TONE.warn);
        const credit = l.grade === "perfect" ? [0, 0.3, 0.5, 0.95, 1.4, 2][Math.min(5, l.turns)] : l.grade === "good" ? [0, 0.12, 0.28, 0.6, 1, 1.5][Math.min(5, l.turns)] : 0;
        this.credit(r.c, credit, l.turns ? ["", "singles", "doubles", "triples", "quads", "quints"][Math.min(5, l.turns)] : undefined);
        if (l.turns >= 3) {
            g.stadium.crowd.cheer(0.5 + 0.25 * l.turns, 0.3);
            g.audio.cheer(0.4 + 0.2 * l.turns, 1.4);
            if (l.turns > 3 || !(this._said & 2)) {
                this._said |= 2;
                g.commentary.say(g.commentary.pick(l.turns > 3 ? [t("FOUR times round! {name} may never come down!", { name: g.commentary.name(r.c) }), t("Four! I counted four, and then I counted again!")] : [t("Three times round, and down on two feet!"), t("A triple! Somebody check the roof!")]), 3, 2.4);
            }
        }
        if (l.turns && l.grade !== "wobble" && (!this._best || l.worth > this._best.worth)) {
            const now = g.replay.time;
            this._best = { r, from: now - l.air - 0.35, to: now + 0.5, label: loud(name), fall: null, worth: l.worth, turns: l.turns };
            g.replay.mark(this._best.label, { cam: "close", slow: 0.36, at: -l.air * 0.5, hold: l.air * 0.42, core: l.air * 0.3 });
        }
    }

    // ------------------------------------------------------------------ and the other way of coming down
    private _fall(r: Rider, l: Landing): void {
        const g = this.game;
        const kind = l.fall!;
        r.down = 0;
        r.knocks = 0;
        r.side = Math.sign(r.b.x) || 1;
        r.a.anim.clearOverlays();
        r.a.setExpression("shock", LONG[kind], "neutral");
        const id = FALL_ID[kind];
        if (kind === "nextDoor") {
            const other = this._riders[r.bed + r.side];
            r.knocks = other ? 0 : 10;
        }
        if (r.c.isPlayer) {
            const off = Math.abs(l.off);
            const what = kind === "dryer" || kind === "pogo" ? `${off}° ${l.off > 0 ? "over" : "short"}` : t("{n} m off the cross", { n: Math.abs(r.b.x).toFixed(2) });
            this.mishap(id, r.c, { cam: "close", slow: 0.5, hold: 1.8, core: 1.2 });
            g.hud.stamp(`${this._tag(r.c)}${what}`, { sub: kind === "dryer" || kind === "pogo" ? (l.off > 0 ? t("Let go sooner: you were still going round") : t("Hold on a little longer, or stop a turn sooner")) : t("Steer back to the cross with left and right"), tone: TONE.bad, size: "md", ms: 1700 });
            g.hype.add(-0.45, r.c);
            g.buzz("crash", r.c);
            const now = g.replay.time;
            const rank = (k: Fall) => ["dryer", "springs", "pogo", "nextDoor"].indexOf(k);
            if (!this._oops || rank(kind) >= rank(this._oops.fall!)) this._oops = { r, from: now - Math.min(1.3, l.air), to: now + LONG[kind] + 0.1, label: loud(BLOOPERS[id].name), fall: kind, worth: 0, turns: l.turns };
        } else if (chance() < 0.5) g.audio.comic("boing");
    }

    /** Lying about in it. Nothing here is up to them. */
    private _fallen(r: Rider, dt: number): void {
        const g = this.game;
        const kind = r.b.fallen!;
        const before = r.down;
        r.down += dt;
        const passed = (at: number) => before < at && r.down >= at;
        const loud = r.c.isPlayer ? 0.35 : 0.1;
        if (kind === "dryer") for (const at of [0.62, 1.16, 1.58, 1.88]) if (passed(at)) (g.audio.boing(0.5 - at * 0.2, loud), r.a.squash(0.12));
        if (kind === "pogo") for (const at of [0.55, 1.05, 1.5]) if (passed(at)) (g.audio.boing(0.7, loud), r.a.squash(0.16));
        if (kind === "springs" && passed(1.55)) g.audio.comic("bonk");
        if (kind === "nextDoor") {
            const other = this._riders[r.bed + r.side];
            if (passed(0.62)) {
                g.audio.boing(0.35, loud);
                g.audio.thud(0.4);
                if (other) {
                    other.startled = 1.4;
                    other.b.jolt();
                    if (other.c.isPlayer) g.hud.popup(`${this._tag(other.c)}${t("You have a visitor")}`, g.shoutX(other.c), 40, TONE.info);
                }
            }
        }
        if (r.down < LONG[kind]) return;
        const cost = COST[kind];
        r.b.up(cost);
        r.card?.next(r.b.n, cost);
        r.a.setExpression("determined");
        r.clip = "";
        if (r.b.phase === "done") this._home(r);
    }

    private _home(r: Rider): void {
        r.home = 0;
        r.dial?.show(false);
        r.a.play(r.b.landings.some((l) => l.fall) ? "clap" : r.b.score > 45 ? "celebrateFlex" : "wave", { fade: 0.3 });
        r.clip = "home";
        if (r.c.isPlayer) {
            this.game.audio.cheer(clamp(r.b.score / 60, 0.3, 1.1), 2);
            r.a.setExpression("joy");
            if (this._mine.length > 1) this.game.hud.popup(`${this._tag(r.c)}${r.b.score.toFixed(1)}`, this.game.shoutX(r.c), 45, TONE.great);
        }
    }

    // ------------------------------------------------------------------ where everybody is, and which way up
    private _pose(r: Rider, dt: number): void {
        const { a, b, com } = r;
        const up = a.pivotHeight;
        if (this._phase === "pre" || (this._phase !== "go" && !a.pivot)) return;
        const p = a.anim.params;
        let depth = 0;
        let at = b.x;
        r.wobble = Math.max(0, r.wobble - dt * 1.6);
        r.startled = Math.max(0, r.startled - dt);
        if (r.home >= 0) {
            // coming to rest
            const y = -0.16 * Math.exp(-r.home * 3) * Math.cos(r.home * 13) - 0.07;
            com.set(r.x + b.x * Math.exp(-r.home * 2), BED_Y + y + up, L.z);
            a.tumble = 0;
            depth = -y;
            at = com.x - r.x;
        } else if (b.phase === "down") {
            [depth, at] = this._poseDown(r);
        } else {
            const y = b.y;
            com.set(r.x + b.x, BED_Y + y + up, L.z);
            a.tumble = -b.theta;
            if (r.clip !== "tramp") {
                a.play("tramp", { fade: 0.12 });
                r.clip = "tramp";
            }
            p.amount = b.phase === "air" ? b.tuck : 0;
            p.aux = b.phase === "bed" ? Math.sin((Math.PI * Math.min(b.t, IN_BED)) / IN_BED) : 0;
            p.drive = b.phase === "air" ? clamp(1 - (2 * b.t) / b.air, -1, 1) : 1;
            p.wobble = r.wobble;
            depth = Math.max(0, -y);
            if (r.startled > 0.05 && b.tuck < 0.2) {
                a.anim.overlay("startled", "startled", { mask: "upper", fade: 0.08 });
                r.faced = 1;
            } else if (r.faced) {
                a.anim.overlay("startled", null, { fade: 0.2 });
                r.faced = 0;
            }
        }
        r.dent.position.set(at, depth, b.phase === "down" ? r.dent.position.z : 0);
        this._press(r.bed);
    }

    /** How far each bed is down: whoever is in it, or whoever has dropped in. */
    private _press(bed: number): void {
        const mine = this._riders[bed].dent.position;
        // (worked out from the dents alone, so that a replay gets it right as well)
        const g = this._riders.find((o) => o.dent.position.z && o.bed + Math.sign(o.dent.position.z) === bed)?.dent.position;
        if (g && Math.abs(g.z) > mine.y) this._beds[bed].push(g.x, Math.abs(g.z));
        else this._beds[bed].push(mine.x, mine.y);
    }

    private _poseDown(r: Rider): [number, number] {
        const { a, b, com } = r;
        const kind = b.fallen!;
        const u = r.down;
        const clip = kind === "dryer" ? "laundry" : kind === "pogo" ? "pogo" : kind === "springs" ? "midTheGap" : "laundry";
        const p = a.anim.params;
        const play = (c: "laundry" | "pogo" | "midTheGap" | "tramp" | "bellySlide") => {
            if (r.clip !== c) {
                a.play(c, { fade: 0.08 });
                r.clip = c;
            }
        };
        const up = a.pivotHeight;
        const lie = 0.2;
        const land = b.landings[b.landings.length - 1];
        const from = -(((land?.off ?? 0) * Math.PI) / 180);
        /** One hop of `h` metres, `v` of the way through it: height, and how far into the bed at either end. */
        const hop = (v: number, high: number) => high * 4 * v * (1 - v);
        const steps = (ends: readonly number[]) => {
            let i = 0;
            while (i < ends.length - 1 && u >= ends[i]) i++;
            const s = i ? ends[i - 1] : 0;
            return { i, v: clamp((u - s) / (ends[i] - s), 0, 1) };
        };
        if (kind === "dryer") {
            play(u < 1.95 ? "laundry" : "tramp");
            const { i, v } = steps([0.62, 1.16, 1.58, 1.88, LONG.dryer]);
            const high = [1.15, 0.7, 0.4, 0.18, 0][i];
            // over and over, whichever way the last bounce sent them, and finally the right way up
            const spin = [0.95, 1.7, 2.35, 2.8, 3][i];
            const last = i ? [0, 0.95, 1.7, 2.35, 2.8][i] : 0;
            const whole = Math.PI * 2;
            const target = Math.round((from - 3 * whole) / whole) * whole;
            const w = (last + (spin - last) * v) / 3;
            a.tumble = from + (target - from) * w;
            const stand = i === 4 ? v : 0;
            const dip = i < 4 ? 0.34 * (1 - i * 0.2) * Math.max(0, 1 - Math.min(v, 1 - v) * 7) : 0.1 * (1 - v);
            const y = hop(v, high) - dip;
            com.set(r.x + b.x * (1 - u / LONG.dryer) + 0.25 * Math.sin(u * 5), BED_Y + y + lerp(lie, up, stand), L.z);
            p.amount = 0;
            p.aux = 0;
            p.drive = 0;
            return [Math.max(0, -y), com.x - r.x];
        }
        if (kind === "pogo") {
            play(u < 1.95 ? "pogo" : u < 2.2 ? "laundry" : "tramp");
            const { i, v } = steps([0.55, 1.05, 1.5, 1.95, LONG.pogo]);
            const high = [0.85, 0.7, 0.55, 0.5, 0][i];
            const head = a.dims.height - up;
            const near = Math.max(0, 1 - Math.min(v, 1 - v) * 6);
            const over = Math.PI * Math.round(from / Math.PI || -1);
            const goal = Math.round((over - Math.PI) / (Math.PI * 2)) * Math.PI * 2;
            if (i < 4) {
                a.tumble = lerp(from, over, clamp(u / 0.2, 0, 1)) + 0.07 * Math.sin(u * 9);
                const y = hop(v, high) - 0.26 * near;
                com.set(r.x + b.x * (1 - u / LONG.pogo), BED_Y + y + head, L.z);
                p.amount = near;
                return [Math.max(0, -y), com.x - r.x];
            }
            a.tumble = lerp(over, goal, v);
            com.set(r.x, BED_Y + lerp(head, up, v) + 0.25 * Math.sin(Math.PI * v), L.z);
            p.amount = p.aux = 0;
            return [0.05, 0];
        }
        if (kind === "springs") {
            const edge = r.side * (BED.half + 0.12);
            const out = clamp((u - 1.55) / (LONG.springs - 1.55), 0, 1);
            play(out > 0 ? "tramp" : "midTheGap");
            a.tumble = 0;
            const jig = 0.05 * Math.sin(u * 16) * Math.exp(-u * 1.5);
            p.amount = out > 0 ? 0 : clamp(u * 1.4, 0, 1);
            p.side = r.side;
            p.aux = 0;
            p.drive = 0;
            com.set(r.x + lerp(edge, 0, out), BED_Y + up + jig + 1.1 * Math.sin(Math.PI * out) * (1 - out * 0.3), L.z);
            return [out > 0 ? 0 : 0.12 + jig, edge * 0.9];
        }
        // next door: across the gap on the way down, once on somebody else's bed, and back again
        const other = !!this._riders[r.bed + r.side];
        const there = r.side * (other ? APART - 0.3 : APART / 2 + 1.36);
        const { i, v } = steps(other ? [0.62, 1.7, LONG.nextDoor] : [0.62, 1.75, LONG.nextDoor]);
        const start = b.x;
        const floor = other ? BED_Y : MAT_Y;
        // (once round and flat on the back; then off again, once round, and home on their feet)
        const flat = Math.round(from / (Math.PI * 2)) * Math.PI * 2 - Math.PI * 2.5 + 0.3;
        if (i === 0) {
            play("laundry");
            a.tumble = lerp(from, flat, v);
            com.set(r.x + lerp(start, there, v), lerp(BED_Y + 0.4, floor + lie, v) + hop(v, 0.9), L.z);
            r.dent.position.z = 0;
            return this._visit(r, 0, 0);
        }
        if (other && i === 1) {
            // one bounce among the neighbours, sitting down
            const dip = Math.max(0, 1 - v * 5) * 0.42 + Math.max(0, 1 - (1 - v) * 7) * 0.12;
            a.tumble = lerp(flat, flat - Math.PI * 1.5 - 0.3, clamp((v - 0.1) * 1.15, 0, 1));
            com.set(r.x + lerp(there, r.side * (BED.half + 0.3), v ** 1.4), BED_Y + lerp(lie, up, v) + hop(v, 1.7) - dip, L.z);
            return this._visit(r, there - r.side * APART, dip);
        }
        if (i === 1) {
            play("laundry");
            a.tumble = flat;
            com.set(r.x + there, floor + lie + 0.35 * Math.abs(Math.sin(v * 9)) * Math.exp(-v * 5), L.z);
            p.amount = 0;
            return this._visit(r, 0, 0);
        }
        play("tramp");
        p.amount = p.aux = 0;
        p.drive = v < 0.5 ? 1 : -1;
        a.tumble = other ? flat - Math.PI * 1.5 - 0.3 : lerp(flat, flat + Math.PI / 2 - 0.3, clamp(v * 1.6, 0, 1));
        const x0 = other ? r.side * (BED.half + 0.3) : there;
        com.set(r.x + lerp(x0, 0, v), lerp(floor, BED_Y, v) + up + hop(v, other ? 0.5 : 1.3), L.z);
        return this._visit(r, 0, 0);
    }

    /** The dent they make in the neighbour's bed goes along in the one number nobody else is using. */
    private _visit(r: Rider, at: number, depth: number): [number, number] {
        r.dent.position.z = depth * r.side;
        return [0, at];
    }

    // ------------------------------------------------------------------ the picture
    public override tagged(): readonly Tagged[] {
        const g = this.game;
        const live = this._phase === "go";
        if (live && this._layer?.isConnected) {
            for (const r of this._mine) {
                const d = r.dial!;
                if (r.home >= 0 || r.b.phase === "down") {
                    d.show(false);
                    continue;
                }
                d.show(true);
                const b = r.b;
                // beside them on the way up and down, and never off the top of the picture
                const p = g.toScreen(new Vector3(r.com.x + (this._mine.length > 2 ? 1.42 : 1.45), Math.max(BED_Y + 0.75, r.com.y + 0.1), L.z));
                const x = clamp(p.x, 6, 94.6);
                const y = clamp(p.y, 26, 74);
                const w = g.hype.windowFor(r.c);
                if (b.phase === "air") d.air(b.ifOpened(), b.spinning, r.ctl!.bot ? b.tuck > 0.5 : r.ctl!.held, 1 - b.t / b.air, w, x, y);
                else d.air(0, false, false, 0, w, x, y);
                d.bed(b.n >= COUNT ? 9 : b.toBottom, !!b.pressed, x, y);
            }
        }
        if (!live) return [];
        this._mine.forEach((r, i) => {
            const high = Math.max(0.55, r.a.pivotHeight * (1 - 0.3 * r.b.tuck));
            this._tags[i].at.set(r.com.x, r.com.y + high + 0.75, L.z);
        });
        return this._mine.length > 1 ? this._tags : [];
    }

    private _shot(): { position: Vector3; target: Vector3; fov: number } {
        const g = this.game;
        const mine = this._mine.length ? this._mine : this._riders;
        const mid = this._middle();
        const aspect = g.renderer.engine.getAspectRatio(g.renderer.camera);
        const top = Math.max(...mine.map((r) => (r.b.phase === "air" || r.b.phase === "bed" ? r.b.top : 1.5)));
        // it stands back as they go higher: the bed stays in the picture, and there is always somewhere left to go
        this._tall += (top - this._tall) * 0.012;
        const wide = mine.length > 1 ? (mine[mine.length - 1].x - mine[0].x + APART * 1.1) / aspect : 0;
        const high = Math.max((mine.length > 1 ? 5.4 : 4.4) + this._tall * (mine.length > 1 ? 1.32 : 1.24), wide * 0.94);
        const fov = 0.6;
        const back = high / (2 * Math.tan(fov / 2));
        const lift = high * 0.35 + (mine.length > 1 ? -0.35 : 0.3);
        const yaw = mine.length > 1 ? 0 : 0.16;
        return { position: new Vector3(mid + Math.sin(yaw) * back, lift + 0.9, L.z + Math.cos(yaw) * back), target: new Vector3(mid, lift, L.z), fov };
    }

    private async _replay(): Promise<void> {
        const g = this.game;
        const m = this._oops ?? (this._best && (this._best.turns > 1 || this._mine.length > 1) ? this._best : null);
        if (!m || !g.replay.hasTake || (this._round + 1 < this._goes && !m.fall && m.turns < 3)) {
            g.replay.cancel();
            return;
        }
        const { r } = m;
        const at = new Vector3();
        const lines = m.fall ? [BLOOPERS[FALL_ID[m.fall]].what] : m.turns > 3 ? [t("Count them. We did, twice."), t("There is a world up there, and somebody has been.")] : [t("Up, round, round again, and down where they started."), t("All that way, to land on the same cross.")];
        await g.replay.play({
            focus: r.a,
            reel: { event: this.info.id, score: 1 + (m.fall ? 2.7 : m.turns * 0.7) },
            title: `${t(this.info.name)} · ${this.captionName(r.c)}${m.fall ? "" : `, ${quiet(ROUND[Math.min(m.turns, ROUND.length - 1)])}`}`,
            sub: g.commentary.pick(lines),
            air: true,
            from: Math.max(0, m.from - 0.5),
            to: m.to,
            only: m.label,
            frame: (mode) => {
                for (let i = 0; i < this._beds.length; i++) this._press(i);
                // (their own bed is always somewhere in the picture on the way down: it is where the story ends)
                r.a.worldPos("hips", at);
                const y = clamp(at.y, BED_Y + 0.8, 10);
                const x = r.x + (m.fall === "nextDoor" ? 0.55 : 0.75) * (at.x - r.x);
                if (mode === "lead") return { position: new Vector3(x + 3.6, BED_Y + 0.5, L.z + 5.4), target: new Vector3(x, y + 0.1, L.z), fov: 0.7 };
                if (mode === "close") return { position: new Vector3(x + 0.9, Math.max(BED_Y + 1.2, y + 0.35), L.z + (m.fall === "nextDoor" ? 7.6 : 5.6)), target: new Vector3(x, y, L.z), fov: 0.62 };
                return { position: new Vector3(x + 1.6, 2.7, L.z + 9.5), target: new Vector3(x, lerp(2.2, y, 0.8), L.z), fov: 0.7 };
            },
        });
    }

    /** Whoever won it, still going up and down. */
    private async _celebrate(): Promise<void> {
        const g = this.game;
        const table = this._table();
        const mine = this._mine.slice().sort((a, b) => b.best - a.best)[0];
        const place = mine ? table.findIndex((x) => x.c === mine.c) + 1 : 9;
        const r = (mine && place <= 3 ? mine : this._riders.find((x) => x.c === table[0].c)) ?? mine ?? this._riders[0];
        g.hud.clear();
        g.hud.badge(this.info, t("Final"));
        for (const o of this._riders) {
            this._stand(o);
            o.a.play(o === r ? (place === 1 || r !== mine ? (r.c.appearance.party ?? CELEBRATIONS[0]) : "wave") : o.c.isPlayer && place > 4 ? DISAPPOINTMENTS[0] : "clap", { fade: 0, time: chance() });
            o.a.setExpression(o === r ? "joy" : "happy");
        }
        g.cam.shot({ position: new Vector3(r.x + 1.3, 2.3, L.z + 4.7), target: new Vector3(r.x, BED_Y + 0.95, L.z), fov: 0.62 }, true);
        g.cam.shot({ position: new Vector3(r.x - 0.7, 2.2, L.z + 4.2), target: new Vector3(r.x, BED_Y + 1, L.z), fov: 0.6 });
        g.stadium.drawScreensList(t("{name} RESULTS", { name: this.info.name }), table.slice(0, 8).map((x) => ({ name: x.c.name, value: x.score.toFixed(1), color: x.c.isPlayer ? TONE.great : undefined })));
        if (place === 1) {
            g.audio.cheer(1.1, 3);
            g.audio.fanfare("short");
            g.cameraFlashes(40, 1.6);
        }
        await this.wait(2.6);
    }
}
export { AIR };
