import { slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { short } from "../ui/glyphs";
import { Vector3, type Mesh } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex } from "../world/geo";
import type { Athlete } from "../characters/athlete";
import { BLOOPERS, type BlooperId } from "../game/bloopers";
import type { Game } from "../game/game";
import { flagDataUrl, lastName } from "../game/nations";
import type { Competitor, EventInfo } from "../game/types";
import { POOL, poolLaneZ, type Pool } from "../world/pool";
import { GHOST_LANE, GhostFigure, introduce, type Course } from "./ghost";
import { markOf, Tracer } from "../game/ghosts";
import { SportEvent, clamp, difficultyFactor, noise, pureRacing, type Tagged } from "./base";
import { RacePace } from "../world/broadcast";
import { PALETTE } from "../engine/look";
import { TONE, seatTag } from "../ui/tone";
import { number } from "../ui/parts";
import { trait } from "../game/rivals";
import { crossing, strokeGrade, STROKE_EARLY, STROKE_LATE, STROKE_PERIOD as IDEAL } from "./timing";
import { loud, t, tr } from "../text/t";

/** Root (hips) x at which the outstretched hand touches the wall. */
const TOUCH_X = POOL.endX - 1.3;
const STROKE_GAIN = 0.41;
const DRAG = 0.19;
/**
 * Short course: a bulkhead across mid-pool makes the race two 25 m lengths with one turn. A
 * swimmer's x is the distance along the swim, unfolded; the world folds back at the bulkhead, so
 * the touch is at the start wall.
 */
const TURN_X = (POOL.startX + POOL.endX) / 2;
/** Hips-to-wall distance for the perfect flip, the flip's length, and where the flip ring opens. */
const FLIP_AT = 1.25;
const FLIP_T = 0.42;
const FLIP_RING = 3.2;
/** The flip's share spent rolling over (the rest: soles on the wall, then the legs drive off it). */
const ROLL = 0.65;
/** How deep the hips leave the wall, below their swimming depth. */
const STREAM_DEPTH = 0.38;
/** The last stretch without a breath: hold it and every stroke surges, while the air drains faster. */
const HOLD_ZONE = 10;
const SURGE = 1.1;
const SURGE_DRAIN = 1.3;
/** Seconds of head-to-head margin the booth will still quote in hundredths (see Commentary.margin). */
const MARGIN_CAP = 4;

/** 0..1, eased at both ends (clamped). */
function smooth01(x: number): number {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
}

function worldX(u: number): number {
    return u <= TURN_X ? u : 2 * TURN_X - u;
}

interface Swimmer {
    c: Competitor;
    a: Athlete;
    lane: number;
    x: number;
    v: number;
    phase: "block" | "dive" | "topple" | "glide" | "swim" | "bonk" | "flip" | "stream" | "done";
    t: number;
    reaction: number;
    falseStarts: number;
    time: number;
    o2: number;
    breathing: number;
    breathSide: number;
    breathPrompted: boolean;
    touchSide: number;
    lastStroke: number;
    lastSide: "left" | "right" | null;
    vTarget: number;
    strokePhase: number;
    celebrated: boolean;
    splashT: number;
    streak: number;
    gasped: boolean;
    strokeRate: number;
    catchBias: number;
    /** the turn: done yet, its quality 0..1, the speed carried in, the push-off speed */
    turned: boolean;
    turnQ: number;
    /** where the hips went into the flip */
    flipX: number;
    vCruise: number;
    vPush: number;
    /** holding the breath through the final stretch */
    surge: boolean;
    surgeCalled: boolean;
}

/** A length and back from memory: in, along, over the wall, away from it and home. */
function ghostSwim(): Course {
    let turnedAt = 0;
    const z = poolLaneZ(GHOST_LANE);
    return (a, d, at, dt) => {
        const x = POOL.startX + d;
        const deep = -a.dims.legLength - 0.14;
        const p = a.anim.params;
        a.groundY = null;
        const flight = clamp((x - POOL.startX + 0.45) / 4.6, 0, 1);
        if (d <= 0.02 || flight < 1) {
            turnedAt = 0;
            a.pivot = null;
            a.tumble = a.bank = 0;
            a.heading = Math.PI / 2;
            const u = d <= 0.02 ? 0 : flight;
            a.setGoggles(true);
            a.play("dive", { fade: 0 });
            p.amount = u;
            a.position.set(d <= 0.02 ? POOL.startX - 0.45 : x, 0.78 + (deep - 0.25 - 0.78) * u + Math.sin(u * Math.PI) * 0.7, z);
            return;
        }
        if (x < TURN_X - FLIP_AT) {
            a.position.set(x, deep - 0.25 * clamp((7.5 - d) / 3, 0, 1), z);
            if (d < 7) p.amount = 1;
            else {
                a.play("swim", { fade: 0.35 });
                p.phase += dt / IDEAL / 2;
                p.speed = 0.8;
            }
            return;
        }
        turnedAt ||= at;
        const u = (at - turnedAt) / FLIP_T;
        a.pivotHeight = a.dims.legLength;
        a.pivot ??= new Vector3();
        if (u < 1) {
            a.play(u < ROLL ? "flipTurn" : "wallPush", { fade: 0.09 });
            p.amount = u < ROLL ? smooth01(u / ROLL / 0.48) : smooth01((u - ROLL) / (1 - ROLL));
            a.tumble = smooth01(u / ROLL) * Math.PI;
            a.pivot.set(Math.min(worldX(x), TURN_X - 0.5), deep + a.dims.legLength - STREAM_DEPTH * smooth01(u), z);
            return;
        }
        a.tumble = 0;
        a.heading = -Math.PI / 2;
        if (x < TURN_X + 5) {
            a.bank = Math.PI * Math.exp(-(at - turnedAt - FLIP_T) * 6);
            p.amount = 1;
            a.pivot.set(worldX(x), deep + a.dims.legLength - STREAM_DEPTH * clamp((TURN_X + 5 - x) / 4, 0, 1), z);
            return;
        }
        a.bank = 0;
        a.pivot = null;
        a.play("swim", { fade: 0.25 });
        p.phase += dt / IDEAL / 2;
        p.speed = 0.8;
        a.position.set(worldX(x), deep, z);
    };
}

/** Each seat's stroke metronome has a note of its own. */
const TOCK = [1, 1, 0.84, 1.19, 0.7];

export class Swimming extends SportEvent {
    private _halfCalled = false;
    private readonly _swimmers: Swimmer[] = [];
    private _horn = -1;
    private _pace: RacePace | null = null;
    private readonly _tracer = new Tracer(TOUCH_X - POOL.startX);
    private _ghost: GhostFigure | null = null;
    private _state: "pre" | "marks" | "race" | "post" = "pre";
    private _finishOrder: Swimmer[] = [];
    private readonly _touches: Swimmer[] = [];
    private _slowDone = false;
    private _posT = 0;
    private _lastPlace = 0;
    /** Take times (seconds into the recorded race) of the moments the replay can be built around. */
    private _oops: { at: number; s: Swimmer; id: BlooperId } | null = null;
    private _touchAt: number | null = null;
    private _bulkhead: Mesh | null = null;
    /** The practice swimmer: while set, only they move (a rep of the turn and breakout). */
    private _drill: Swimmer | null = null;
    private _breakGood = false;

    constructor(game: Game, info: EventInfo, field: Competitor[]) {
        super(game, info, field);
    }

    public override get together(): boolean {
        return true;
    }

    private get pool(): Pool {
        return this.game.pool!;
    }

    private get _me(): Swimmer | undefined {
        return this._swimmers.find((s) => s.c.isPlayer);
    }

    private get _humans(): Swimmer[] {
        return this._swimmers.filter((s) => s.c.isPlayer);
    }

    private _tag(s: Swimmer): string {
        return this.game.party && s.c.playerIndex ? `${seatTag(s.c.playerIndex)} ` : "";
    }

    /** HUD slot for a human: centred in solo play, their own column in a party. */
    private _slot(s: Swimmer): { key: string; x: number } {
        if (!this.game.party) return { key: "", x: 50 };
        return { key: String(s.c.playerIndex ?? 1), x: this.game.columnX(s.c) };
    }

