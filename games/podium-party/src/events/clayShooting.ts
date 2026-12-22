import { chance } from "../core/chance";
import type { Controls, Seat } from "../core/input";
import { Quaternion, TransformNode, Vector3, type Mesh } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import type { Athlete } from "../characters/athlete";
import { CELEBRATIONS, DISAPPOINTMENTS, type ClipName } from "../anim/clips";
import { BLOOPERS, type BlooperId } from "../game/bloopers";
import type { Game } from "../game/game";
import { slipAt } from "../game/hands";
import type { Competitor, EventInfo } from "../game/types";
import { loud, shown, t, tr } from "../text/t";
import { ScoreSheet, Sights } from "../ui/clays";
import { h } from "../ui/dom";
import { SEAT_LOOK, TONE, seatTag } from "../ui/tone";
import { APART, AWAY, FACE, GRIP, HALF, Target, armYaw, bearing, buildArm, buildGun, buildStands, buildTrap, put, road } from "../world/clays";
import { buildDuck } from "../world/halftime";
import { SportEvent, clamp, lerp, noise, type Tagged } from "./base";
import { LONG, Marksman, PARTS, PLAN, RING, Range, Shooter, across, flying, heading, programme, type Aim, type Fall, type Part, type Shot } from "./clays";

/**
 * Clay shooting. Everybody at once, at the same clays: say when, swing a ring in front of it, one press. The
 * sooner the better; two with one shot is better still; and the gold ones are for whoever is quickest
 * (events/clays.ts has the rules of it).
 */
/** Stands in the row: whoever is playing is in the middle of it. */
const rowFor = (players: number) => (players % 2 ? 3 : 4);
/** Standing about between times, facing back up the range to the cameras. */
const BACK = FACE + Math.PI + 0.15;
const FALL_ID: Record<Fall, BlooperId> = { both: "bothBarrels", duck: "rubberDuck", delivery: "handDelivered", round: "allTheWayRound" };
const PER_ROW = 4;
/** One on the sheet for every clay of this part, gold ones apart. */
const COUNT: Record<Part, number> = { singles: PLAN.singles, pairs: PLAN.pairs * 2, flurry: PLAN.flurry };
const FROM: Record<Part, number> = { singles: 0, pairs: PLAN.singles, flurry: PLAN.singles + 2 * PLAN.pairs };

interface Gunner {
    c: Competitor;
    a: Athlete;
    seat: Seat | 0;
    ctl: Controls | null;
    x: number;
    /** Whose road the clays go along: the players have one each, and everybody else watches the first. */
    row: number;
    s: Shooter;
    brain: Marksman | null;
    sights: Sights | null;
    sheet: ScoreSheet | null;
    gun: Mesh;
    duck: TransformNode;
    /** What is in the air for them, by clay. */
    air: Map<number, Target>;
    pool: Target[];
    /** The gun on its way to the shoulder (0..1), the kick, and where it is pointing. */
    up: number;
    kick: number;
    aim: Vector3;
    /** What is left to happen in a fall. */
    step: number;
    /** Seconds left of keeping out of somebody else's way. */
    low: number;
    clip: string;
    crate: Target | null;
}

/** The best (or the worst) thing anybody playing did in a part. */
interface Moment {
    r: Gunner;
    from: number;
    to: number;
    label: string;
    fall: Fall | null;
    worth: number;
    /** Where in the sky it was, and how high. */
    x: number;
    y: number;
    title: string;
}

export class ClayShooting extends SportEvent {
    private readonly _shooters: Gunner[] = [];
    private readonly _others: { c: Competitor; score: number }[] = [];
    private readonly _set: Mesh[] = [];
    private _arms: TransformNode[] = [];
    private readonly _swing = [9, 9];
    private _golden!: Target;
    private _goldId = -1;
    private _glint = 0;
    private _range = new Range([]);
    private _phase: "pre" | "go" | "post" = "pre";
    private _part: Part = "singles";
    private _layer: HTMLElement | null = null;
    private _best: Moment | null = null;
    private _oops: Moment | null = null;
    private _shown = 0;
    private _pan = 0;
    private _stands!: Mesh;
    private _facing = false;
    private _said = 0;
    private readonly _tags: Tagged[] = [];
    private readonly _v = new Vector3();

    constructor(game: Game, info: EventInfo, field: Competitor[]) {
        super(game, info, field);
    }

    public override get together(): boolean {
        return true;
    }

    private get _mine(): Gunner[] {
        return this._shooters.filter((r) => r.c.isPlayer);
    }

    private get _rows(): number {
        return Math.max(1, this._mine.length);
    }

    private _tag(c: Competitor): string {
        return this.game.party && c.playerIndex ? `${seatTag(c.playerIndex)} ` : "";
    }

    /** Somewhere along somebody's road through the sky. */
    private _at(x: number, row: number, out = new Vector3()): Vector3 {
        return road(x, row, this._rows, out);
    }