    protected setup(): void {
        for (const c of this.field) this.ath(c).setBib(null);
        const rec = this.game.save.record(this.info.id).value;
        const pb = this.game.party ? undefined : this.game.save.data.personalBests[this.info.id];
        const racing = !this.game.party && this.game.ghost?.event === this.info.id ? this.game.ghost : null;
        this._pace = new RacePace(
            this.game.scene,
            [
                { spec: { id: "record", label: t("Record pace"), value: rec.toFixed(2), at: 0, color: PALETTE.butter }, total: rec },
                ...(!racing && pb !== undefined && isFinite(pb) && pb > rec + 0.05 ? [{ spec: { id: "best", label: t("Your best"), value: pb.toFixed(2), at: 0, color: "#49c2b4" }, total: pb }] : []),
            ],
            { z0: poolLaneZ(1) - POOL.laneWidth / 2, z1: poolLaneZ(POOL.lanes) + POOL.laneWidth / 2, y: POOL.waterY + 0.06, tagScale: 0.9 },
            { startX: POOL.startX, length: POOL.length, tau: 0.9, react: 0.2, fold: POOL.length / 2 }
        );
        // side by side in seat order in the middle of the pool, the rest of the field around them
        const seats = [[4], [4, 5], [3, 4, 5], [3, 4, 5, 6]][this.game.players - 1];
        const lanes = [...seats, ...[4, 5, 3, 6, 2, 7, 1, 8].filter((l) => !seats.includes(l) && !(racing && l === GHOST_LANE))];
        const order = this.field.slice().sort((a, b) => (a.isPlayer !== b.isPlayer ? (a.isPlayer ? -1 : 1) : a.isPlayer ? (a.playerIndex ?? 1) - (b.playerIndex ?? 1) : b.skill - a.skill));
        const diff = difficultyFactor(this.game);
        order.forEach((c, i) => {
            const a = this.ath(c);
            const lane = lanes[i];
            a.setVisible(true);
            a.groundY = POOL.deckY;
            a.teleport(new Vector3(POOL.startX - 2.2, POOL.deckY, poolLaneZ(lane)), Math.PI / 2);
            a.play(i % 2 ? "ready" : "idle", { fade: 0, time: chance() * 2 });
            a.setExpression("determined");
            this._swimmers.push({
                c,
                a,
                lane,
                x: POOL.startX,
                v: 0,
                phase: "block",
                falseStarts: 0,
                t: 0,
                reaction: Math.max(0.12, 0.15 + (1 - c.skill) * 0.12 + chance() * 0.05 - trait(c, "start") * 0.03),
                time: 0,
                o2: 1,
                breathing: 0,
                breathSide: 1,
                breathPrompted: false,
                touchSide: 0,
                lastStroke: 0,
                lastSide: null,
                vTarget: 1.82 + 0.3 * c.skill + diff * 0.05 + noise() * 0.03,
                strokePhase: chance(),
                celebrated: false,
                splashT: 0,
                strokeRate: 1 / IDEAL,
                catchBias: 0,
                streak: 0,
                gasped: false,
                turned: false,
                turnQ: 0,
                flipX: 0,
                vCruise: 2,
                vPush: 2,
                surge: false,
                surgeCalled: false,
            });
        });
        if (racing) this._ghost = new GhostFigure(this.game, racing, TOUCH_X - POOL.startX, ghostSwim(), "aquatic");
        this._bulkhead = this._buildBulkhead();
        this.pool.drawBoard(t("50m FREESTYLE"), t("FINAL"), this._swimmers.slice().sort((a, b) => a.lane - b.lane).map((s) => ({ name: `L${s.lane} ${this.short(s.c)}`, value: s.c.nation.code })));
        this.game.audio.setCrowd(0.4);
    }

    /**
     * The warm-up is the turn itself: from seven metres out, swim into the wall, flip as the ring
     * lights, hold the streamline off it and break out as the glide falls to swimming speed. The rep
     * stops on the breakout, measured. Everyone else waits on the deck.
     */
    protected override async warmUp(botSkill = 0): Promise<void> {
        const g = this.game;
        const cam = g.cam.save();
        const shown = this._swimmers.filter((s) => s.a.visible);
        await this.reps(
            t("THE TURN AND BREAKOUT"),
            t("Flip as the ring lights, hold the streamline, come up as the glide fades."),
            async (c) => {
                const s = this._swimmers.find((x) => x.c === c)!;
                const a = s.a;
                const snap = { ...s };
                for (const o of this._swimmers) o.a.setVisible(o === s);
                Object.assign(s, { phase: "swim", t: 0, x: TURN_X - 7, v: 2, vCruise: 2, o2: 1, breathing: 0, lastStroke: this.time, lastSide: null, streak: 0, turned: false, turnQ: 0 });
                this._breakGood = false;
                a.groundY = null;
                a.pivot = null;
                a.tumble = 0;
                a.bank = 0;
                a.lookAt(null);
                a.setGoggles(true);
                a.teleport(new Vector3(worldX(s.x), -a.dims.legLength - 0.14, poolLaneZ(s.lane)), Math.PI / 2);
                a.play("swim", { fade: 0 });
                this.promptFor(c, ["left", "right"], tr("Stroke with the ring, {action} to breathe · {action} flips at the wall"));
                g.hud.touch(["l", "r", "a"], t("FLIP"));
                this._drill = s;
                g.cam.follow(() => this._shot(), true, 3, 5);
                await this.until(() => s.turned && s.phase === "swim");
                await this.wait(0.5);
                // hold the shot on the swimmer while they choose
                g.cam.shot(this._shot());
                this._drill = null;
                const clean = s.turnQ > 0.5 && this._breakGood;
                const slot = this._slot(s);
                g.hud.hideRing(slot.key);
                g.hud.hideOxygen(slot.key);
                Object.assign(s, snap);
                return clean;
            },
            botSkill
        );
        // back up on the deck, goggles on the cap, for the walk-out
        for (const s of this._swimmers) {
            const a = s.a;
            a.setVisible(shown.includes(s));
            if (!s.c.isPlayer) continue;
            a.groundY = POOL.deckY;
            a.pivot = null;
            a.tumble = 0;
            a.bank = 0;
            a.setGoggles(false);
            a.teleport(new Vector3(POOL.startX - 2.2, POOL.deckY, poolLaneZ(s.lane)), Math.PI / 2);
            a.play("ready", { fade: 0 });
        }
        g.cam.restore(cam);
    }

    /** The bulkhead across mid-pool: a paper bridge with a touch pad per lane. */
    private _buildBulkhead(): Mesh {
        const g = new GeoBuilder();
        const w = POOL.lanes * POOL.laneWidth + 0.6;
        const paper = hex(PALETTE.paper);
        g.box(TURN_X + 0.5, -0.25, 0, 1.0, 1.1, w, paper);
        g.box(TURN_X + 0.5, POOL.deckY - 0.04, 0, 1.04, 0.08, w + 0.04, hex(PALETTE.paperDeep));
        g.box(TURN_X - 0.005, 0.2, 0, 0.03, 0.1, w, hex(PALETTE.vermilion));
        for (let lane = 1; lane <= POOL.lanes; lane++) {
            const z = poolLaneZ(lane);
            g.box(TURN_X - 0.02, -0.25, z, 0.04, 0.8, POOL.laneWidth - 0.5, hex(PALETTE.ink));
            g.box(TURN_X - 0.03, 0.1, z, 0.04, 0.06, POOL.laneWidth - 0.5, hex(PALETTE.butter));
        }
        const m = g.build("bulkhead", this.game.scene, toonMaterial(this.game.scene, "propVC", {}));
        m.isPickable = false;
        return m;
    }

    public dispose(): void {
        this._bulkhead?.dispose();
        this._pace?.dispose();
        this._ghost?.dispose();
        for (const sw of this._swimmers) {
            sw.a.groundY = 0;
            if (sw.c.isPlayer) this.game.audio.submerge(false, sw.c.playerIndex);
        }
        for (const h of this._humans) {
            const { key } = this._slot(h);
            this.game.hud.hideOxygen(key);
            this.game.hud.hideRing(key);
        }
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(POOL.startX + 8, 4.5, 15), target: new Vector3(POOL.startX, 0.5, 0), fov: 0.8 }, true);
        g.hud.badge(this.info, t("Final"));
        await this.showIntro();
        // pan along the blocks
        g.cam.shot({ position: new Vector3(POOL.startX + 4, 2.2, -12), target: new Vector3(POOL.startX - 2, 1.2, -2), fov: 0.7 });
        for (const s of this._swimmers) {
            s.a.play(s.c.isPlayer ? "wave" : "ready", { fade: 0.3 });
            s.a.lookAt(g.cam.position.clone());
        }
        const me = this._me;
        if (me && !g.party) g.hud.lowerThird(String(me.lane), flagDataUrl(me.c.nation, 66, 44), me.c.name, t("{name} (you)", { name: me.c.nation.name }));
        g.cam.shot({ position: new Vector3(POOL.startX + 3, 2.4, 13), target: new Vector3(POOL.startX - 2, 1.1, 0), fov: 0.72 });
        await this.wait(2.2);
        g.hud.hideLowerThird();
        for (;;) {
            const ok = await this._start();
            if (ok) break;
        }
        await this.until(() => this._swimmers.every((s) => s.phase === "done"));
        await this.wait(1.5);
        this._state = "post";
        g.hud.hideRacePos();
        await this._raceReplay();
        const w = this._finishOrder[0];
        g.cam.shot({ position: new Vector3(POOL.startX + 3.5, 1.8, poolLaneZ(w.lane) + 3), target: new Vector3(POOL.startX + 0.5, 0, poolLaneZ(w.lane)), fov: 0.7 });
        this.pool.drawBoard(t("50m FREESTYLE"), t("RESULTS"), this._finishOrder.map((s) => ({ name: this.short(s.c), value: s.time.toFixed(2) })));
        await this.wait(3);
        this.finish(this._swimmers.map((s) => ({ competitor: s.c, value: s.time, note: s.c.isPlayer ? t("Reaction {s}s", { s: s.reaction.toFixed(2) }) : undefined })));
    }

    private async _start(): Promise<boolean> {
        const g = this.game;
        for (const s of this._swimmers) {
            if (s.phase === "done") continue;
            s.a.lookAt(null);
            s.a.groundY = 0.78;
            s.a.teleport(new Vector3(POOL.startX - 0.45, 0.78, poolLaneZ(s.lane)), Math.PI / 2);
            s.a.anim.params.amount = 0;
            s.a.play("dive", { fade: 0.5 });
            s.a.setExpression("determined");
            // goggles down over the eyes for the race
            s.a.setGoggles(true);
        }
        const humans = this._humans.filter((h) => h.phase === "block");
        const z = humans.length ? humans.reduce((a, h) => a + poolLaneZ(h.lane), 0) / humans.length : 0;
        g.cam.shot({ position: new Vector3(POOL.startX + 3.5, 1.6, z + 4.2), target: new Vector3(POOL.startX - 0.6, 0.9, z - 0.4), fov: 0.7 });
        this._tracer.reset();
        this._ghost?.wait();
        if (this._ghost) introduce(g, this._ghost);
        g.hud.cue(t("Take your marks"), 1, 0);
        if (g.party) for (const h of humans) g.hud.seatPrompt(h.c.playerIndex ?? 1, ["action"], tr("Dive on the horn"));
        else g.hud.prompt(["action"], tr("Dive on the horn"));
        g.hud.touch(["l", "r", "a"], t("DIVE"));
        this._state = "marks";
        // the cameras are already running, for whoever goes in without the others
        g.replay.begin(this._swimmers.map((s) => s.a));
        g.audio.setCrowd(0.1);
        const hold = 1.6 + chance() * 1.4;
        let early: Swimmer | null = null;
        const t0 = this.time;
        await this.until(() => {
            for (const h of humans) {
                const ctl = g.controls(h.c);
                if (!ctl.bot && ctl.pressed("action") && this.time - t0 > 0.3) {
                    early = h;
                    return true;
                }
            }
            return this.time - t0 >= hold;
        });
        if (early) {
            const e = early as Swimmer;
            g.audio.whistle();
            g.hud.clearBanners();
            g.hud.hidePrompt();
            await this._goAlone(e);
            if (++e.falseStarts >= 2) {
                g.hud.stamp(t("Disqualified"), { tone: TONE.bad, sub: `${this._tag(e)}${t("Second false start")}`, ms: 2200 });
                e.phase = "done";
                e.time = NaN;
                e.a.groundY = POOL.deckY;
                e.a.teleport(new Vector3(POOL.startX - 2.5, POOL.deckY, poolLaneZ(e.lane)), Math.PI / 2);
                e.a.play("sadHands", { fade: 0.3 });
                e.a.setExpression("sad");
                if (this._humans.some((h) => h.phase === "block")) {
                    await this.wait(2.2);
                    return false;
                }
            } else {
                g.hud.stamp(t("False start"), { tone: TONE.bad, sub: `${this._tag(e)}${t("One more and you're out")}`, ms: 2000 });
                await this.wait(1.6);
                return false;
            }
        }
        this._horn = this.time;
        this._state = "race";
        this._oops = null;
        g.replay.begin(this._swimmers.map((s) => s.a));
        g.audio.horn();
        for (const h of this._humans) g.buzz("gun", h.c);
        g.audio.cheer(0.8, 2.5);
        this.pool.crowd.cheer(0.9, 0.55);
        g.audio.setCrowd(0.65);
        g.hud.cue(t("GO!"), 3, 800, true);
        g.cam.follow(() => this._shot(), false, 3, 5);
        return true;
    }

    /** In before the horn: a lovely dive, all alone, and a long swim back to the steps. */
    private async _goAlone(s: Swimmer): Promise<void> {
        const g = this.game;
        const a = s.a;
        const at = g.replay.time;
        const x0 = POOL.startX - 0.45;
        const z = poolLaneZ(s.lane);
        const deep = -a.dims.legLength - 0.4;
        a.groundY = null;
        a.setExpression("determined");
        g.audio.whoosh(1, 0.3);
        const t0 = this.time;
        const T = 0.75;
        await this.until(() => {
            const u = clamp((this.time - t0) / T, 0, 1);
            a.position.set(x0 + 3.4 * u, 0.78 + (deep - 0.78) * u + Math.sin(u * Math.PI) * 0.8, z);
            a.anim.params.amount = u;
            return u >= 1;
        });
        const splash = (): void => {
            g.fx.burst("splash", new Vector3(x0 + 3.4, 0.05, z), 90, 0.45, 1.3);
            g.fx.rings(new Vector3(x0 + 3.4, 0, z), 1.6, 2, 1.2);
            g.audio.splash(0.8);
        };
        splash();
        g.audio.aww();
        a.setVisible(false);
        this.mishap("earlyBird", s.c, { cam: "tele", slow: 0.45, fx: splash });
        g.cam.shot({ position: new Vector3(x0 + 7.6, 1.9, z + 4.4), target: new Vector3(x0 + 3.1, 0.2, z), fov: 0.6 });
        await this.wait(0.8);
        // up, a look left, a look right. Oh.
        a.setVisible(true);
        a.position.set(x0 + 4, POOL.waterY - a.dims.height * 0.7, z);
        a.play("tread", { fade: 0 });
        a.setExpression("shock", 1.4, "sad");
        g.fx.burst("spray", new Vector3(x0 + 4, 0.05, z), 14, 0.2, 0.8);
        await this.wait(1.7);
        await g.replay.play({ focus: a, title: t("False start"), sub: BLOOPERS.earlyBird.what, from: at - 0.8, to: at + 2.6, frame: () => this._oopsShot(a.root.position), only: loud(BLOOPERS.earlyBird.name) });
    }

    /**
     * The director's replay of your swim: the last stretch into the wall, or, if you ran out of
     * air on the way, the gasp that cost you the race.
     */
    private async _raceReplay(): Promise<void> {
        const g = this.game;
        // a party replays the head-to-head: the camera stays with whoever touched first
        const done = this._swimmers.filter((s) => s.c.isPlayer && isFinite(s.time)).sort((a, b) => a.time - b.time);
        const oops = this._oops;
        const mine = oops && isFinite(oops.s.time) ? oops.s : g.party ? done[0] : done.find((s) => this.isP1(s.c));
        if (!mine || !g.replay.hasTake || this._touchAt === null) {
            g.replay.cancel();
            return;
        }
        const cm = g.commentary;
        const place = this._finishOrder.indexOf(mine);
        const ahead = this._finishOrder[place === 0 ? 1 : 0];
        const margin = ahead ? Math.abs(ahead.time - mine.time) : 0;
        const bad = oops && mine === oops.s && this._touchAt - oops.at < 22 ? oops : null;
        const other = g.party && !bad ? done[1] : undefined;
        const close = margin < 0.1;
        const w = mine.c.playerIndex ?? 1;
        const l = other?.c.playerIndex;
        // past MARGIN_CAP the next player had stopped swimming: no silly numbers from the booth
        const gap = other ? cm.margin(other.time - mine.time, MARGIN_CAP) : null;
        const lines = other
            ? gap
                ? [t("Player {winner} touches {gap} clear of Player {loser}.", { winner: w, gap, loser: l }), t("Lane against lane. Here's where Player {winner} pulled away.", { winner: w }), t("Two lengths, {n} players, and Player {winner} owns the wall.", { n: number(g.players), winner: w })]
                : [t("Player {winner} touches with half the pool to spare. Player {loser} is still out there.", { winner: w, loser: l }), t("Player {winner} owns the wall. Player {loser} owns a very relaxed paddle.", { winner: w, loser: l }), t("Not so much a race as a demonstration. Player {winner}, everybody.", { winner: w })]
            : bad
            ? [BLOOPERS[bad.id].what]
            : place === 0
              ? close
                  ? [t("By {n} seconds. That is a fingernail.", { n: margin.toFixed(2) }), t("Touch it and pray. They did both."), t("Look at that finish. Nobody breathes in the last five metres.")]
                  : [t("First from the dive to the wall. Here it is again."), t("Dive, flip, breakout, wall. That's a swimmer."), t("And the breath, right where you want it.")]
                : place < 3
                  ? close
                      ? [t("{n} seconds. One more stroke and it is a different story.", { n: margin.toFixed(2) }), t("So close. The wall does not care how close."), t("The last stretch again. Count the strokes.")]
                      : [t("A podium swim. Here is the closing stretch."), t("Well swum. Let's look at the last length again."), t("Not the win, but look at that rhythm.")]
                  : [t("Another look at the last lap."), t("The stroke rhythm is the whole race. Watch it again."), t("We'll leave the lane lines out of it. Replay.")];
        const touch = this._touchAt;
        await g.replay.play({
            focus: mine.a,
            reel: { event: this.info.id, score: 1 + (bad ? 2.6 : place === 0 ? 2.2 : place < 3 ? 1.2 : 0) + (close ? 0.8 : 0) + Math.min(1, g.hype.valueFor(mine.c) * 0.15) },
            title: `${t(this.info.name)} · ${g.party ? `P${w} ` : ""}${mine.time.toFixed(2)}`,
            sub: cm.pick(lines),
            dist: 9,
            air: true,
            raise: bad ? 0 : 5,
            ...(bad ? { frame: () => this._oopsShot(bad.s.a.root.position) } : {}),
            chalkMid: 0.45,
            chalkScale: 0.55,
            only: bad ? loud(BLOOPERS[bad.id].name) : undefined,
            from: bad ? bad.at - 2 : touch - 6.5,
            to: bad ? bad.at + 3.2 : touch + 1.6,
        });
    }

    private readonly _tags: Tagged[] = this.game.humans().map(() => ({ seat: 0, at: new Vector3() }));

    /** Eight caps in the water look alike: yours has a marker over it, solo as well. */
    public override tagged(): readonly Tagged[] {
        if (this._state !== "race" && this._state !== "marks") return [];
        const out = this._humans.filter((s) => !this._drill || s === this._drill);
        return out.map((s, i) => {
            const tag = this._tags[i];
            tag.seat = this.game.party ? (s.c.playerIndex ?? 1) : 0;
            const p = s.a.position;
            const out = s.phase === "block" ? 0.4 : 1;
            tag.at.set(p.x, s.phase === "block" || s.phase === "done" ? Math.max(p.y, 0) + s.a.dims.height * out + 0.3 : POOL.waterY + 0.45, p.z);
            return tag;
        });
    }

    /** Close to, and looking down past the lane ropes: a swimmer in trouble is mostly under water. */
    private _oopsShot(at: Vector3): { position: Vector3; target: Vector3; fov: number } {
        const y = Math.max(POOL.waterY - 0.3, at.y);
        return { position: new Vector3(at.x + 2.1, y + 2.7, at.z + 4.2), target: new Vector3(at.x + 0.3, y + 0.45, at.z), fov: 0.62 };
    }

    private _shot(): { position: Vector3; target: Vector3; fov: number } {
        const out = this._drill ? [this._drill] : this._humans.filter((h) => h.phase !== "done");
        // whoever is left behind by more than half a length waits for the others to be home
        const first = Math.max(...out.map((h) => h.x));
        const live = out.filter((h) => first - h.x < POOL.length / 4);
        const lead = this._swimmers.reduce((a, b) => (b.x > a.x ? b : a));
        const f = live.length ? live.reduce((a, b) => (b.x > a.x ? b : a)) : lead;
        const middle = (v: number[]) => (Math.min(...v) + Math.max(...v)) * 0.5;
        const lanes = live.map((h) => poolLaneZ(h.lane));
        const z = live.length ? middle(lanes) : poolLaneZ(f.lane);
        const pair = live.length > 1;
        // four abreast take up more of the picture than two
        const wide = pair ? Math.max(0, Math.max(...lanes) - Math.min(...lanes) - POOL.laneWidth) : 0;
        // whoever has the pool's attention, for the wrong reason
        const alone = !pair && live[0];
        if (alone && alone.phase === "topple") return { position: new Vector3(POOL.startX + 4.6, 1.9, z + 3.4), target: new Vector3(POOL.startX + 0.5, 0.75, z), fov: 0.66 };
        if (f.phase === "block" || f.phase === "dive") {
            return { position: new Vector3(f.x + 3, 1.66 + (pair ? 1.15 : 0) + wide * 0.3, z + 5 + wide * 0.8), target: new Vector3(f.x + 1.32, 0.58, z), fov: 0.75 };
        }
        // Party races can have one swimmer on each side of the turn. Frame
        // their water positions, which can be much closer than the race gap.
        if (pair) {
            const along = live.map((h) => worldX(h.x));
            const mid = middle(along);
            const spread = Math.max(0, Math.max(...along) - Math.min(...along) - 4) + wide * 0.9;
            return {
                position: new Vector3(mid + 1.55, 4.48 + 0.34 * spread, z + 7.55 + 0.675 * spread),
                // (a crowded pool sits higher in the picture, clear of the rings)
                target: new Vector3(mid, -0.12, z + wide * 0.32),
                fov: 0.792 + 0.08 * clamp(spread / 8, 0, 1),
            };
        }
        // the touch: high on the deck above the pennant line, the wall and the lanes side by side
        if (TOUCH_X - f.x < 5.7 && this._finishOrder.length === 0) return { position: new Vector3(POOL.startX + 0.8, 3.8, z + 6.8), target: new Vector3(POOL.startX + 2.4, 0, z), fov: 0.62 };
        // the turn: low beside the bulkhead so the flip and the push-off read side-on
        if (Math.abs(TURN_X - f.x) < 3.2) return { position: new Vector3(TURN_X - 2.6, 2.1, z + 6), target: new Vector3(TURN_X - 1.1, -0.35, z), fov: 0.64 };
        const wx = worldX(f.x);
        const d = f.turned ? -1 : 1;
        const surge = f.surge ? 1 : 0;
        const high = f.phase === "swim" ? 0 : 1;
        return {
            position: new Vector3(wx + (2.45 - surge * 0.9) * d, 2.47 - 0.73 * surge + 0.8 * high, z + 5.81 - 0.47 * surge),
            target: new Vector3(wx + 1.03 * d, -0.09 - 0.17 * high, z),
            fov: 0.72 + 0.038 * surge,
        };
    }

    protected tick(dt: number): void {
        const g = this.game;
        // a party waits on the slower player: keep the winner's touch inside the replay buffer
        if (g.party && this._touchAt !== null && g.replay.recording && g.replay.time > this._touchAt + 2) g.replay.stop();
        if (this._drill) return this._update(this._drill, dt, 0);
        if (this._state !== "race" && this._state !== "post") return;
        const raceT = this.time - this._horn;
        this._pace?.update(raceT);
        this._ghost?.update(raceT);
        for (const s of this._swimmers) if (s.c.isPlayer && s.phase === "swim" && s.x < TOUCH_X - 12) void g.introduceShowtime(s.c);
        for (const s of this._swimmers) this._update(s, dt, raceT);
        const one = this._swimmers.find((s) => this.isP1(s.c));
        if (one && one.phase !== "block" && one.phase !== "done") this._tracer.pass(one.x - POOL.startX, raceT);
        if (this._touches.length) {
            this._touches.sort((a, b) => a.time - b.time);
            for (const s of this._touches) this._touch(s);
            this._touches.length = 0;
        }
        if (this._state === "race" && !this._halfCalled) {
            const order = this._swimmers.filter((s) => s.phase === "swim" || s.phase === "flip" || s.phase === "stream").sort((a, b) => b.x - a.x);
            if (order.length && order[0].x > (POOL.startX + POOL.endX) / 2) {
                this._halfCalled = true;
                const cm = g.commentary;
                cm.say(order[0].c.isPlayer ? t("{name} leads at the turn!", { name: cm.name(order[0].c) }) : t("{name} leads at the turn.", { name: cm.call(order[0].c) }), 2);
            }
        }
        if (this._state === "race") this._runningOrder(dt);
        const me = this._me;
        if (me && this._state === "race") {
            g.hud.clock((!g.party && me.phase === "done" && isFinite(me.time) ? me.time : raceT).toFixed(2), t("TIME"));
        }
    }

    protected override traced(): ReturnType<SportEvent["traced"]> {
        const one = this._swimmers.find((s) => this.isP1(s.c));
        const trace = one ? this._tracer.finish(one.time) : null;
        return { ...(trace && { trace }), ...(this._ghost && { ghost: { name: this._ghost.ghost.name, mark: markOf(this._ghost.ghost) } }) };
    }

    /** Solo on Easy and Normal: the field is drawn gently towards the player mid-length; the last 8 m are pure. Hard and Legend swim pure. */
    private _packDrama(s: Swimmer): number {
        const me = this._me;
        if (this.game.party || pureRacing(this.game) || !me || me.phase !== "swim") return 1;
        const k = clamp((s.x - POOL.startX - 12) / 10, 0, 1) * clamp((TOUCH_X - 8 - s.x) / 8, 0, 1);
        return 1 + k * clamp((me.x - s.x) * 0.012, -0.015, 0.02);
    }

    /** Live place + gap chip beside the stroke ring, with calls when rivals pass. */
    private _runningOrder(dt: number): void {
        const g = this.game;
        const me = this._me;
        if (g.party || !me || me.phase === "block" || me.phase === "done") {
            if (this._lastPlace) g.hud.hideRacePos();
            this._lastPlace = 0;
            return;
        }
        this._posT -= dt;
        if (this._posT > 0) return;
        this._posT = 0.15;
        const order = this._swimmers.filter((s) => isFinite(s.time) || s.phase !== "done").sort((a, b) => (a.phase === "done") !== (b.phase === "done") ? (a.phase === "done" ? -1 : 1) : b.x - a.x);
        const place = order.indexOf(me) + 1;
        if (place <= 0) return;
        const v = Math.max(1.4, me.v);
        const last = (s: Swimmer) => lastName(s.c.name);
        if (this._ghost) g.hud.racePos(place, ...this._ghost.chip(me.x - POOL.startX, this.time - this._horn));
        else if (place === 1) {
            const second = order[1];
            g.hud.racePos(1, t("Leads by"), second ? ((me.x - second.x) / v).toFixed(2) : "0.00");
        } else {
            const lead = order[0];
            g.hud.racePos(place, t("Behind {name}", { name: last(lead) }), `+${(Math.max(0, lead.x - me.x) / v).toFixed(2)}`);
        }
        if (this._lastPlace && place !== this._lastPlace && me.phase === "swim") {
            const cm = g.commentary;
            if (place < this._lastPlace) {
                g.audio.blip(place === 1 ? 1.5 : 1.25);
                const passed = order[place];
                if (this.isP1(me.c)) g.replay.mark(passed?.c.rival ? t("PAST {name}", { name: loud(last(passed)) }) : t("MOVING UP"), { cam: "tele", slow: 0.6, hold: 0.8, core: 0.7 });
                if (passed?.c.rival) cm.say(cm.pick([t("{name} edges past {other}!", { name: cm.name(me.c), other: cm.call(passed.c) }), t("{name} has been reeled in!", { name: cm.call(passed.c) })]), 3);
            } else {
                const passer = order[place - 2];
                if (passer?.c.rival) cm.say(t("{name} surges past {other}!", { name: cm.call(passer.c), other: cm.name(me.c) }), 3);
            }
        }
        this._lastPlace = place;
    }

    private _update(s: Swimmer, dt: number, raceT: number): void {
        const g = this.game;
        const a = s.a;
        const isP = s.c.isPlayer;
        s.t += dt;
        const surfaceY = -a.dims.legLength - 0.14;
        switch (s.phase) {
            case "block": {
                if (this._state !== "race") return;
                const ctl = isP ? g.controls(s.c) : null;
                const go = ctl ? ctl.pressed("action") || (ctl.bot && raceT >= Math.abs(slipAt("gun", 2))) : raceT >= s.reaction;
                if (go) {
                    s.reaction = raceT;
                    s.phase = "dive";
                    s.t = 0;
                    a.squash(0.2);
                    if (isP) {
                        g.hud.popup(`${this._tag(s)}${t("Reaction {s}", { s: raceT.toFixed(2) })}`, this._slot(s).x, 62, raceT < 0.25 ? TONE.great : TONE.good);
                        g.audio.whoosh(1, 0.3);
                        if (g.party) g.hud.hideSeatPrompt(s.c.playerIndex ?? 1);
                        else g.hud.hidePrompt();
                    }
                } else if (isP && raceT > 4) {
                    // fell asleep on the block: in they go, like a plank
                    s.reaction = raceT;
                    s.phase = this.practicing ? "dive" : "topple";
                    s.t = 0;
                    if (s.phase === "topple") {
                        a.play("idle", { fade: 0.15 });
                        a.setExpression("neutral");
                        this._blooper(s, "dozed", { cam: "tele", slow: 0.5, hold: 2 });
                        if (g.party) g.hud.hideSeatPrompt(s.c.playerIndex ?? 1);
                        else g.hud.hidePrompt();
                    }
                }
                break;
            }
            case "topple": {
                // straight as a board, about the toes
                a.groundY = null;
                const u = clamp(s.t / 1.05, 0, 1);
                a.tumble = 1.62 * u * u * u;
                const slip = clamp((u - 0.72) / 0.28, 0, 1);
                a.position.x = POOL.startX - 0.2 + 0.5 * slip;
                a.position.y = 0.78 - 0.9 * slip * slip;
                if (u < 1) break;
                s.x = POOL.startX + 1.5;
                s.phase = "glide";
                s.t = 0.3;
                s.v = 2.4;
                a.tumble = 0;
                a.play("dive", { fade: 0.12 });
                a.anim.params.amount = 1;
                a.setExpression("shock", 1, "grit");
                g.fx.burst("splash", new Vector3(POOL.startX + 1, 0.05, poolLaneZ(s.lane)), 120, 0.55, 1.4);
                g.fx.rings(new Vector3(POOL.startX + 1, 0, poolLaneZ(s.lane)), 1.9, 3, 1.3);
                g.buzz("splash", s.c, 1.4);
                g.audio.splash(1);
                g.audio.comic("splat");
                g.audio.submerge(true, s.c.playerIndex);
                if (g.party) g.hud.seatPrompt(s.c.playerIndex ?? 1, ["left", "right"], tr("Stroke with the ring, {action} to breathe"));
                else g.hud.prompt(["left", "right"], tr("Stroke in time with the ring, {action} to breathe"));
                g.hud.touch(["l", "r", "a"], t("BREATHE"));
                break;
            }
            case "bonk": {
                // backs off the wall a little, upright, seeing stars; then the slow turn
                const back = TURN_X - 0.62 - s.x;
                s.x += back * (1 - Math.exp(-dt * 14));
                a.position.set(worldX(s.x), surfaceY + 0.2, poolLaneZ(s.lane));
                this._drainAir(s, dt);
                if (Math.floor(s.t * 7) !== Math.floor((s.t - dt) * 7)) g.fx.burst("sparkle", a.position.add(new Vector3(0, a.dims.height * 0.98, 0)), 3, 0.3, 0.5);
                if (s.t < 0.9) break;
                a.play("swim", { fade: 0.1 });
                a.setExpression("grit");
                this._flip(s, 0.08, true);
                break;
            }
            case "dive": {
                a.groundY = null;
                const T = 0.75;
                const u = clamp(s.t / T, 0, 1);
                s.x = POOL.startX - 0.45 + 4.6 * u;
                a.position.x = s.x;
                a.position.y = 0.78 + (surfaceY - 0.25 - 0.78) * u + Math.sin(u * Math.PI) * 0.7;
                a.anim.params.amount = u;
                if (u >= 1) {
                    s.phase = "glide";
                    s.t = 0;
                    s.v = 3.6;
                    g.fx.burst("splash", new Vector3(s.x, 0.05, poolLaneZ(s.lane)), isP ? 70 : 30, 0.4, 1.1);
                    g.fx.rings(new Vector3(s.x, 0, poolLaneZ(s.lane)), isP ? 1.3 : 0.9, 2, 1.1);
                    if (isP) {
                        g.buzz("splash", s.c);
                        g.audio.splash(0.6);
                        g.audio.submerge(true, s.c.playerIndex);
                        if (g.party) g.hud.seatPrompt(s.c.playerIndex ?? 1, ["left", "right"], tr("Stroke with the ring, {action} to breathe"));
                        else g.hud.prompt(["left", "right"], tr("Stroke in time with the ring, {action} to breathe"));
                        g.hud.touch(["l", "r", "a"], t("BREATHE"));
                    }
                }
                break;
            }
            case "glide": {
                s.v *= Math.exp(-dt * 0.55);
                s.x += s.v * dt;
                a.position.x = s.x;
                a.position.y = surfaceY - 0.25 * Math.max(0, 1 - s.t / 1.2);
                a.anim.params.amount = 1;
                if (s.t > 1.1 || s.v < 2.1) {
                    s.phase = "swim";
                    s.t = 0;
                    s.lastStroke = this.time;
                    a.anim.params.phase = isP ? 0.5 : s.strokePhase;
                    a.anim.params.aux = 0;
                    a.play("swim", { fade: 0.35 });
                    if (isP) {
                        g.audio.submerge(false, s.c.playerIndex);
                        a.setExpression("grit");
                    }
                }
                break;
            }
            case "swim": {
                if (isP) this._playerStroke(s, dt);
                else {
                    // closers find more on the way home, and everybody digs in without a breath at the end
                    const late = s.turned ? 1 + trait(s.c, "finish") * 0.02 + (TOUCH_X - s.x < HOLD_ZONE ? 0.012 : 0) : 1;
                    s.v += (s.vTarget * late * this._packDrama(s) - s.v) * (1 - Math.exp(-dt * 1.5));
                    s.strokePhase += dt / (IDEAL * 2);
                    const breath = Math.sin(s.strokePhase * Math.PI * 2 / 3);
                    a.anim.params.aux = TOUCH_X - s.x < HOLD_ZONE && s.turned ? 0 : smooth01((breath - 0.9) / 0.09);
                }
                if (s.phase !== "swim") break;
                s.v -= DRAG * s.v * s.v * dt * (isP ? 1 : 0);
                // a human who stops stroking still paddles home (a party never waits forever)
                if (isP) s.v = Math.max(s.v, 0.6);
                // SHOWTIME carries the humans: +3 % through the water
                const speed = s.v * g.hype.speedFor(s.c);
                const touch = crossing(TOUCH_X - s.x, speed, dt);
                s.x += speed * dt;
                if (!s.turned) {
                    const dw = TURN_X - s.x;
                    // rivals flip on their own judgement (skill sets how close they get it)
                    if (!isP && dw <= FLIP_AT + (1 - s.c.skill) * 0.35) this._flip(s, clamp(0.5 + 0.45 * s.c.skill + noise() * 0.08, 0.2, 1));
                    else if (isP && !this.practicing && dw <= 0.6) {
                        s.phase = "bonk";
                        s.t = 0;
                        g.hud.hideRing(this._slot(s).key);
                        a.play("bonked", { fade: 0.06 });
                        a.setExpression("shock", 0.9, "grit");
                        a.squash(-0.3);
                        g.buzz("crash", s.c);
                        g.audio.aww();
                        g.fx.burst("splash", new Vector3(TURN_X - 0.2, 0.05, poolLaneZ(s.lane)), 26, 0.25, 0.8);
                        this._blooper(s, "bonk", { cam: "tele", slow: 0.4, hold: 1.8 });
                    } else if (dw <= 0.35) this._flip(s, 0.08, true);
                    if (s.phase !== "swim") break;
                }
                a.position.x = worldX(s.x);
                a.heading = s.turned ? -Math.PI / 2 : Math.PI / 2;
                a.anim.params.phase = isP ? a.anim.params.phase : s.strokePhase;
                a.anim.params.speed = clamp(s.v / 2.6, 0, 1);
                a.position.y = surfaceY + Math.sin(a.anim.params.phase * Math.PI * 4) * 0.018 + 0.055 * Math.abs(a.anim.params.aux);
                if (s.turned && TOUCH_X - s.x < 0.72) {
                    // Carry the next recovering arm to the wall. The scoring reference is
                    // identical in every lane, with a visual offset for each swimmer's reach.
                    const reach = smooth01(1 - (TOUCH_X - s.x) / 0.72);
                    const p = a.anim.params;
                    if (!s.touchSide) s.touchSide = Math.cos((p.phase + 0.18) * Math.PI * 2) > 0 ? 1 : -1;
                    p.side = s.touchSide;
                    p.touch = reach;
                    a.position.x -= (1.3 - this._reach(a)) * reach;
                }
                s.splashT -= dt;
                if (s.splashT <= 0) {
                    s.splashT = 0.16;
                    g.fx.burst("spray", new Vector3(worldX(s.x) - 0.9 * (s.turned ? -1 : 1), 0.05, poolLaneZ(s.lane)), 3, 0.15, 0.7);
                }
                if (touch) {
                    s.time = raceT - dt + touch.offset;
                    s.phase = "done";
                    s.t = 0;
                    this._touches.push(s);
                }
                break;
            }
            case "flip": {
                // a forward somersault about the hips, tucked in the middle; the feet come over onto
                // the wall, the soles meet it, and the legs drive the body off it. The visible feet
                // are kept on the wall (s.x is the hips here, before the wall).
                const dur = s.turnQ < 0.15 ? FLIP_T * 1.7 : FLIP_T;
                const u = clamp(s.t / dur, 0, 1);
                const r = Math.min(1, u / ROLL);
                const L = a.footBounds("L");
                const R = a.footBounds("R");
                const short = TURN_X - 0.01 - Math.max(L.max.x, R.max.x);
                // the hips carry on toward the wall through the roll, to where the coiled legs reach it
                if (u < ROLL) {
                    const glide = s.flipX + (TURN_X - 0.56 * a.dims.legLength - s.flipX) * smooth01(r);
                    // ...and once the feet come over, never through it
                    s.x = r > 0.6 ? Math.min(glide, s.x + short) : glide;
                } else s.x += short;
                const hipY = surfaceY + a.dims.legLength;
                a.pivot!.set(s.x, hipY - 0.3 * Math.sin(r * Math.PI) - STREAM_DEPTH * smooth01(r), poolLaneZ(s.lane));
                a.tumble = smooth01(r) * Math.PI;
                if (r < 0.6) a.anim.params.amount = smooth01(r / 0.48);
                else {
                    // coiled against the wall, then the drive
                    if (a.anim.current !== "wallPush") a.play("wallPush", { fade: 0.35 * ROLL * dur });
                    a.anim.params.amount = smooth01((u - ROLL) / (1 - ROLL) / 0.8 - 0.25);
                }
                if (isP) this._drainAir(s, dt);
                if (u >= 1) this._pushOff(s);
                break;
            }
            case "stream": {
                // underwater off the wall: twist back onto the front, rising toward the breakout
                s.v *= Math.exp(-dt * 0.3);
                s.x += s.v * dt;
                a.bank *= Math.exp(-dt * 6);
                // placed by the hips, which stay put as the body twists onto its front
                a.pivot!.set(worldX(s.x), surfaceY + a.dims.legLength - STREAM_DEPTH * (1 - clamp(s.t / 1.8, 0, 1)), poolLaneZ(s.lane));
                a.anim.params.amount = 1;
                if (isP) {
                    this._drainAir(s, dt);
                    const ctl = g.controls(s.c);
                    const holding = ctl.bot ? s.v > s.vCruise + 0.04 : ctl.held;
                    const p = (v: number) => clamp((s.vPush - v) / Math.max(0.2, s.vPush - s.vCruise + 0.3), 0, 1);
                    const slot = this._slot(s);
                    g.hud.ring(p(s.v), p(s.vCruise + 0.15), p(s.vCruise - 0.05), t("GLIDE"), false, slot.key, slot.x);
                    if (!holding || s.v < 1.3 || s.x > TURN_X + 12) this._breakout(s);
                } else if (s.v <= s.vTarget + 0.05 + (1 - s.c.skill) * 0.25 || s.x > TURN_X + 12) this._breakout(s);
                break;
            }
            case "done": {
                s.v *= Math.exp(-dt * 3);
                if (!isFinite(s.time)) break;
                // Hold the touch for the replay, then turn toward the board while
                // the swimmer comes upright. Avoid turning the whole lane in one frame.
                const turn = smooth01((s.t - 0.15) / 0.52);
                const reach = this._reach(a);
                a.position.x = POOL.startX + reach + (0.7 - reach) * turn;
                a.position.y = surfaceY + (0.14 + 0.05 * a.dims.legLength) * turn;
                a.heading = -Math.PI / 2 + Math.PI * turn;
                if (s.t < 0.15) break;
                if (!s.celebrated) {
                    s.celebrated = true;
                    a.bank = 0;
                    a.play("tread", { fade: 0.4 });
                    const rank = this._finishOrder.indexOf(s);
                    if (rank === 0) {
                        a.anim.overlay("cheer", "podium", { mask: "arms", fade: 0.3 });
                        a.anim.params.amount = 1;
                        a.anim.params.side = 1;
                        a.setExpression("joy");
                    } else a.setExpression(rank < 3 ? "happy" : "sad");
                }
                break;
            }
        }
    }

    /** A swimmer's blooper: noted for the replay after the race. */
    private _blooper(s: Swimmer, id: BlooperId, shot: Parameters<typeof this.mishap>[2] = {}): void {
        this.mishap(id, s.c, shot);
        if (!s.c.isPlayer || this.practicing) return;
        this._oops = { at: this.game.replay.time, s, id };
        this.game.hud.popup(`${this._tag(s)}${t(BLOOPERS[id].name)}!`, this._slot(s).x, 52, TONE.bad);
        this.game.hype.add(-0.4, s.c);
    }

    private _reach(a: Athlete): number {
        return a.dims.shoulderY - a.dims.legLength + a.dims.armLength + 0.037;
    }

    private _drainAir(s: Swimmer, dt: number): void {
        s.o2 = Math.max(0, s.o2 - (dt / 6.5) * (s.surge ? SURGE_DRAIN : 1));
        this.game.hud.oxygen(s.o2, s.o2 < 0.4 && Math.floor(this.time * 6) % 2 === 0, this._slot(s).key);
    }

    /** Into the turn: q is how well it was judged (0..1); an open turn is the slow touch-and-go. */
    private _flip(s: Swimmer, q: number, open = false): void {
        const g = this.game;
        const a = s.a;
        s.phase = "flip";
        s.t = 0;
        s.turnQ = q;
        s.flipX = s.x;
        s.vCruise = clamp(s.v, 1.8, 2.6);
        a.play("flipTurn", { fade: 0.09 });
        a.anim.params.amount = 0;
        a.anim.params.aux = 0;
        a.pivotHeight = a.dims.legLength;
        a.pivot = new Vector3(worldX(s.x), -a.dims.legLength - 0.14 + a.dims.legLength, poolLaneZ(s.lane));
        g.fx.burst("spray", new Vector3(worldX(s.x) + 0.4, 0.05, poolLaneZ(s.lane)), 8, 0.2, 0.8);
        if (!s.c.isPlayer) return;
        const slot = this._slot(s);
        g.hud.hideRing(slot.key);
        const tag = this._tag(s);
        // the deciding frame: when the flip began against the perfect spot, in seconds of swimming
        const off = (TURN_X - s.x - FLIP_AT) / Math.max(0.5, s.v);
        const when = t(off > 0 ? "{s} s early" : "{s} s late", { s: Math.abs(off).toFixed(2) });
        const word = open ? t("OPEN TURN") : q > 0.85 ? t("PERFECT FLIP") : q > 0.5 ? t("GOOD TURN") : off > 0 ? t("EARLY FLIP") : t("JAMMED");
        const what = open ? t("No flip: tumble as the ring lights") : q > 0.85 ? t("Feet came over right onto the wall") : off > 0 ? t("Flipped too far out: wait for the ring") : t("Too close to the wall: flip sooner");
        if (g.party && !this.practicing) {
            g.hud.popup(`${tag}${word} · ${when}`, slot.x, 52, q > 0.85 ? TONE.great : q > 0.5 ? TONE.good : TONE.warn);
            this.logDecision(s.c, `${word} · ${when}`, what);
        } else this.decider(s.c, `${word} · ${when}`, what, q > 0.85 ? TONE.great : q > 0.5 ? TONE.good : TONE.warn, 0.45);
        if (q > 0.85) {
            g.audio.perfect();
            g.hype.add(0.4, s.c);
            if (this.isP1(s.c)) this.bump("perfectTurns");
        } else g.audio.blip(open ? 0.7 : 1.1);
        if (this.isP1(s.c)) g.replay.mark(q > 0.85 ? t("PERFECT FLIP") : open ? t("OPEN TURN") : t("THE TURN"), { cam: "tele", slow: 0.4, hold: 0.9, core: 0.5 });
        if (!g.party) g.hud.prompt(["action"], tr("Hold {action} to streamline · let go to break out at the line"));
    }

    /** Feet on the wall and away: the push-off speed comes from the turn. */
    private _pushOff(s: Swimmer): void {
        const g = this.game;
        const a = s.a;
        s.phase = "stream";
        s.t = 0;
        s.turned = true;
        // the hips, where the legs left them, on the way home (unfolded)
        s.x = 2 * TURN_X - s.x;
        s.vPush = 2.1 + 1.0 * s.turnQ;
        s.v = s.vPush;
        // the same attitude (on the back, head for home), held by the hips through the stream
        a.tumble = 0;
        a.bank = Math.PI;
        a.heading = -Math.PI / 2;
        g.fx.rings(new Vector3(TURN_X - 0.3, 0, poolLaneZ(s.lane)), 0.9, 2, 0.8);
        g.fx.burst("splash", new Vector3(TURN_X - 0.3, 0.05, poolLaneZ(s.lane)), s.c.isPlayer ? 26 : 12, 0.25, 0.8);
        if (s.c.isPlayer) {
            g.buzz("plant", s.c, 0.8);
            g.audio.splash(0.35);
            g.audio.submerge(true, s.c.playerIndex);
        }
    }

    /** Up to the surface and swimming: the breakout is best right as the glide falls to stroke speed. */
    private _breakout(s: Swimmer): void {
        const g = this.game;
        const a = s.a;
        s.phase = "swim";
        s.t = 0;
        a.bank = 0;
        a.pivot = null;
        a.anim.params.phase = s.c.isPlayer ? (s.lastSide === "left" ? 0 : 0.5) : s.strokePhase;
        s.strokeRate = 1 / IDEAL;
        s.catchBias = 0;
        a.play("swim", { fade: 0.25 });
        s.lastStroke = this.time;
        g.fx.burst("spray", new Vector3(worldX(s.x) - 0.3, 0.05, poolLaneZ(s.lane)), 10, 0.25, 0.9);
        if (!s.c.isPlayer) return;
        g.audio.submerge(false, s.c.playerIndex);
        const slot = this._slot(s);
        const tag = this._tag(s);
        const err = s.v - s.vCruise;
        // how long the glide had left to the line (the stream slows as exp(-0.3 t)): early or late
        const off = Math.log(Math.max(0.2, s.v) / (s.vCruise + 0.05)) / 0.3;
        const when = t(off > 0 ? "{s} s early" : "{s} s late", { s: Math.abs(off).toFixed(2) });
        const good = err <= 0.15 && err >= -0.05;
        this._breakGood = good;
        if (good) {
            s.v += 0.12;
            g.audio.perfect();
            g.hype.add(0.35, s.c);
            if (this.isP1(s.c)) this.bump("perfectBreakouts");
        }
        const word = good ? t("BREAKOUT") : err > 0.15 ? t("UP TOO SOON") : t("STAYED DOWN");
        const what = good ? t("Up as the glide fell to swimming speed") : err > 0.15 ? t("Still faster than you swim: hold the streamline longer") : t("The glide died under water: let go sooner");
        if (g.party && !this.practicing) {
            g.hud.popup(`${tag}${word} · ${when}`, slot.x, 50, good ? TONE.great : TONE.warn);
            this.logDecision(s.c, `${word} · ${when}`, what);
        } else this.decider(s.c, `${word} · ${when}`, what, good ? TONE.great : TONE.warn, 0.35);
        if (!g.party) g.hud.prompt(["left", "right"], tr("Stroke home · breathe before the 10 m mark, then HOLD IT to the wall"));
        g.hud.touch(["l", "r", "a"], t("BREATHE"));
    }

    private _playerStroke(s: Swimmer, dt: number): void {
        const g = this.game;
        const a = s.a;
        const since = this.time - s.lastStroke;
        // breathing
        s.o2 -= (dt / 6.5) * (s.surge ? SURGE_DRAIN : 1);
        if (s.breathing > 0) s.breathing -= dt;
        const ctl = g.controls(s.c);
        const slot = this._slot(s);
        const tag = this._tag(s);
        const dw = TURN_X - s.x;
        const toGo = TOUCH_X - s.x;
        const holdZone = s.turned && toGo < HOLD_ZONE;
        // Show where the last breath goes before committing to the sprint for the wall.
        if (s.turned && !s.breathPrompted && toGo < HOLD_ZONE + 2.8 && !holdZone) {
            s.breathPrompted = true;
            if (s.o2 < 0.8 && s.breathing <= 0) g.hud.popup(`${tag}${t("LAST BREATH")}`, slot.x, 46, TONE.info);
        }
        // the stroke ring's metronome: a dry tock on the instant the next stroke is due, scheduled
        // on the audio clock so it is never a frame late
        if (!ctl.bot) g.beat(`stroke:${s.c.id}:${s.lastStroke.toFixed(4)}`, s.lastStroke + IDEAL - this.time, (at) => g.audio.tock(TOCK[s.c.playerIndex ?? 1], g.players > 2 ? 0.045 : 0.07, at));
        // the final stretch: no breathing from the 10 m mark and the stroke surges while the air lasts
        if (holdZone && !s.surgeCalled) {
            s.surgeCalled = true;
            s.surge = s.o2 > 0.08;
            g.hud.popup(s.surge ? `${tag}${t("HOLD IT! SURGE")}` : `${tag}${t("NO AIR LEFT")}`, slot.x, 46, s.surge ? TONE.great : TONE.bad);
            if (s.surge) {
                g.audio.bandHush(3);
                if (this.isP1(s.c)) g.replay.mark(t("NO BREATH NOW"), { cam: "tele", slow: 0.6, hold: 0.8, core: 0.6 });
            }
        }
        // in the turn zone the action button is the flip, not a breath
        const turnZone = !s.turned && dw < FLIP_RING;
        if (turnZone) {
            if (ctl.pressed("action") || (ctl.bot && dw <= FLIP_AT + s.v * (dt - slipAt("flip", 2)))) {
                const err = dw - FLIP_AT;
                this._flip(s, clamp(1 - Math.abs(err) / 0.9, 0, 1));
                return;
            }
        }
        const botBreath = ctl.bot && s.breathing <= 0 && (holdZone ? s.o2 <= 0.02 : s.o2 < 0.3 || (s.turned && toGo < HOLD_ZONE + 2.4 && s.o2 < 0.8));
        const wantBreath = !turnZone && (ctl.pressed("action") || botBreath);
        if (wantBreath && s.breathing <= 0) {
            const good = s.o2 < 0.4;
            s.breathing = 0.35;
            s.o2 = 1;
            s.v *= good ? 0.97 : 0.88;
            s.breathSide = Math.sin(a.anim.params.phase * Math.PI * 2) > 0 ? -1 : 1;
            g.audio.blip(good ? 1.6 : 0.8);
            g.audio.breathe(good, s.c.playerIndex);
            if (holdZone && s.surge) {
                s.surge = false;
                s.v *= 0.94;
                g.hud.popup(`${tag}${t("BROKE THE HOLD")}`, slot.x, 52, TONE.warn);
            } else if (good) g.hud.popup(`${tag}${t("BREATH!")}`, slot.x, 52, TONE.info);
        }
        a.anim.params.aux = s.breathing <= 0 ? 0 : s.breathSide * Math.sin(Math.PI * s.breathing / 0.35);
        const outOfAir = s.o2 <= 0;
        if (outOfAir) {
            s.o2 = 0;
            s.surge = false;
            if (!s.gasped && s.c.isPlayer) {
                s.gasped = true;
                if (this.isP1(s.c)) this.bump("outOfAir");
                a.setExpression("gasp");
                this._blooper(s, "gasp", { cam: "tele", slow: 0.45, hold: 1.4 });
            }
            if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) g.hud.popup(`${this._tag(s)}${t("NEED AIR!")}`, slot.x, 52, TONE.bad);
        }
        g.hud.oxygen(s.o2, s.o2 < 0.4 && Math.floor(this.time * 6) % 2 === 0, slot.key);
        // strokes
        const mash = ctl.bot ? (since >= IDEAL + slipAt(`stroke:${s.lastStroke.toFixed(3)}`) ? { side: "x" } : null) : ctl.pressed("left") ? { side: "left" } : ctl.pressed("right") ? { side: "right" } : null;
        const w = g.hype.windowFor(s.c);
        if (mash) {
            const ratio = since / IDEAL;
            const sameSide = mash.side !== "x" && mash.side === s.lastSide;
            let q = strokeGrade(since, sameSide, w);
            if (s.c.isPlayer) {
                s.streak = q >= 1 ? s.streak + 1 : 0;
                if (this.isP1(s.c)) this.stats.bestStreak = Math.max(this.stats.bestStreak ?? 0, s.streak);
                if (q >= 1 && s.streak % 4 === 0) g.hype.add(0.5, s.c);
            }
            if (outOfAir) q *= 0.45;
            if (ratio < 0.7) s.v *= 0.97;
            s.v += STROKE_GAIN * q * (s.surge ? SURGE : 1);
            s.lastStroke = this.time;
            s.lastSide = mash.side === "x" ? (s.lastSide === "left" ? "right" : "left") : (mash.side as "left" | "right");
            s.strokeRate = clamp(1 / Math.max(0.05, since), 0.8, 3.5);
            if (!sameSide) {
                const armPhase = s.lastSide === "left" ? 0 : 0.5;
                const phase = a.anim.params.phase + (dt * s.strokeRate) / 2;
                s.catchBias = clamp(Math.round(phase - armPhase) + armPhase - phase, -0.09, 0.09);
            }
            g.audio.stroke(q, s.lastSide, s.c.playerIndex);
            g.buzz(q >= 1 ? "step" : "scuff", s.c);
            // The return length runs toward the start. Both the wake and the hand swap sides.
            const dir = s.turned ? -1 : 1;
            const hand = poolLaneZ(s.lane) + (s.lastSide === "left" ? -0.24 : 0.24) * dir;
            g.fx.burst("splash", new Vector3(worldX(s.x) + dir * 0.6, 0.05, hand), q >= 1 ? 7 : 13, 0.15, 0.6);
            // (a crowded pool has enough being shouted: the ring says it for them)
            if (q >= 1 && s.streak % (g.players > 2 ? 12 : 4) === 0) g.hud.popup(`${tag}${t("{n} IN TIME", { n: s.streak })}`, slot.x, 58, TONE.great);
            else if (!outOfAir && q < 1) {
                const cue = sameSide ? t("ALTERNATE") : ratio < 1 ? t("EARLY") : t("LATE");
                g.hud.popup(`${tag}${cue}`, slot.x, 58, TONE.warn);
            }
        }
        // arms turn at the current stroke tempo (one stroke = half a cycle); slows if idle
        if (since > 1) s.strokeRate = Math.max(0.6, s.strokeRate - dt * 2);
        // Bleed timing drift away over the catch, never reversing the swimmer's arm.
        const nudge = Math.max(-dt * s.strokeRate * 0.4, s.catchBias * (1 - Math.exp(-dt * 13)));
        s.catchBias -= nudge;
        a.anim.params.phase += (dt * s.strokeRate) / 2 + nudge;
        a.effort = clamp(s.v / 2.6, 0, 1);
        if (turnZone) {
            // the flip ring: fills as the wall comes up, lit where the flip lands feet-first on it
            const p = (d: number) => clamp(1 - (d - 0.2) / (FLIP_RING - 0.2), 0, 1);
            g.hud.ring(p(dw), p(FLIP_AT + 0.4), p(FLIP_AT - 0.4), t("FLIP"), true, slot.key, slot.x);
            if (!g.party) g.hud.prompt(["action"], tr("FLIP! Tumble as the ring lights · feet onto the wall"));
            g.hud.touch(["l", "r", "a"], t("FLIP"));
            return;
        }
        const ratio = (this.time - s.lastStroke) / IDEAL;
        const start = 1 - STROKE_EARLY * w;
        const end = 1 + STROKE_LATE * w;
        const next = short(s.lastSide === "left" ? "right" : "left", g.controls(s.c).channel);
        const label = `${next} ${s.surge ? t("SURGE") : (s.v * 3.6).toFixed(1)}`;
        g.hud.ring(clamp(ratio, 0, 1.4) / 1.4, start / 1.4, end / 1.4, label, ratio >= start && ratio <= end, slot.key, slot.x);
    }

    private _touch(s: Swimmer): void {
        const g = this.game;
        this._finishOrder.push(s);
        // goggles back up on the cap: the face is free to react to the board
        s.a.setGoggles(false);
        const place = this._finishOrder.length;
        g.fx.burst("splash", new Vector3(POOL.startX + 0.5, 0.1, poolLaneZ(s.lane)), 30, 0.3);
        g.fx.rings(new Vector3(POOL.startX + 0.6, 0, poolLaneZ(s.lane)), 0.9, 2, 0.9);
        if (s.c.isPlayer && s.surge) {
            g.hud.popup(`${this._tag(s)}${t("NO BREATH TO THE WALL!")}`, this._slot(s).x, 44, TONE.great);
            g.hype.add(0.5, s.c);
            if (this.isP1(s.c)) this.bump("heldToWall");
        }
        // the replay ends on the first human hand on the wall (either player's, in a party)
        if (g.party ? s.c.isPlayer && this._touchAt === null : this.isP1(s.c)) {
            this._touchAt = g.replay.time;
            g.replay.mark(place === 1 ? t("FIRST TO THE WALL") : t("THE TOUCH"), { cam: "tele", slow: 0.3, hold: 1.4, core: 0.9, fx: () => g.audio.splash(0.5) });
        }
        if (place === 1) {
            g.audio.cheer(1.1, 3.5);
            g.audio.applause(4, 1);
            this.pool.crowd.cheer(1.2, 0.5);
            const cm = g.commentary;
            cm.say(s.c.isPlayer ? t("{name} touches first! {time}!", { name: cm.name(s.c), time: s.time.toFixed(2) }) : t("{name} gets the touch, {time}.", { name: cm.call(s.c), time: s.time.toFixed(2) }), 5, 3.2);
        }
        if (s.c.isPlayer) {
            const slot = this._slot(s);
            g.hud.hideRing(slot.key);
            g.hud.hideOxygen(slot.key);
            if (!this._humans.some((h) => h.phase !== "done")) {
                g.hud.hidePrompt();
                g.hud.touch(null);
            }
            g.hud.hideRacePos();
            if (place === 1) g.impact("heavy", { flash: true, stop: false });
            if (g.party) g.hud.home(s.c.playerIndex ?? 1, place, s.time.toFixed(2));
            else {
                g.hud.place(place, s.time.toFixed(2));
                g.hud.clock(s.time.toFixed(2), t("FINAL"));
            }
        }
        if (!this._slowDone && place === 1) {
            this._slowDone = true;
            g.slowMo(0.3, 0.5);
        }
        g.hud.leaderboard(
            t("TOUCH"),
            this._finishOrder.map((x) => ({ flag: this.flag(x.c), name: this.short(x.c), value: x.time.toFixed(2), me: x.c.isPlayer, seat: this.seatOf(x.c) }))
        );
    }
}