    // ------------------------------------------------------------------ who, and where
    protected setup(): void {
        const g = this.game;
        const players = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        const rest = this.field.filter((c) => !c.isPlayer).sort((a, b) => Number(!!b.tourOpponent) - Number(!!a.tourOpponent) || b.skill - a.skill);
        const here = rest.splice(0, Math.max(0, rowFor(players.length) - players.length));
        const row: Competitor[] = [];
        const left = Math.floor(here.length / 2);
        row.push(...here.slice(0, left), ...players, ...here.slice(left));
        for (const c of rest) this._others.push({ c, score: this._simulate(c) });
        const n = row.length;
        const xs = row.map((_, i) => (i - (n - 1) / 2) * APART);
        // (somebody on their own is in the middle of the picture, wherever that is in the row)
        const mid = players.length ? xs.filter((_, i) => row[i].isPlayer).reduce((s, x) => s + x, 0) / players.length : 0;
        const tints = row.map((c, i) => this._tint(c, i));
        this._layer = h("div", { class: "clay-rings" });
        this._golden = new Target(g.scene, PALETTE.gold, 1.45);
        row.forEach((c, i) => {
            const seat = c.isPlayer ? (g.party ? (c.playerIndex ?? 1) : 0) : 0;
            const a = this.ath(c);
            const ctl = c.isPlayer ? g.controls(c) : null;
            const sights = c.isPlayer ? new Sights(seat) : null;
            if (sights) this._layer!.append(sights.el);
            const gun = buildGun(g.scene, tints[i]);
            g.renderer.addShadowCaster(gun);
            const duck = buildDuck(g.scene);
            duck.scaling.setAll(1.55);
            duck.position.y = -30;
            const p = players.indexOf(c);
            const r: Gunner = {
                c, a, seat, ctl, x: xs[i] - mid, row: p < 0 ? 0 : players.length - 1 - p, s: new Shooter(), brain: null, sights, sheet: null, gun, duck, air: new Map(),
                pool: c.isPlayer ? Array.from({ length: PER_ROW + 1 }, () => new Target(g.scene, seat ? SEAT_LOOK[seat].color : PALETTE.tangerine)) : [],
                up: 0, kick: 0, aim: new Vector3(0, 0.3, -1), step: 0, low: 0, clip: "", crate: null,
            };
            r.brain = r.ctl && !r.ctl.bot ? null : r.ctl ? this._bot(r) : this._rival(c);
            this._shooters.push(r);
            if (seat) this._tags.push({ seat, at: new Vector3() });
            a.setVisible(true);
            a.setBib(String(i + 1));
        });
        const stands = buildStands(g.scene, xs.map((x) => x - mid), tints);
        this._set.push(stands);
        this._stands = stands;
        for (const s of [-1, 1] as const) {
            this._set.push(buildTrap(g.scene, s));
            this._arms.push(buildArm(g.scene, s));
        }
        for (const m of this._set) g.renderer.addShadowCaster(m);
        for (const o of rest) this.ath(o).setVisible(false);
        for (const r of this._shooters) this._stand(r);
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, loud(this.info.name), t("FINAL"), this.info.color);
        g.stadium.crowd.excitement = 0.3;
    }

    private _tint(c: Competitor, i: number): string {
        if (c.isPlayer) return this.game.party ? SEAT_LOOK[c.playerIndex ?? 1].color : PALETTE.vermilion;
        const free = [PALETTE.teal, PALETTE.cobalt, PALETTE.plum, PALETTE.olive];
        return free[i % free.length];
    }

    /** At their stand, with the gun leaning on the post. */
    private _stand(r: Gunner): void {
        const { a } = r;
        a.pivot = null;
        a.tumble = a.bank = 0;
        a.hold = null;
        a.anim.clearOverlays();
        a.teleport(put(r.x, 0.11, 0), BACK);
        a.play("ready", { fade: 0, time: chance() * 2 });
        a.setExpression("determined");
        r.clip = "";
        r.up = r.kick = 0;
        this._lean(r);
    }

    private _lean(r: Gunner): void {
        put(r.x + 0.5, 0.5, -0.8, r.gun.position);
        Quaternion.RotationYawPitchRollToRef(BACK + 0.25, -1.38, 0, r.gun.rotationQuaternion!);
    }

    /** Somebody who has done this before. Persona and level both show: quicker off the mark, and nearer the middle. */
    private _rival(c: Competitor, far = false): Marksman {
        const spread = clamp(0.62 - 0.605 * c.skill, 0.012, 0.45);
        const quick = clamp(0.78 - 0.55 * c.skill, 0.2, 0.7);
        const dare = clamp(-0.1 + 0.9 * c.skill, 0, 0.9);
        const greed = clamp(0.05 + 0.5 * c.skill, 0, 0.6) * (far ? 0.4 : 1);
        return new Marksman(() => noise() * spread, () => quick + Math.abs(noise()) * 0.12, () => chance() < dare, () => chance() < greed);
    }

    private _bot(r: Gunner): Marksman {
        const id = `${r.c.playerIndex ?? 1}`;
        return new Marksman((what) => slipAt(`${id}:${this._part}:${this._range.pull}:${what}`, 1), (what) => 0.2 + Math.abs(slipAt(`${id}:${this._part}:${this._range.pull}:${what}`, 1)), () => true, () => true);
    }

    private _simulate(c: Competitor): number {
        const s = new Shooter();
        const brain = this._rival(c, true);
        for (const part of PARTS) {
            const range = new Range(programme(part, chance), FROM[part]);
            for (let i = 0; i < 60 * 60 && range.phase !== "over"; i++) {
                for (const e of range.step(1 / 60)) {
                    if (e.kind === "call") s.call();
                    else if (e.kind === "throw") s.thrown(e.clay);
                    else if (e.kind === "gone") s.gone(e.clay);
                }
                s.step(1 / 60, range, brain.aim(s, range, 1 / 60));
                if (part !== "flurry" && !range.clays.some((k) => s.up(k))) range.clear();
            }
        }
        return s.points;
    }

    public dispose(): void {
        const g = this.game;
        for (const m of [...this._set, ...this._shooters.map((r) => r.gun)]) {
            g.renderer.removeShadowCaster(m);
            m.dispose();
        }
        for (const a of this._arms) a.dispose(false, false);
        this._golden.dispose();
        for (const r of this._shooters) {
            for (const p of r.pool) p.dispose();
            r.duck.dispose(false, false);
            r.a.hold = null;
            r.a.anim.clearOverlays();
            g.hud.custom(`clays${r.seat}`, null);
        }
        g.hud.custom("rings", null);
    }

    // ------------------------------------------------------------------ script
    protected async script(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        g.cam.shot({ position: put(-3.6, 1.7, 5.6), target: put(0.3, 1.5, 0), fov: 0.7 }, true);
        hud.badge(this.info, t("Final"));
        await this.showIntro();
        await this._introductions();
        for (const part of PARTS) await this._shoot(part);
        this._phase = "post";
        this._stats();
        await this._celebrate();
        const best = Math.max(...this._mine.map((r) => r.s.points));
        const top = [0, 0, 0, 0, 0];
        if (g.party) for (const r of this._mine) if (r.s.points === best) top[r.c.playerIndex ?? 1] = 1;
        this.calls = { right: top, why: t("the best score") };
        this.finish([...this._shooters.map((r) => ({ competitor: r.c, value: r.s.points, note: r.c.isPlayer ? `${r.s.broken}/${r.s.sheet.length}` : undefined })), ...this._others.map((o) => ({ competitor: o.c, value: o.score }))]);
    }

    private async _introductions(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        if (g.brisk === "all") return;
        let skip = false;
        hud.skip();
        if (this._others.length) {
            g.commentary.say(g.commentary.pick([t("The others have been already. This is what there is to beat."), t("The early ones are down, dressed and pretending not to look at the board.")]), 3, 3);
            hud.leaderboard(t("SCORE"), this._others.slice().sort((a, b) => b.score - a.score).map((o) => ({ flag: this.flag(o.c), name: o.c.name, value: String(o.score), me: false })));
        }
        for (const r of this._shooters) {
            if (skip) break;
            g.cam.shot({ position: put(r.x + 1.5, 1.5, 3.5), target: put(r.x + 0.1, 1.05, 0), fov: 0.56 });
            r.a.play(r.c.isPlayer || chance() < 0.5 ? "wave" : "celebrateFlex", { fade: 0.3 });
            r.a.lookAt(g.cam.position.clone());
            hud.lowerThird(String(this._shooters.indexOf(r) + 1), this.flag(r.c), r.c.name, this.introNote(r.c), this.seatOf(r.c));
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
        for (const r of this._shooters) r.a.lookAt(null);
    }

    private async _shoot(part: Part): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        const first = part === "singles";
        this._part = part;
        this._best = this._oops = null;
        this._range = new Range(programme(part, chance), FROM[part], first ? 1 : 0.8);
        hud.hideLeaderboard();
        for (const r of this._shooters) {
            r.a.anim.clearOverlays();
            r.a.setExpression("determined");
            r.clip = "";
            r.s.run = first ? 0 : r.s.run;
        }
        this._cut(!first);
        const slim = this._mine.length > 1;
        for (const r of this._mine) {
            if (!r.sheet) r.sheet = new ScoreSheet(r.seat, slim ? g.columnX(r.c) : 0, slim);
            r.sheet.part(part, FROM[part], COUNT[part]);
            r.sheet.score(r.s.points);
            hud.custom(`clays${r.seat}`, r.sheet.el);
        }
        if (g.brisk !== "all") {
            const what = { singles: [t("Singles"), t("The sooner you hit it, the more it is worth")], pairs: [t("Pairs"), t("They cross in the middle. One shot can have both")], flurry: [t("The flurry"), t("They do not stop")] }[part];
            hud.slate(what[0], what[1], first ? 1700 : 1900);
        }
        g.audio.beep(false);
        g.audio.setCrowd(0.28);
        await this.wait(first ? 1.2 : 1.5);
        if (first) this._prompts();
        hud.custom("rings", this._layer);
        g.replay.begin(this._shooters.map((r) => r.a), [...this._shooters.flatMap((r) => [r.gun, r.duck, ...r.pool.flatMap((p) => p.nodes)]), ...this._golden.nodes, ...this._arms, this._stands]);
        this._phase = "go";
        for (const r of this._mine) r.ctl?.loosen();
        await this.until(() => this._range.phase === "over" && this._shooters.every((r) => !r.s.fallen));
        await this.wait(0.35);
        this._phase = "post";
        hud.custom("rings", null);
        hud.hidePrompt();
        for (const r of this._mine) hud.hideSeatPrompt(r.seat || 1);
        hud.touch(null);
        for (const r of this._mine) hud.custom(`clays${r.seat}`, null);
        for (const r of this._shooters) {
            for (const p of r.air.values()) p.hide();
            r.air.clear();
            r.duck.position.y = -30;
            this._stand(r);
        }
        this._golden.hide();
        await this._replay(part);
        if (part === "flurry") return;
        this._board();
        g.cam.shot({ position: put(3.4, 2, 5.8), target: put(0.2, 1.2, 0), fov: 0.66 }, true);
        await this.wait(1.7);
    }

    /** What to press, until they have got the hang of it. */
    private _prompts(): void {
        const g = this.game;
        if (this._mine.length > 1) for (const r of this._mine) g.hud.seatPrompt(r.seat || 1, ["left", "right", "action"], tr("Swing, then fire"));
        else if (this._mine[0]) this.promptFor(this._mine[0].c, ["left", "right", "action"], tr("Swing your ring in front of the clay, and press once as it flies in"));
        g.hud.touch(["l", "r", "a"], t("FIRE"));
    }

    /** Player 1's shooting, in numbers. */
    private _stats(): void {
        const r = this._mine.find((x) => this.isP1(x.c));
        if (!r) return;
        Object.assign(this.stats, { broken: r.s.broken, twos: r.s.twos, golds: r.s.golds, streak: r.s.streak });
    }

    private _table(): { c: Competitor; score: number }[] {
        return [...this._others, ...this._shooters.map((r) => ({ c: r.c, score: r.s.points }))].sort((a, b) => b.score - a.score);
    }

    /** Everybody on the range, best first. */
    private _going(): { c: Competitor; score: number }[] {
        return this._shooters.map((r) => ({ c: r.c, score: r.s.points })).sort((a, b) => b.score - a.score);
    }

    private _board(): void {
        // (only whoever is out here: the others have finished, and it would not be a fair comparison yet)
        this.game.hud.leaderboard(t("SO FAR"), this._going().map((x) => ({ flag: this.flag(x.c), name: x.c.name, value: String(x.score), me: x.c.isPlayer, seat: this.seatOf(x.c) })));
    }

    // ------------------------------------------------------------------ every frame
    protected tick(dt: number): void {
        const g = this.game;
        for (const r of this._shooters) for (const p of r.pool) p.update(dt);
        this._golden.update(dt);
        this._swing[0] += dt;
        this._swing[1] += dt;
        this._arms.forEach((a, i) => (a.rotation.y = armYaw(i ? 1 : -1, 2.4 * Math.max(0, 1 - this._swing[i] / 0.5) ** 2)));
        if (this._phase === "go") this._play(dt);
        for (const r of this._shooters) this._pose(r, dt);
        const alone = this._mine.length === 1 ? this._mine[0].s : null;
        if (this._phase === "go" && alone && this._facing !== (!!alone.fallen && alone.down < LONG[alone.fallen] - 0.3)) this._cut(true);
        if (this._phase === "go") {
            const run = Math.max(0, ...this._mine.map((r) => r.s.run));
            g.stadium.crowd.excitement = clamp(0.3 + run * 0.06, 0, 1);
        }
    }

    private _play(dt: number): void {
        const g = this.game;
        const range = this._range;
        for (const e of range.step(dt)) {
            if (e.kind === "call") {
                g.audio.shout(0.3);
                if (this._mine.length === 1 && this._part !== "flurry") g.hud.popup(t("Pull!"), 50, 20, TONE.info);
                for (const r of this._shooters) {
                    if (r.duck.position.y < 1) r.duck.position.y = -30;
                    this._tell(r, r.s.call());
                }
                if (range.pull === 2) {
                    for (const r of this._mine) {
                        this._mine.length > 1 ? g.hud.hideSeatPrompt(r.seat || 1) : g.hud.hidePrompt();
                        r.sheet?.settle();
                    }
                }
                for (const r of this._mine) void g.introduceShowtime(r.c);
                // (the big screen is right in front of them: it may as well say how they are doing)
                g.stadium.drawScreensList(t("SO FAR"), this._going().map((x) => ({ name: x.c.name, value: String(x.score), color: x.c.isPlayer ? (this._mine.length < 2 ? TONE.great : x.c.playerIndex === 2 ? "#86a9ff" : SEAT_LOOK[x.c.playerIndex ?? 1].color) : undefined })));
            } else if (e.kind === "throw") {
                this._swing[e.clay.from < 0 ? 0 : 1] = 0;
                g.audio.whoosh(e.clay.gold ? 1.5 : 1.1, 0.3);
                g.audio.thud(0.22);
                for (const r of this._shooters) r.s.thrown(e.clay);
                if (e.clay.gold) {
                    this._goldId = e.clay.id;
                    this._golden.hide();
                    g.audio.blip(1.6);
                    if (!(this._said & 1)) {
                        this._said |= 1;
                        g.hud.popup(this.game.party ? t("Gold! Five, for whoever is first") : t("Gold! Five, if you are first"), 50, 30, TONE.great);
                    }
                }
            } else if (e.kind === "gone") {
                for (const r of this._shooters) {
                    if (e.clay.gold) continue;
                    const had = !r.s.up(e.clay) && r.s.sheet[e.clay.n] !== null;
                    r.s.gone(e.clay);
                    if (!had && r.c.isPlayer) r.sheet?.tick(e.clay.n, 0);
                    r.air.get(e.clay.id)?.hide();
                    r.air.delete(e.clay.id);
                }
                if (e.clay.gold) this._golden.hide();
                g.audio.thud(0.12);
            }
        }
        for (const r of this._shooters) {
            const aim = r.brain ? r.brain.aim(r.s, range, dt) : this._hands(r);
            this._tell(r, r.s.step(dt, range, aim, this._window(r)));
        }
        // nobody has any more use for these: get on with it
        if (this._part !== "flurry" && range.phase === "fly" && range.clays.every((c) => c.t >= 0)) {
            const idle = (r: Gunner) => !range.clays.some((c) => r.s.up(c)) || (!r.c.isPlayer && !r.s.shells);
            if (this._shooters.every(idle)) {
                for (const r of this._shooters) for (const c of range.clays) if (r.s.up(c)) r.s.gone(c);
                range.clear();
            }
        }
        this._fly(dt);
    }

    private _window(r: Gunner): number {
        return r.c.isPlayer ? this.game.hype.windowFor(r.c) : this.game.wet ? 0.92 : 1;
    }

    private _hands(r: Gunner): Aim {
        const c = r.ctl!;
        // (which way is along depends on whether the television is the right way round)
        const way = this.game.house.mirror ? -1 : 1;
        return { way: way * clamp(Number(c.down("right")) - Number(c.down("left")) + c.stick.x, -1, 1), press: c.pressed("action"), lag: this.game.lag };
    }

    /** Whatever is in the air, where it is. */
    private _fly(dt: number): void {
        const g = this.game;
        for (const c of this._range.clays) {
            if (!flying(c)) continue;
            const x = across(c);
            const bank = -Math.sign(heading(c)) * 0.32 + c.from * x * 0.12;
            if (c.gold) {
                if (c.id !== this._goldId) continue;
                this._at(x, (this._rows - 1) / 2, this._v);
                this._golden.fly(this._v, bank, c.t);
                if ((this._glint -= dt) < 0) {
                    this._glint = 0.07;
                    g.fx.burst("sparkle", this._v, 2, 0.12, 0.35);
                }
                continue;
            }
            for (const r of this._mine) {
                if (!r.s.up(c)) continue;
                let p = r.air.get(c.id);
                if (!p) {
                    const used = new Set(r.air.values());
                    p = r.pool.find((o) => !used.has(o) && !o.busy && o !== r.crate) ?? r.pool.find((o) => !used.has(o));
                    if (!p) continue;
                    r.air.set(c.id, p);
                }
                this._at(x, r.row, this._v);
                // (two that cross go one over the other)
                this._v.y += c.from * 0.09;
                p.fly(this._v, bank, c.t);
            }
        }
    }

    // ------------------------------------------------------------------ what came of it
    private _tell(r: Gunner, shots: Shot[]): void {
        const g = this.game;
        const you = r.c.isPlayer;
        for (const e of shots) {
            if (e.kind === "fall") {
                this._fall(r, e.fall);
                continue;
            }
            const p = g.toScreen(this._at(r.s.x, r.row, this._v));
            const x = clamp(p.x, 12, 88);
            const y = clamp(p.y - (this._mine.length > 1 ? 6 : 10), 12, 70);
            if (e.kind === "click") {
                if (you) {
                    g.audio.tock(1.8, 0.12);
                    r.sights?.kick("click");
                    g.hud.popup(t("Empty"), x, y, TONE.muted);
                }
                continue;
            }
            r.kick = 1;
            this._bang(r);
            if (e.kind === "miss") {
                if (!you) continue;
                r.sights?.kick("miss");
                const cm = Math.round(Math.abs(e.off) * HALF * 100);
                const says = e.clay ? (cm > 250 ? t("Nowhere near") : t(e.off > 0 ? "{n} cm in front" : "{n} cm behind", { n: cm })) : t("Nothing there");
                g.hud.popup(says, x, y, TONE.warn);
                this.logDecision(r.c, `Miss: ${says}`, "");
                g.hype.add(-0.08, r.c);
                continue;
            }
            this._hit(r, e, x, y);
        }
    }

    /** The noise, and the smoke. */
    private _bang(r: Gunner, big = 1): void {
        const g = this.game;
        g.audio.pop(r.c.isPlayer ? 0.8 * big : 0.18);
        const at = Vector3.TransformCoordinates(GRIP.muzzle, r.gun.computeWorldMatrix(true));
        g.fx.burst("smoke", at, Math.round(4 * big), 0.05, 0.9 * big);
        if (r.c.isPlayer) g.buzz("step", r.c);
    }

    private _hit(r: Gunner, e: Extract<Shot, { kind: "hit" }>, x: number, y: number): void {
        const g = this.game;
        const you = r.c.isPlayer;
        const gold = e.clays.find((c) => c.gold);
        for (const c of e.clays) {
            const v = put(heading(c) * HALF, 0.5, 0).subtractInPlace(put(0, 0, 0));
            this._at(across(c), c.gold ? (this._rows - 1) / 2 : r.row, this._v);
            if (c.gold) {
                this._golden.shatter(v, Math.random, 1.4);
                g.fx.burst("confetti", this._v, 26, 0.2, 0.5);
                g.audio.crack(1);
            } else if (you) {
                r.air.get(c.id)?.shatter(v, Math.random, e.dead ? 1.35 : 1);
                r.air.delete(c.id);
                r.sheet?.tick(c.n, r.s.sheet[c.n]);
                g.fx.burst("dust", this._v, e.dead ? 12 : 7, 0.12, e.dead ? 1.3 : 0.8);
                g.audio.crack(0.7);
            }
        }
        if (gold && !you) {
            for (const o of this._mine) if (o.s.up({ ...gold, taken: false })) g.hud.popup(t("{name} had it first", { name: this.short(r.c) }), this._mine.length > 1 ? g.shoutX(o.c) : 50, 30, TONE.muted);
            return;
        }
        if (!you) return;
        r.sheet?.score(r.s.points);
        r.sights?.kick("hit");
        const cm = Math.round(Math.abs(e.off) * HALF * 100);
        const how = e.dead ? t("Dead centre") : t(e.off > 0 ? "{n} cm in front" : "{n} cm behind", { n: cm });
        const short = this._mine.length > 1;
        this.logDecision(r.c, `Hit: ${how}`, `${e.points}`);
        const tone = gold || e.both || e.dead ? TONE.great : TONE.good;
        g.hud.popup(`+${e.points}${e.both ? `  ${t("Both!")}` : gold ? `  ${t("Gold")}` : short && !e.dead ? "" : `  ${shown(how)}`}`, x, y, tone);
        if (e.dead || gold || e.both) g.audio.perfect();
        g.impact(e.both || gold ? "medium" : "light", { stop: e.both && !short });
        this.credit(r.c, gold ? 0.8 : e.both ? 0.75 : 0.05 + 0.07 * e.points + (e.dead ? 0.08 : 0), e.dead ? "dead" : undefined);
        if (e.both || gold) {
            g.stadium.crowd.cheer(1, 0.3);
            g.audio.cheer(0.8, 1.6);
            g.buzz("good", r.c);
            const bit = gold ? 4 : 2;
            if (!(this._said & bit)) {
                this._said |= bit;
                const name = g.commentary.name(r.c);
                g.commentary.say(g.commentary.pick(gold ? [t("{name} has the gold one!", { name }), t("The gold one! That is the one they save for best.")] : [t("Two! With one shot!"), t("{name} has had both of them, and kept the change!", { name })]), 3, 2.4);
            }
        }
        const worth = (e.both ? 6 : 0) + (gold ? 5 : 0) + (e.dead ? 1 : 0) + e.points * 0.3 + r.s.run * 0.1;
        if (!this._best || worth > this._best.worth) {
            const now = g.replay.time;
            const label = e.both ? t("BOTH AT ONCE") : gold ? t("THE GOLD ONE") : loud(how);
            this._best = { r, from: now - 1.7, to: now + 0.9, label, fall: null, worth, x: across(e.clays[0]), y: this._at(across(e.clays[0]), gold ? (this._rows - 1) / 2 : r.row).y, title: e.both ? t("two with one") : gold ? t("the gold one") : t("dead centre") };
            g.replay.mark(label, { cam: "prop", slow: 0.22, hold: 1.5, core: 0.7 });
        }
    }

    // ------------------------------------------------------------------ and the other ways it can go
    /** Over their shoulders; or, when somebody on their own has got it wrong, from in front, where the face is. */
    private _cut(cut: boolean): void {
        const g = this.game;
        const r = this._mine[0];
        this._facing = this._mine.length === 1 && this._phase === "go" && !!r.s.fallen && r.s.down < LONG[r.s.fallen] - 0.3;
        if (!this._facing) return g.cam.follow(() => this._view(), cut, 3, 4);
        // (what comes down on them has to have somewhere to come down from, under the words)
        const above = r.s.fallen === "duck" || r.s.fallen === "delivery";
        const back = r.s.fallen === "both";
        g.cam.follow(() => ({ position: put(r.x - 1.1, 1.6, back ? -4.9 : above ? -4.4 : -4), target: put(r.x + 0.1, above ? 2.05 : back ? 1.45 : 1.6, back ? 0.9 : 0), fov: 0.74 }), cut, 3, 4);
    }

    private _fall(r: Gunner, fall: Fall): void {
        const g = this.game;
        r.step = 0;
        r.a.anim.clearOverlays();
        if (fall === "both") {
            this._bang(r, 2);
            r.a.hold = null;
        }
        if (fall === "duck") {
            r.kick = 1;
            this._bang(r);
        }
        if (fall === "delivery") {
            const used = new Set(r.air.values());
            r.crate = r.pool.find((o) => !used.has(o) && !o.busy) ?? null;
        }
        if (fall === "round") for (const o of this._shooters) if (o !== r && !o.s.fallen) o.low = 1.25;
        if (!r.c.isPlayer) return;
        const id = FALL_ID[fall];
        const early = Math.round(-Math.max(...this._range.clays.map((c) => c.t), -9) * 1000);
        const [what, sub] =
            fall === "both" ? [t("{n} ms between them", { n: Math.round(r.s.since * 1000) }), t("Leave a moment between one shot and the next")]
            : fall === "duck" ? [early < 1000 ? t("{n} ms early", { n: early }) : t("{n} s early", { n: (early / 1000).toFixed(1) }), t("Wait until there is something to shoot at")]
            : fall === "delivery" ? [t("Three missed"), t("Get in front of it, and let it fly into the ring")]
            : [t("Off the end of the sky"), t("It stops there. Swing back the other way")];
        this.mishap(id, r.c, { at: fall === "duck" ? 0.5 : 0.2, cam: "close", slow: 0.45, hold: 1.7, core: 1.1 });
        g.hud.stamp(`${this._tag(r.c)}${what}`, { sub, tone: TONE.bad, size: "md", ms: 1600 });
        g.hype.add(-0.4, r.c);
        g.buzz("crash", r.c);
        const now = g.replay.time;
        const rank = (f: Fall) => ["delivery", "duck", "round", "both"].indexOf(f);
        if (!this._oops || rank(fall) >= rank(this._oops.fall!)) this._oops = { r, from: now - 0.7, to: now + LONG[fall] + 0.1, label: loud(BLOOPERS[id].name), fall, worth: 0, x: 0, y: 1, title: "" };
    }

    private _clip(r: Gunner, clip: ClipName, fade = 0.12): void {
        if (r.clip === clip) return;
        r.clip = clip;
        r.a.play(clip, { fade, restart: true });
    }

    private _pose(r: Gunner, dt: number): void {
        const { a, s } = r;
        if (this._phase !== "go") return;
        r.kick = Math.max(0, r.kick - dt * 5);
        r.low = Math.max(0, r.low - dt);
        const base = put(r.x, 0.11, 0, this._v);
        if (s.fallen) return this._poseDown(r, base.clone(), dt);
        const busy = this._range.phase === "wait" || this._range.phase === "fly";
        r.up += ((busy ? 1 : 0.35) - r.up) * (1 - Math.exp(-dt * (busy ? 11 : 4)));
        a.position.copyFrom(base);
        const at = this._at(s.x, r.row, new Vector3());
        this._point(r, at, dt);
    }

    /** The gun looks at the ring, and the rest of them comes round after it. */
    private _point(r: Gunner, at: Vector3, dt: number): void {
        const { a } = r;
        const d = a.dims;
        const p = a.anim.params;
        const from = new Vector3(a.position.x, a.position.y + d.shoulderY, a.position.z);
        const want = bearing(at.subtract(from).normalize());
        r.aim.addInPlace(want.subtractInPlace(r.aim).scaleInPlace(1 - Math.exp(-dt * 26))).normalize();
        const off = Math.atan2(-r.aim.x, -r.aim.z);
        a.heading = FACE + off * 0.6;
        p.side = off * 0.4;
        p.amount = r.up;
        p.drive = r.kick;
        if (r.low > 0) {
            // somebody is swinging one of those about
            a.hold = null;
            this._clip(r, "duck", 0.08);
            put(r.x + 0.45, 0.16, -0.35, r.gun.position);
            Quaternion.RotationYawPitchRollToRef(FACE - 0.9, 0, 1.2, r.gun.rotationQuaternion!);
            return;
        }
        this._clip(r, "clayStance");
        this._carry(r, FACE + off, Math.asin(clamp(r.aim.y, -1, 1)), r.up, r.kick);
    }

    private readonly _grips = { L: new Vector3(), R: new Vector3() };

    /** In the hands: `yaw` and `rise` are where it points when it is all the way up. */
    private _carry(r: Gunner, yaw: number, rise: number, up: number, kick: number): void {
        const { a, gun } = r;
        const d = a.dims;
        const pitch = lerp(0.62, rise, up) + 0.16 * kick;
        Quaternion.RotationYawPitchRollToRef(yaw + 0.5 * (1 - up), -pitch, 0, gun.rotationQuaternion!);
        // the butt goes in the shoulder, on the right, clear of the ear
        const right = new Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
        const dir = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        gun.position.set(a.position.x, a.position.y + d.shoulderY * lerp(0.74, 0.98, up), a.position.z);
        gun.position.addInPlace(right.scale(d.shoulderX * 1.25)).addInPlace(dir.scale(lerp(0.3, 0.46, up) - 0.1 * kick));
        const m = gun.computeWorldMatrix(true);
        a.hold ??= { L: new Vector3(), R: new Vector3(), weight: 1 };
        Vector3.TransformCoordinatesToRef(GRIP.front, m, this._grips.L);
        Vector3.TransformCoordinatesToRef(GRIP.back, m, this._grips.R);
        a.hold.L!.copyFrom(this._grips.L);
        a.hold.R!.copyFrom(this._grips.R);
    }

    private _poseDown(r: Gunner, base: Vector3, dt: number): void {
        const g = this.game;
        const { a, s, gun, duck } = r;
        const u = s.down;
        const loud = r.c.isPlayer ? 1 : 0.3;
        const p = a.anim.params;
        const passed = (n: number, at: number) => r.step === n && u >= at && ((r.step = n + 1), true);
        r.kick = Math.max(0, r.kick - dt * 5);
        const head = () => base.y + a.dims.height;
        if (s.fallen === "both") {
            // backwards, sitting, and the gun goes up on its own
            if (passed(0, 0)) {
                a.setExpression("shock", 1.3, "wince");
                a.heading = FACE;
            }
            if (passed(1, 0.34)) {
                g.audio.thud(0.7 * loud);
                g.fx.burst("dust", put(r.x, 0.1, 1.35), 10, 0.3, 1);
            }
            const back = u < 1.4 ? 1.75 * (1 - Math.exp(-u * 5.5)) : lerp(1.75, 0, clamp((u - 1.45) / 0.5, 0, 1));
            const hop = u < 0.34 ? 1.3 * (u / 0.34) * (1 - u / 0.34) : u > 1.45 ? 0.8 * Math.sin(Math.PI * clamp((u - 1.45) / 0.5, 0, 1)) : 0;
            put(r.x, (back > 0.75 ? 0.02 : base.y) + hop, back, a.position);
            this._clip(r, u < 1.45 ? "sitDown" : "ready", 0.1);
            const v = clamp(u / 1.95, 0, 1);
            put(r.x + 0.25, base.y + 0.75 + 11 * v * (1 - v), -0.2 * v, gun.position);
            Quaternion.RotationYawPitchRollToRef(FACE, -0.6 - v * Math.PI * 6, 0.2, gun.rotationQuaternion!);
            r.up = 0;
            return;
        }
        if (s.fallen === "round") {
            // the feet follow the gun, twice, and then the head does
            if (passed(0, 0)) a.setExpression("surprised", 1, "squint");
            const sign = Math.sign(r.aim.x) || 1;
            const v = clamp(u / 1.35, 0, 1);
            const turn = (1 - (1 - v) ** 2) * Math.PI * 4;
            a.position.copyFrom(base);
            a.heading = FACE - sign * turn;
            if (passed(1, 1.2)) g.audio.comic("birds");
            this._clip(r, u < 1.05 ? "clayStance" : "dizzy", 0.2);
            p.amount = 1;
            p.side = p.drive = 0;
            this._carry(r, a.heading, u < 1.05 ? 0.12 : -0.5, u < 1.05 ? 1 : 0.4, 0);
            return;
        }
        // whatever is coming down, on to the head
        a.position.copyFrom(base);
        a.heading = FACE;
        const lands = 0.5;
        if (passed(0, 0)) a.setExpression(s.fallen === "duck" ? "surprised" : "neutral");
        const top = head() - 0.04;
        if (s.fallen === "duck") {
            const fall = clamp(u / lands, 0, 1);
            if (passed(1, lands)) {
                g.audio.comic("bonk");
                g.audio.quack(loud);
                a.setExpression("squint", 1, "determined");
                a.squash(0.2);
                g.fx.burst("dust", put(r.x, top, 0), 6, 0.15, 0.8);
            }
            const sits = u - lands;
            if (sits < 0) put(r.x, lerp(top + 7, top, fall * fall), 0, duck.position);
            else if (sits < 0.75) put(r.x + 0.02 * Math.sin(sits * 17), top - 0.09 * Math.exp(-sits * 6) * Math.abs(Math.cos(sits * 12)), 0, duck.position);
            else {
                // and off, to stand in the grass and look at them
                const v = clamp((sits - 0.75) / 0.42, 0, 1);
                put(r.x - 0.62 * v, lerp(top, 0.1, v * v) + 0.5 * v * (1 - v), 0.62 * v, duck.position);
            }
            duck.rotation.set(0, FACE + (sits > 0.75 ? 2.6 * clamp((sits - 0.75) / 0.42, 0, 1) : 0.25), sits < 0 ? u * 5 : 0.12 * Math.sin(Math.max(0, sits) * 9) * Math.exp(-Math.max(0, sits) * 2));
        } else if (r.crate || !r.c.isPlayer) {
            const v = clamp(u / lands, 0, 1);
            if (r.crate && u < lands) {
                const from = this._at(-1, 0);
                r.crate.fly(new Vector3(lerp(from.x, base.x, v), lerp(from.y, top + 0.08, v) + 7 * v * (1 - v), lerp(from.z, base.z, v)), 0.2, u);
            }
            if (passed(1, lands)) {
                r.crate?.shatter(put(0, 1, 1.5).subtractInPlace(put(0, 0, 0)), Math.random, 0.75);
                g.audio.crack(0.8 * loud);
                g.audio.comic("bonk");
                a.setExpression("squint", 0.9, "determined");
                a.squash(0.18);
                g.fx.burst("dust", put(r.x, top, 0), 9, 0.15, 0.9);
            }
        }
        const sq = u < lands ? 0 : Math.exp(-(u - lands) * 3.2);
        const hat = u >= lands && u < LONG[s.fallen!] - 0.2;
        this._clip(r, hat ? "clayHat" : "clayStance", 0.1);
        p.amount = hat ? sq : 0.5;
        p.side = 0;
        p.drive = r.kick;
        r.up = 0.35;
        this._carry(r, FACE, 0.5, 0.3, r.kick);
        if (u + dt >= LONG[s.fallen!]) r.crate = null;
    }

    // ------------------------------------------------------------------ the picture
    public override tagged(): readonly Tagged[] {
        const g = this.game;
        if (this._phase !== "go") return [];
        const range = this._range;
        for (const r of this._mine) {
            const at = this._at(r.s.x, r.row, this._v);
            const p = g.toScreen(at);
            const w = this._window(r);
            put(r.s.x * HALF + RING.reach * w * HALF, at.y, -AWAY, at);
            const size = Math.abs(g.toScreen(at).x - p.x) * 2;
            const hot = range.clays.some((c) => r.s.up(c) && Math.abs(across(c) - r.s.x) <= RING.reach * w);
            r.sights!.put(p.x, p.y, size, r.s.shells, hot && r.s.shells > 0, !r.s.fallen);
        }
        this._mine.forEach((r, i) => this._tags[i]?.at.set(r.a.position.x, r.a.position.y + r.a.dims.height + 0.32, r.a.position.z));
        return this._mine.length > 1 ? this._tags : [];
    }

    private _view(): { position: Vector3; target: Vector3; fov: number } {
        const g = this.game;
        const mine = this._mine.length ? this._mine : this._shooters;
        const aspect = g.renderer.engine.getAspectRatio(g.renderer.camera);
        // it leans the way everybody is looking, and no further
        const x = mine.reduce((n, r) => n + r.s.x, 0) / mine.length;
        this._pan += (x - this._pan) * 0.03;
        const fov = 0.78;
        const need = (HALF + 0.9) / (Math.tan(fov / 2) * aspect);
        // (further back when there are several, so that all of them are in it)
        const back = Math.max(this._rows > 2 ? 6.6 : this._rows > 1 ? 5.8 : 4.6, need - AWAY);
        const high = this._rows > 2 ? 4.62 : this._rows > 1 ? 4.2 : 3.95;
        return { position: put(this._pan * 0.5, 2.35, back), target: put(this._pan * 1.1, high, -AWAY), fov };
    }

    private async _replay(part: Part): Promise<void> {
        const g = this.game;
        const m = this._oops ?? (this._best && this._best.worth > 5 && !(this._shown & 1) ? this._best : null);
        if (!m || !g.replay.hasTake || (m.fall && part !== "flurry" && this._shown & 2)) {
            g.replay.cancel();
            return;
        }
        this._shown |= m.fall ? 2 : 1;
        const { r } = m;
        const hips = new Vector3();
        const lines = m.fall ? [BLOOPERS[FALL_ID[m.fall]].what] : [t("There it is. And there it is not."), t("They will be finding bits of that in the long jump pit.")];
        const lens = 0.68;
        await g.replay.play({
            focus: r.a,
            reel: { event: this.info.id, score: 1 + (m.fall ? 2.6 : m.worth * 0.22) },
            title: `${t(this.info.name)} · ${this.captionName(r.c)}${m.fall ? "" : `, ${t(m.title)}`}`,
            sub: g.commentary.pick(lines),
            air: true,
            from: Math.max(0, m.from),
            to: m.to,
            only: m.label,
            frame: (mode) => {
                r.a.worldPos("hips", hips);
                hips.y = 1.25;
                if (m.fall) {
                    const far = m.fall === "both" ? 5 : 3.9;
                    // from in front of them, so that there is a face in it
                    if (mode === "close") return { position: put(r.x - 1.5, 1.5, 0.4 - far), target: hips.clone(), fov: 0.66 };
                    return { position: put(r.x + 2.6, 1.7, -far - 0.9), target: hips.clone(), fov: 0.66 };
                }
                // from the far side of the clay: it is in front, and whoever did it is behind
                if (mode === "prop") return { position: put(m.x * HALF - 0.5, m.y + 0.75, -AWAY - 3.3), target: put(lerp(m.x * HALF, r.x, 0.16), m.y - 1.3, 2 - AWAY), fov: lens };
                return { position: put(r.x + 1.5, 1.9, 2.9), target: put(lerp(r.x, m.x * HALF, 0.5), 2.3, -3), fov: 0.72 };
            },
        });
    }

    /** Whoever won it, with the gun put down. */
    private async _celebrate(): Promise<void> {
        const g = this.game;
        const table = this._table();
        const mine = this._mine.slice().sort((a, b) => b.s.points - a.s.points)[0];
        const place = mine ? table.findIndex((x) => x.c === mine.c) + 1 : 9;
        const r = (mine && place <= 3 ? mine : this._shooters.find((x) => x.c === table[0].c)) ?? mine ?? this._shooters[0];
        g.hud.clear();
        g.hud.badge(this.info, t("Final"));
        for (const o of this._shooters) {
            this._stand(o);
            o.a.play(o === r ? (place === 1 || r !== mine ? (r.c.appearance.party ?? CELEBRATIONS[0]) : "wave") : o.c.isPlayer && place > 4 ? DISAPPOINTMENTS[0] : "clap", { fade: 0, time: chance() });
            o.a.setExpression(o === r ? "joy" : "happy");
        }
        // (a little to one side, where the score does not cover the face)
        const over = this._mine.length === 1 && r === mine ? 0.85 : 0;
        g.cam.shot({ position: put(r.x + 1.3 + over, 1.6, 4.5), target: put(r.x + over, 1.05, 0), fov: 0.6 }, true);
        g.cam.shot({ position: put(r.x + 0.1 + over, 1.5, 4.1), target: put(r.x + over, 1.05, 0), fov: 0.58 });
        if (mine && this._mine.length === 1) g.hud.mark(String(mine.s.points), { name: this.short(mine.c), flag: this.flag(mine.c), tag: place === 1 ? t("The best there was") : t("{n} of {of} broken", { n: mine.s.broken, of: mine.s.sheet.length }), tone: place === 1 ? TONE.great : undefined, ms: 2600 });
        g.stadium.drawScreensList(t("{name} RESULTS", { name: this.info.name }), table.slice(0, 8).map((o) => ({ name: o.c.name, value: String(o.score), color: o.c.isPlayer ? TONE.great : undefined })));
        if (place === 1) {
            g.audio.cheer(1.1, 3);
            g.audio.fanfare("short");
            g.cameraFlashes(40, 1.6);
        }
        await this.wait(2.6);
    }
}
