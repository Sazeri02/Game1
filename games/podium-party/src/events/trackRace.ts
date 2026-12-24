import { slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { query } from "../debug";
import { InstancedMesh, Vector3, type Mesh } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import { BLOOPERS, type BlooperId } from "../game/bloopers";
import { CELEBRATIONS, DISAPPOINTMENTS, faceplantPitch, type ClipName } from "../anim/clips";
import type { Game } from "../game/game";
import { flagDataUrl, lastName } from "../game/nations";
import type { Competitor, EventInfo } from "../game/types";
import { EVENTS_LAYOUT, TRACK, TRACK_WIDTH, laneZ } from "../world/layout";
import { RacePace } from "../world/broadcast";
import { PALETTE } from "../engine/look";
import { buildHurdle, buildStartingBlock } from "../world/props";
import { LESSON, companySpeed } from "./debut";
import { GHOST_LANE, GhostFigure, introduce, type Course } from "./ghost";
import { markOf, Tracer } from "../game/ghosts";
import { SportEvent, clamp, difficultyFactor, noise, pureRacing, runStrideLength, type Tagged } from "./base";
import { StrideRunner, type StrideEvent } from "./stride";
import { crossing, DIP_LEN, DIP_PEAK } from "./timing";
import { StrideRibbon } from "../ui/stride";
import { TONE, seatTag } from "../ui/tone";
import { trait } from "../game/rivals";
import { loud, say, t, tr } from "../text/t";

/** A party's camera frames everyone within this many metres of whoever leads them. */
const PACK = 13;
/** Seconds of head-to-head margin the booth will still quote in hundredths (see Commentary.margin). */
const MARGIN_CAP = 2;

/** Test harness: the bot holds its jumps (`?skim=1` clean take-offs, `?skim=2` greedy ones, `?skim=3` held past the bar). */
const BOT_SKIM = __PP_DEBUG__ ? Number(query("skim") ?? 0) : 0;

/** On the way down, or sat on something: the legs are out of the player's hands until it is over. */
interface Fall {
    clip: ClipName;
    t: number;
    dur: number;
    /** How fast the ground takes the speed off (1/s). */
    drag: number;
}

interface Runner {
    c: Competitor;
    a: Athlete;
    lane: number;
    dist: number;
    speed: number;
    started: boolean;
    reaction: number;
    finished: boolean;
    time: number;
    dq: boolean;
    // AI
    vmax: number;
    tau: number;
    // hurdles
    next: number;
    jumping: boolean;
    jumpFrom: number;
    jumpLen: number;
    /** flight fraction at the top of the arc: over the bar on a clean take-off */
    jumpApex: number;
    /** visual height of the arc, eased between skim and clear */
    jumpLift: number;
    /** a clipped barrier falls when the lead heel or trail knee reaches it: the distance that happens at */
    clipAt: number;
    clipHard: boolean;
    /** ...astride it */
    sit: boolean;
    /** hurdles risk play: 1 = still holding the jump key, 2 = skimming, 0 = off */
    skim: number;
    skimErr: number;
    /** How far from the right place they took off, in words. */
    out: string;
    /** Last take-off band drawn, in metres. SHOWTIME can change it during the approach. */
    jumpWindow?: number;
    stumble: number;
    dip: number;
    celebrated: boolean;
    /** the player picked a celebration after the line: it owns the clip from here */
    posed?: boolean;
    /** Heading to turn toward once finished (to the cameras and the main stand). */
    turnTo?: number;
    lastFoot: number;
    /** humans only: the beat, the lean and the momentum they build */
    stride: StrideRunner | null;
    ribbon: StrideRibbon | null;
    /** the animation phase when the run began (the stride then drives it) */
    phase0: number;
    falseStarts: number;
    /** playing to the crowd (player hold-to-showboat, or the Showboat rival) */
    showing: boolean;
    /** block coil 0..1 (hold ACTION in "set"), seconds held at full, and the coil when the gun fired */
    coil: number;
    coilHeld: number;
    coiled: boolean;
    /** hurdles: foot strikes since the last landing, and clean 3-stride barriers in a row */
    cadence: number;
    rhythm: number;
    /** the step count at the last landing (foot strikes are counted from it) */
    landStep: number;
    /** the dip at the line: used once, and how far out it began (m) */
    dipUsed: boolean;
    dipFrom: number;
    fall: Fall | null;
    /** beats missed on the trot, and hurdles hit so far */
    scuffs: number;
    knocks: number;
    /** a race has room for one of each */
    done: Set<BlooperId>;
    /** the hurdle that came along (hurdles, humans) */
    worn: Mesh | null;
}

/** Block coil: fill rate (per second), the sweet band, and how long you can sit at full. */
const COIL = { rate: 1.5, sweet: 0.72, hold: 0.9, shake: 0.45 } as const;
/** A reaction under this is anticipation, not reaction: recalled as a false start. */
const MIN_REACTION = 0.1;
/** Hurdles skim arc: let go of the held jump while over the barrier (flight fraction). */
const SKIM = [0.38, 0.56] as const;
const JUMP_GAUGE = 6;
const JUMP_IDEAL = 2;
const JUMP_WINDOW = 0.38;

const HURDLE_VIS_HEIGHT = 0.78;
/** Flight arc heights (m): a clean clearance carries the lead heel and trail knee over the bar; a skim barely. */
const CLEAR_LIFT = 0.52;
const SKIM_LIFT = 0.45;
/** The lead heel crosses the bar this far ahead of the hips, the trail knee this far behind. */
const HEEL_REACH = 0.5;
const KNEE_TRAIL = 0.1;
/** A hanging trail leg catches the bar with its shin, this far behind the hips. */
const SHIN_TRAIL = 0.25;

export class TrackRace extends SportEvent {
    private readonly _crossings: Runner[] = [];
    private readonly _hurdles: boolean;
    private readonly _length: number;
    private readonly _startX: number;
    private readonly _runners: Runner[] = [];
    private readonly _props: Mesh[] = [];
    private readonly _hurdleMeshes: InstancedMesh[][] = [];
    private readonly _knocked = new Map<InstancedMesh, number>();
    private _gun = -1;
    private _phase: "pre" | "marks" | "set" | "race" | "post" = "pre";
    private _falseStarts = 0;
    private _clockText = "";
    private _raceTime = 0;
    private _finishOrder: Runner[] = [];
    private _slowDone = false;
    private _showHinted = false;
    private _dipHinted = false;
    private _pace: RacePace | null = null;
    /** running-order chip refresh timer and the last place shown */
    private _posT = 0;
    private _lastPlace = 0;
    private readonly _tracer: Tracer;
    private _ghost: GhostFigure | null = null;
    private _ghostAt = 0;

    constructor(game: Game, info: EventInfo, field: Competitor[], hurdles: boolean) {
        super(game, info, field);
        this._hurdles = hurdles;
        this._length = hurdles ? 110 : 100;
        this._startX = hurdles ? EVENTS_LAYOUT.hurdles.startX : EVENTS_LAYOUT.sprint.startX;
        this._tracer = new Tracer(this._length);
    }

    /** The camera's human (player 1). */
    private get _me(): Runner | undefined {
        return this._runners.find((r) => r.c.isPlayer);
    }

    public override get together(): boolean {
        return true;
    }

    private get _humans(): Runner[] {
        return this._runners.filter((r) => r.c.isPlayer);
    }

    private _tag(r: Runner): string {
        return this.game.party && r.c.playerIndex ? `${seatTag(r.c.playerIndex)} ` : "";
    }

    protected setup(): void {
        const game = this.game;
        // side by side in seat order in the middle of the track, the rest of the field around them
        const seats = [[4], [4, 5], [3, 4, 5], [3, 4, 5, 6]][game.players - 1];
        const racing = !game.party && game.ghost?.event === this.info.id ? game.ghost : null;
        const lanes = [...seats, ...[4, 5, 3, 6, 2, 7, 1, 8].filter((l) => !seats.includes(l) && !(racing && l === GHOST_LANE))];
        const order = this.field.slice().sort((a, b) => (a.isPlayer !== b.isPlayer ? (a.isPlayer ? -1 : 1) : a.isPlayer ? (a.playerIndex ?? 1) - (b.playerIndex ?? 1) : b.skill - a.skill));
        const diff = difficultyFactor(game);
        order.forEach((c, i) => {
            const a = this.ath(c);
            const lane = lanes[i];
            a.setVisible(true);
            a.setBib(String(lane));
            a.teleport(new Vector3(this._startX - 1.6, 0, laneZ(lane)), Math.PI / 2);
            a.play("ready", { fade: 0, time: chance() * 3 });
            a.setExpression("determined");
            const skill = c.skill;
            const base = this._hurdles ? 7.95 + diff * 0.35 : 9.95 + diff * 0.55;
            // rival personas shape the race: fast starters get away but fade, closers surge late
            const start = trait(c, "start");
            const fin = trait(c, "finish");
            this._runners.push({
                c,
                a,
                lane,
                dist: 0,
                speed: 0,
                started: false,
                reaction: Math.max(0.105, 0.12 + (1 - skill) * 0.09 + chance() * 0.04 - start * 0.022),
                finished: false,
                time: 0,
                dq: false,
                vmax: base + skill * (this._hurdles ? 1.3 : 1.55) + noise() * 0.12 - start * 0.08 + fin * 0.04,
                tau: Math.max(0.78, 1.05 + (1 - skill) * 0.35 - start * 0.12),
                next: 0,
                jumping: false,
                jumpFrom: 0,
                jumpLen: 3.4,
                jumpApex: 0.5,
                jumpLift: CLEAR_LIFT,
                clipAt: -1,
                clipHard: false,
                sit: false,
                skim: 0,
                skimErr: 9,
                out: "",
                stumble: 0,
                dip: 0,
                celebrated: false,
                lastFoot: 0,
                stride: c.isPlayer ? this._newStride(c) : null,
                ribbon: null,
                phase0: 0,
                falseStarts: 0,
                showing: false,
                coil: 0,
                coilHeld: 0,
                coiled: false,
                cadence: -1,
                rhythm: 0,
                landStep: 0,
                dipUsed: false,
                dipFrom: 0,
                fall: null,
                scuffs: 0,
                knocks: 0,
                done: new Set(),
                worn: null,
            });
        });
        // starting blocks
        for (let l = 1; l <= 8; l++) {
            const b = buildStartingBlock(game.scene);
            b.position.set(this._startX, 0, laneZ(l));
            this._props.push(b);
        }
        // hurdles
        if (this._hurdles) {
            const H = EVENTS_LAYOUT.hurdles;
            const src = buildHurdle(game.scene, HURDLE_VIS_HEIGHT);
            src.isVisible = false;
            this._props.push(src);
            game.renderer.addShadowCaster(src);
            for (let l = 1; l <= 8; l++) {
                const row: InstancedMesh[] = [];
                for (let i = 0; i < H.count; i++) {
                    const inst = src.createInstance(`h${l}-${i}`);
                    inst.position.set(this._startX + H.first + i * H.spacing, 0, laneZ(l));
                    row.push(inst);
                }
                this._hurdleMeshes[l] = row;
            }
            // one each, in case it comes to that: round the neck like a yoke
            for (const r of this._humans) {
                const m = buildHurdle(game.scene, 0.62, 0.86);
                m.parent = r.a.node("chest");
                m.position.set(0, -0.5, 0.14);
                m.rotation.set(0, Math.PI / 2, 0.12);
                m.setEnabled(false);
                r.worn = m;
                this._props.push(m);
            }
        }
        // broadcast pace lines: the game record, and your best, sweeping down the lanes
        const rec = game.save.record(this.info.id).value;
        const pb = game.party ? undefined : game.save.data.personalBests[this.info.id];
        this._pace = new RacePace(
            game.scene,
            [
                { spec: { id: "record", label: say("Record pace"), value: rec.toFixed(2), at: 0, color: PALETTE.butter }, total: rec },
                ...(!racing && pb !== undefined && isFinite(pb) && pb > rec + 0.05 ? [{ spec: { id: "best", label: say("Your best"), value: pb.toFixed(2), at: 0, color: "#49c2b4" }, total: pb }] : []),
            ],
            { z0: TRACK.radius - 0.05, z1: TRACK.radius + TRACK_WIDTH + 0.05, y: 0.035, tagScale: game.party ? 0.95 : 0.62, tagFar: game.party },
            { startX: this._startX, length: this._length, tau: this._hurdles ? 1.35 : 1.15, react: 0.15 }
        );
        if (racing) this._ghost = new GhostFigure(game, racing, this._length, this._ghostRun(), "track");
        game.stadium.drawClock(game.stadium.finishClock, "0.00");
        for (const s of game.stadium.screens) game.stadium.drawScreen(s, loud(this.info.name), say("FINAL"), this.info.color);
        game.stadium.crowd.excitement = 0.35;
    }

    private _newStride(c: Competitor): StrideRunner {
        return new StrideRunner(this._hurdles ? 10 : 11.9, this.game.controls(c).bot, this._hurdles ? 0.7 : 1);
    }

    /** Down the next lane from memory, over whatever is in the way. */
    private _ghostRun(): Course {
        const z = laneZ(GHOST_LANE);
        const H = EVENTS_LAYOUT.hurdles;
        return (a, d, _at, dt) => {
            const p = a.anim.params;
            a.heading = Math.PI / 2;
            a.position.set(this._startX + d, 0, z);
            if (d <= 0) {
                this._ghostAt = 0;
                a.play("blocks", { fade: 0 });
                p.amount = 0;
                return;
            }
            const v = dt > 0 ? (d - this._ghostAt) / dt : 0;
            this._ghostAt = d;
            const n = Math.round((d - H.first) / H.spacing);
            const u = this._hurdles && n >= 0 && n < H.count ? (d - (H.first + n * H.spacing - JUMP_IDEAL)) / 3.5 : -1;
            if (u > 0 && u < 1) {
                a.play("hurdle", { fade: 0.08 });
                p.amount = u;
                a.position.y = Math.sin(u * Math.PI) * CLEAR_LIFT;
                return;
            }
            a.play("run", { fade: 0.12 });
            p.drive = 0.7 * clamp(1 - d / 18, 0, 1);
            p.speed = clamp(v / 10.5, 0, 1);
            p.strideDistance = runStrideLength(v);
            p.phase += (v * dt) / p.strideDistance;
        };
    }

    protected override traced(): ReturnType<SportEvent["traced"]> {
        const one = this._runners.find((r) => this.isP1(r.c));
        const trace = one && !one.dq ? this._tracer.finish(one.time) : null;
        return { ...(trace && { trace }), ...(this._ghost && { ghost: { name: this._ghost.ghost.name, mark: markOf(this._ghost.ghost) } }) };
    }

    /** A recall: everyone back to the blocks as if the gun had never fired. */
    private _resetForRestart(): void {
        for (const r of this._runners) {
            if (r.dq) continue;
            r.dist = 0;
            r.speed = 0;
            r.started = false;
            r.finished = false;
            r.time = 0;
            r.next = 0;
            r.jumping = false;
            r.stumble = 0;
            r.dip = 0;
            r.dipUsed = false;
            r.cadence = -1;
            r.rhythm = 0;
            r.coil = 0;
            r.coilHeld = 0;
            r.coiled = false;
            r.showing = false;
            r.fall = null;
            r.scuffs = 0;
            r.knocks = 0;
            r.done.clear();
            r.worn?.setEnabled(false);
            r.a.position.y = 0;
            if (r.c.isPlayer) r.stride = this._newStride(r.c);
        }
        this._finishOrder = [];
        this._tracer.reset();
        this._gun = -1;
        this._phase = "pre";
        this.game.hud.speedlines(0);
    }

    public dispose(): void {
        for (const row of this._hurdleMeshes) row?.forEach((h) => h.dispose());
        for (const p of this._props) {
            this.game.renderer.removeShadowCaster(p);
            p.dispose();
        }
        this.game.hud.speedlines(0);
        this._pace?.dispose();
        this._ghost?.dispose();
    }

    /** The beat, found on the spot before anybody says "marks": five clean strides, or eleven seconds of trying. */
    private async _lesson(): Promise<void> {
        const g = this.game;
        const cm = g.commentary;
        const me = this._me;
        if (!me) return;
        const p = me.a.position;
        const ctl = g.controls(me.c);
        g.cam.shot({ position: new Vector3(p.x + 6.4, 1.9, p.z + 4.6), target: new Vector3(p.x + 0.6, 1.0, p.z), fov: 0.62 }, true);
        g.cam.shot({ position: new Vector3(p.x + 3.5, 1.35, p.z + 2.5), target: new Vector3(p.x + 0.2, 0.92, p.z), fov: 0.62 });
        cm.say(say("Good evening, and welcome to the Summer Games. There is a new face in lane four."), 3, 3.4);
        const ribbon = (me.ribbon = new StrideRibbon({ leanGauge: false, seat: null }));
        g.hud.custom("stride1", ribbon.el);
        g.hud.prompt(["left", "right"], tr("Warm up on the spot. Tap each key as it reaches the line"));
        g.hud.touch(["l", "r"]);
        const legs = this._newStride(me.c);
        if (__PP_DEBUG__) (window as any).__legs = legs;
        // a beat and a half of room before the first one arrives
        legs.steps = -2.4;
        ctl.consumeMash();
        me.a.play("run", { fade: 0.25 });
        const t0 = this.time;
        let last = t0;
        let clean = 0;
        let ragged = 0;
        await this.until(() => {
            const dt = this.time - last;
            last = this.time;
            legs.lag = g.lag;
            legs.window = g.hype.windowFor(me.c);
            ctl.consumeMash();
            for (const e of legs.update(dt, { left: ctl.pressed("left"), right: ctl.pressed("right"), lean: false }, { effort: LESSON.effort, leanAllowed: false })) {
                if (e.kind !== "plant") continue;
                ribbon.result(e.beat, e.grade, e.err);
                if (e.grade === "perfect" || e.grade === "good") {
                    clean++;
                    g.buzz("step", me.c);
                    g.audio.blip(0.9 + clean * 0.13);
                    g.stadium.crowd.cheer(0.2 + clean * 0.1, 0.2);
                    if (clean === 2) cm.say(cm.pick([say("There it is. Left, right, left."), say("That's the one. Keep it coming.")]), 2, 2.2, "babs");
                } else if (++ragged === 3 && clean < 2) {
                    g.hud.prompt(["left", "right"], tr("Wait for the key to slide up to the line, then tap it. Left, right, left"));
                    cm.say(say("No rush. The beat comes to you."), 2, 2.4, "babs");
                }
            }
            ribbon.update(dt, legs, say("{n} of {of}", { n: Math.min(clean, LESSON.clean), of: LESSON.clean }));
            const n = Math.floor(legs.steps) + 1;
            if (n >= 1) g.beat(`warm:${n}`, (n - legs.steps) / legs.cadence, (at) => g.audio.step(0.8, at));
            me.a.anim.params.phase = (legs.steps - 1) / 2;
            me.a.anim.params.speed = 0.45;
            me.a.anim.params.strideDistance = 1.2;
            return clean >= LESSON.clean || this.time - t0 > LESSON.longest;
        });
        cm.say(clean >= LESSON.clean ? cm.pick([say("That is the beat. The rest is doing it quicker."), say("And that is running. Everything else is decoration.")]) : say("We'll call that a warm-up. It makes more sense at speed."), 3, 2.6, clean >= LESSON.clean ? "ray" : "babs");
        if (__PP_DEBUG__) delete (window as any).__legs;
        g.audio.cheer(0.5, 1.4);
        g.hud.hidePrompt();
        me.a.play("ready", { fade: 0.3 });
        me.a.setExpression("happy");
        await this.wait(0.9);
    }

    // ------------------------------------------------------------------ script
    protected async script(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        const sx = this._startX;
        const midZ = laneZ(4.5);
        g.cam.shot({ position: new Vector3(sx + 9, 2.2, laneZ(1) - 6), target: new Vector3(sx - 1.5, 1.0, midZ), fov: 0.72 }, true);
        hud.badge(this.info, this._debut ? say("Opening race") : say("Final"));
        if (this._debut) await this._lesson();
        else await this.showIntro();

        // ---- lane introductions
        let skip = g.brisk === "all";
        if (!this._debut) hud.skip();
        for (const r of this._debut ? [] : this._runners.slice().sort((a, b) => a.lane - b.lane)) {
            const p = r.a.position;
            g.cam.shot({ position: new Vector3(p.x + 3.2, 1.45, p.z + 1.3), target: new Vector3(p.x, 1.25, p.z), fov: 0.7 });
            r.a.play(r.c.isPlayer ? "wave" : chance() < 0.5 ? "wave" : "celebrateFlex", { fade: 0.3 });
            r.a.setExpression(r.c.isPlayer ? "joy" : "happy");
            r.a.lookAt(g.cam.position.clone());
            const seat = g.party ? r.c.playerIndex : undefined;
            hud.lowerThird(String(r.lane), flagDataUrl(r.c.nation, 66, 44), r.c.name, this.introNote(r.c), seat);
            g.audio.blip(0.8);
            let t = 0;
            await this.until(() => {
                t += g.realDt;
                if (g.input.anyAction) skip = true;
                return skip || t > 1.0;
            });
            r.a.play("ready", { fade: 0.4 });
            r.a.setExpression("determined");
            r.a.lookAt(null);
            if (skip) break;
        }
        hud.hideLowerThird();
        hud.hideSkip();
        for (const r of this._runners) {
            r.a.play("ready", { fade: 0.3 });
            r.a.setExpression("determined");
            r.a.lookAt(null);
        }

        // ---- start procedure (repeats after a false start)
        for (;;) {
            const ok = await this._startProcedure();
            if (ok) break;
        }

        // ---- the race runs in tick(); wait for everyone to finish
        await this.until(() => this._runners.every((r) => r.finished || r.dq));
        await this.wait(1.2);
        this._phase = "post";
        await this._raceReplay();
        // celebrate & show results
        const winner = this._finishOrder[0];
        // your moment: a podium finish earns a few seconds to play to the crowd
        const mine = this._humans.find((h) => this.isP1(h.c) && !h.dq && h.finished);
        const myPlace = mine ? this._finishOrder.indexOf(mine) : -1;
        const celebrate = !!mine && !g.party && myPlace >= 0 && myPlace < 3;
        const star = celebrate ? mine! : winner;
        // the broadcast cuts to the star from in front, the crowd behind them
        g.cam.follow(
            () => {
                const p = star.a.position;
                // a raised telephoto from beyond the line: the rest of the field stays beside, not in front
                return { position: new Vector3(p.x + 7.5, 2.1, p.z + 1.6), target: new Vector3(p.x, 1.0, p.z), fov: 0.46 };
            },
            true,
            2.2,
            4
        );
        const board = this._finishOrder.map((r) => ({ name: this.short(r.c), value: r.time.toFixed(2), color: r.c.isPlayer ? TONE.great : undefined }));
        g.stadium.drawScreensList(say("{name} RESULTS", { name: this.info.name }), board);
        if (celebrate) g.hud.prompt(["left", "right", "action"], myPlace === 0 ? tr("Celebrate! Play to the crowd") : tr("Wave to the crowd"));
        const t0 = this.time;
        let moves = 0;
        await this.until(() => {
            if (celebrate && moves < 4) {
                const ctl = g.controls(mine!.c);
                const pick: ClipName | null = ctl.pressed("left") ? "celebrateFlex" : ctl.pressed("right") ? "celebrateDance" : ctl.pressed("action") ? (moves % 2 ? "celebrateJump" : mine!.c.appearance.party ?? "celebrateAirplane") : null;
                if (pick) {
                    const a = mine!.a;
                    // stop jogging it out and turn to the cameras, so the move is not overridden
                    mine!.posed = true;
                    mine!.celebrated = true;
                    if (mine!.turnTo === undefined) mine!.turnTo = 1.2;
                    a.play(myPlace === 0 ? pick : moves % 2 ? "wave" : pick, { fade: 0.18 });
                    a.setExpression("joy");
                    a.squash(0.14);
                    g.stadium.crowd.cheer(0.9 + 0.15 * moves, 0.5);
                    g.audio.cheer(1 + 0.1 * moves, 2);
                    g.cameraFlashes(18 + moves * 8, 1.2);
                    if (moves === 0) {
                        // the crowd remembers: a little momentum carried into the next event
                        g.hype.add(myPlace === 0 ? 0.6 : 0.3);
                        g.hud.popup(myPlace === 0 ? say("CROWD PLEASER!") : say("THEY LOVE YOU!"), 50, 38, TONE.great);
                        g.commentary.say(g.commentary.pick([say("Listen to them!"), say("Soak it up!"), say("The crowd is with you!")]), 2.5);
                    }
                    moves++;
                }
            }
            return this.time - t0 > (celebrate ? 3.8 : 3.2);
        });
        if (celebrate) g.hud.hidePrompt();
        const rows = this._runners.map((r) => ({
            competitor: r.c,
            value: r.dq ? NaN : r.time,
            note: r.dq ? say("DQ") : r.c.isPlayer ? say("Reaction {s}s", { s: r.reaction.toFixed(3) }) : undefined,
        }));
        this.finish(rows);
    }

    /** Somebody's first race: only the beat to think about. */
    private readonly _debut = this.game.debut;
    /** The last thing that went wrong, and when (take time): the replay leads with the funny failure. */
    private _oops: { at: number; r: Runner; id: BlooperId } | null = null;
    /** Replay time the replayed human crossed the line (a party waits on the slower player, so the take runs on). */
    private _lineAt: number | null = null;
    /** a human who started inside MIN_REACTION of the gun (handled by the start procedure) */
    private _recall: Runner | null = null;

    /**
     * The director's replay of your race: the finish if it went to plan, or the pratfall if it
     * didn't (somebody falling over is always the more replayable moment).
     */
    private async _raceReplay(): Promise<void> {
        const g = this.game;
        // a party replays the head-to-head: the camera stays with whoever got there first
        const done = this._humans.filter((h) => !h.dq && h.finished).sort((a, b) => this._finishOrder.indexOf(a) - this._finishOrder.indexOf(b));
        const oops = this._oops;
        const mine = oops ? oops.r : g.party ? done[0] : done.find((h) => this.isP1(h.c));
        if (!mine || !g.replay.hasTake) {
            g.replay.cancel();
            return;
        }
        const place = this._finishOrder.indexOf(mine);
        const cm = g.commentary;
        const other = g.party && !oops ? done[1] : undefined;
        const w = mine.c.playerIndex ?? 1;
        const l = other?.c.playerIndex;
        const lanes = ["", "", say("Two"), say("Three"), say("Four")][g.players];
        const close = [place - 1, place + 1].some((i) => this._finishOrder[i] && Math.abs(this._finishOrder[i].time - mine.time) < 0.08);
        // past MARGIN_CAP the next player had stopped racing: no silly numbers from the booth
        const gap = other ? cm.margin(other.time - mine.time, MARGIN_CAP) : null;
        const lines = other
            ? gap
                ? [say("Player {winner} by {gap}. Watch the lean.", { winner: w, gap }), say("Here's where Player {winner} got the better of Player {loser}.", { winner: w, loser: l }), say("{n} lanes, one sofa. Player {winner} has the bragging rights.", { n: lanes, winner: w })]
                : [say("Player {winner} by a distance. Player {loser} is still looking for the beat.", { winner: w, loser: l }), say("Player {winner} wins it going away. That was not a close one, Babs.", { winner: w }), say("Player {winner} had time to wave. Watch the lean anyway.", { winner: w })]
            : oops
            ? [BLOOPERS[oops.id].what]
            : place === 0
              ? [say("Stride for stride, then the lean. That is how you win a race."), say("First to the line. Watch the last three strides."), say("And that's the gold. Here's the lean at the line.")]
              : place < 3
                ? [close ? say("Close at the line. Watch the finish again.") : say("On the podium. Watch the finish again."), say("A podium, and a story. Here's how it unfolded."), say("The last ten metres, one more time.")]
                : [say("Another look at the finish."), say("The wind-down is the best part. Here it is again."), say("Not your day, but a lovely stride. Replay.")];
        await g.replay.play({
            focus: mine.a,
            reel: { event: this.info.id, score: 1 + (oops ? 2.6 : place === 0 ? 2.2 : place < 3 ? 1.2 : 0) + (close ? 0.8 : 0) + Math.min(1, g.hype.valueFor(mine.c) * 0.15) },
            title: `${say(this.info.name)} · ${g.party ? `P${w} ` : ""}${mine.finished && !mine.dq ? mine.time.toFixed(2) : say("no time")}`,
            sub: cm.pick(lines),
            dist: 9,
            // the cameras stay on the inside of the officials' tents and the photo-finish tower
            frame: (mode) => {
                const p = mine.a.position;
                const z = laneZ(8) + 2.7;
                if (oops) {
                    // whoever is down is down among seven other pairs of legs: look over the top of them
                    if (mode === "lead") return { position: new Vector3(p.x + 5.4, 2.5, p.z + 1.7), target: new Vector3(p.x + 0.2, 0.85, p.z), fov: 0.52 };
                    if (mode === "close") return { position: new Vector3(p.x + 2.5, 3, p.z + 3.5), target: new Vector3(p.x + 0.35, 0.72, p.z), fov: 0.62 };
                    return { position: new Vector3(p.x + 3, 3.2, p.z + 5.6), target: new Vector3(p.x + 1, 0.95, p.z), fov: 0.6 };
                }
                if (mode !== "tele" || p.z + 9 <= z) return null;
                return { position: new Vector3(p.x + 3.2, 1.7, z), target: new Vector3(p.x + 1.6, 1, p.z), fov: 2 * Math.atan((Math.tan(0.25) * 9) / (z - p.z)) };
            },
            ...(oops
                ? { from: oops.at - 1.6, to: oops.at + 3, only: loud(BLOOPERS[oops.id].name) }
                : g.party && this._lineAt !== null
                  ? { from: this._lineAt - 5.8, to: this._lineAt + 0.7 }
                  : { last: 6.5, tail: 0.7 }),
        });
    }

    private async _startProcedure(): Promise<boolean> {
        const g = this.game;
        const hud = g.hud;
        const sx = this._startX;
        // place in blocks
        for (const r of this._runners) {
            if (r.dq) continue;
            r.a.teleport(new Vector3(sx - 0.05, 0, laneZ(r.lane)), Math.PI / 2);
            r.a.anim.params.amount = 0;
            r.a.play("blocks", { fade: 0.6 });
            r.a.setExpression("determined");
        }
        const live = this._humans.filter((h) => !h.dq);
        const focusZ = live.length ? live.reduce((a, h) => a + laneZ(h.lane), 0) / live.length : laneZ(4.5);
        g.cam.shot({ position: new Vector3(sx + 5.5, 0.9, focusZ + 4.2), target: new Vector3(sx - 0.6, 0.5, focusZ - 0.6), fov: 0.72 });
        this._ghost?.wait();
        if (this._ghost) introduce(g, this._ghost);
        hud.cue(say("On your marks"), 1, 0);
        g.audio.beep(false);
        g.audio.setCrowd(0.2);
        g.stadium.crowd.excitement = 0.05;
        this._phase = "marks";
        g.input.resetMash();
        await this.wait(this._debut ? 1.3 : 2.0);
        this._phase = "set";
        // the cameras are already running: a false start can be the best thing in the race
        g.replay.begin(this._runners.map((r) => r.a));
        hud.cue(say("Set"), 2, 0);
        g.audio.beep(false);
        if (this._debut) hud.prompt(["left", "right"], tr("Wait for the gun, then find the beat"));
        else this._racePrompt(this._hurdles ? say("Hold {action} to coil, let go on the gun") : say("Hold {action} to coil, let go on the gun. Don't sit full"));
        hud.touch(this._debut ? ["l", "r"] : ["a"], say("COIL"));
        for (const h of this._humans) {
            if (h.ribbon || h.dq) continue;
            const seat = g.party ? (h.c.playerIndex ?? 1) : null;
            h.ribbon = new StrideRibbon({ leanGauge: !this._hurdles, seat });
            hud.custom(`stride${h.c.playerIndex ?? 1}`, h.ribbon.el);
        }
        for (const h of live) {
            g.controls(h.c).loosen();
            h.coil = 0;
            h.coilHeld = 0;
            h.coiled = false;
            h.ribbon?.showLean(false);
            if (this._debut) continue;
            h.ribbon?.gauge("coil", say("Coil"), [
                [COIL.sweet, 0.985, "sweet"],
                [0.985, 1, "danger"],
            ]);
        }
        for (const h of this._humans) g.controls(h.c).consumeMash();
        // rise into "set"
        const riseStart = this.time;
        const hold = 1.1 + chance() * 1.3;
        const gunAt = hold + 0.5;
        let falseStart: Runner | null = null;
        let why = "";
        const aiFalse = chance() < 0.05 && this._falseStarts === 0 && !this._debut ? this._runners.filter((r) => !r.c.isPlayer && !r.dq)[0] : null;
        const aiFalseAt = 0.4 + chance() * hold * 0.8;
        let last = this.time;
        await this.until(() => {
            const dt = this.time - last;
            last = this.time;
            const since = this.time - riseStart;
            const k = clamp(since / 0.5, 0, 1);
            for (const r of this._runners) r.a.anim.params.amount = k;
            g.cam.shot({ position: new Vector3(sx + 5.5, 0.9, focusZ + 4.2), target: new Vector3(sx - 0.6, 0.55 + 0.1 * k, focusZ - 0.6), fov: 0.68 });
            for (const h of live) {
                const ctl = g.controls(h.c);
                const m = ctl.consumeMash();
                if (this._debut) {
                    // too keen is no crime on your first night
                    if (!ctl.bot && (m.good > 0 || m.bad > 0)) g.commentary.say(say("Wait for it…"), 2, 1.4, "babs");
                    continue;
                }
                if (!ctl.bot && (m.good > 0 || m.bad > 0)) {
                    falseStart = h;
                    why = "moved";
                    return true;
                }
                // the coil: hold to load the legs, the gauge creeps to full; sit at full too long and
                // you roll out of the blocks; let go of a loaded coil before the gun and you've flinched
                const held = ctl.bot ? gunAt - since < 0.62 : ctl.held;
                if (held) {
                    h.coil = Math.min(1, h.coil + dt * COIL.rate);
                    if (h.coil >= 1) h.coilHeld += dt;
                } else {
                    if (h.coil > 0.35) {
                        falseStart = h;
                        why = "flinched";
                        return true;
                    }
                    h.coil = Math.max(0, h.coil - dt * 2.5);
                    h.coilHeld = 0;
                }
                if (h.coilHeld > COIL.hold) {
                    falseStart = h;
                    why = "rolled";
                    return true;
                }
                const shaking = h.coilHeld > COIL.shake;
                h.ribbon?.setGauge("coil", h.coil, shaking ? "danger" : h.coil >= COIL.sweet ? "sweet" : "");
                // the body loads up: hips rise a touch further, and tremble when over-cooked
                h.a.anim.params.amount = k * (1 + 0.12 * h.coil);
                h.a.position.x = sx - 0.05 + (shaking ? Math.sin(this.time * 70) * 0.012 : 0);
            }
            if (aiFalse && since > aiFalseAt) {
                falseStart = aiFalse;
                why = "moved";
                return true;
            }
            return since >= gunAt;
        });
        if (falseStart) {
            await this._falseStart(falseStart, why);
            return false;
        }
        // BANG
        this._gun = this.time;
        this._phase = "race";
        this._recall = null;
        for (const h of live) {
            h.coiled = h.coil > 0.2;
            h.ribbon?.setGauge("coil", h.coil, "go");
            if (!this._hurdles && !this._debut) h.ribbon?.showLean(true);
        }
        g.audio.gun();
        for (const h of this._humans) g.buzz("gun", h.c);
        g.cameraFlashes(60, 1.2);
        g.audio.cheer(0.8, 3);
        g.stadium.crowd.cheer(0.9, 0.55);
        g.audio.setCrowd(0.7);
        g.impact("medium", { flash: true, stop: false });
        hud.cue(say("GO!"), 3, 800, true);
        g.fx.burst("smoke", new Vector3(sx - 2, 1.6, TRACK.radius + TRACK.lanes * TRACK.laneWidth + 2), 25, 0.2);
        if (this._debut) hud.prompt(["left", "right"], tr("Tap each key as it reaches the line"));
        else this._racePrompt(this._hurdles ? say("Jump in the bright band. Hold and release over the bar to skim") : say("Alternate on the beat. Hold {action} to lean, let go in the bright band"));
        hud.touch(this._debut ? ["l", "r"] : ["l", "r", "a"], this._hurdles ? say("JUMP") : say("LEAN"));
        // race camera
        g.cam.follow(() => this._raceShot(), false, 3.5, 6);
        // the broadcast tapes the whole field, plus the humans' hurdles (they get knocked about)
        this._oops = null;
        this._lineAt = null;
        g.replay.begin(this._runners.map((r) => r.a), this._humans.flatMap((h) => [...(this._hurdleMeshes[h.lane] ?? []), ...(h.worn ? [h.worn] : [])]));
        // anticipation: a start inside a tenth of a second of the gun is a guess, and it is recalled
        await this.until(() => !!this._recall || this.time - this._gun > MIN_REACTION + 0.02);
        if (this._recall) {
            const fs = this._recall as Runner;
            hud.popup(`${this._tag(fs)}${say("{s}s: under a tenth", { s: fs.reaction.toFixed(3) })}`, this.game.shoutX(fs.c), 62, TONE.bad);
            await this._falseStart(fs, "anticipated");
            return false;
        }
        return true;
    }

    /** Somebody went early: the recall, the whistle, and a strike against their name. */
    private async _falseStart(fs: Runner, why: string): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        const sx = this._startX;
        const cm = g.commentary;
        const line: Record<string, string[]> = {
            moved: [say("{name} has gone early!", { name: cm.name(fs.c) }), say("False start! That's {name}.", { name: cm.name(fs.c) })],
            flinched: [say("{name} flinched in the blocks!", { name: cm.name(fs.c) }), say("A twitch from {name}. That's a false start.", { name: cm.name(fs.c) })],
            rolled: [say("{name} held the set too long and rolled out!", { name: cm.name(fs.c) }), say("Too much tension in lane {lane}. Rolled out early.", { lane: fs.lane })],
            anticipated: [say("Recalled! {name} guessed the gun.", { name: cm.name(fs.c) }), say("Under a tenth of a second. That's anticipation, not reaction.")],
        };
        cm.say(cm.pick(line[why] ?? line.moved), 4);
        this._falseStarts++;
        g.audio.whistle();
        g.audio.aww();
        this._resetForRestart();
        for (const r of this._runners) r.ribbon?.hideGauge("coil");
        hud.clearBanners();
        hud.hidePrompt();
        if (why === "rolled") await this._rollOut(fs);
        else {
            fs.a.play("run", { fade: 0.15 });
            fs.a.anim.params.speed = 0.5;
            await this.wait(0.35);
        }
        fs.a.play("sadHands", { fade: 0.3 });
        fs.a.setExpression("shock");
        const isMe = fs.c.isPlayer;
        fs.falseStarts++;
        const sub = { moved: say("Moved in the blocks"), flinched: say("Flinched before the gun"), rolled: say("Held the coil too long"), anticipated: say("Reaction under 0.100") }[why] ?? "";
        if (isMe) this.logDecision(fs.c, `False start ${fs.falseStarts}`, sub);
        if (isMe && fs.falseStarts >= 2) {
            fs.dq = true;
            fs.finished = true;
            hud.custom(`stride${fs.c.playerIndex ?? 1}`, null);
            fs.ribbon = null;
            hud.stamp(say("Disqualified"), { tone: TONE.bad, sub: `${this._tag(fs)}${say("Two false starts")}`, ms: 2200 });
            fs.a.setExpression("sad");
            fs.a.teleport(new Vector3(sx - 3, 0, TRACK.radius + 8 * TRACK.laneWidth + 1.5), Math.PI);
        } else {
            hud.stamp(say("False start"), { tone: TONE.bad, sub: isMe ? `${this._tag(fs)}${say("{what}. Next one and you're out", { what: sub })}` : say("{name} jumped the gun", { name: fs.c.name }), ms: 2000 });
        }
        await this.wait(2.4);
        hud.hidePrompt();
    }

    /** Out of the blocks and over: a forward roll into lane whatever it is, and the cameras had it. */
    private async _rollOut(r: Runner): Promise<void> {
        const g = this.game;
        const a = r.a;
        const at = g.replay.time;
        const x0 = this._startX - 0.05;
        a.play("roll", { fade: 0.08, restart: true });
        a.setExpression("surprised", 1);
        this.mishap("rolled", r.c, { cam: "tele", slow: 0.4 });
        const t0 = this.time;
        await this.until(() => {
            const u = clamp((this.time - t0) / 1.05, 0, 1);
            a.position.x = x0 + 2.1 * u * (2 - u);
            return u >= 1;
        });
        if (!r.c.isPlayer) return;
        g.audio.applause(1.6, 0.7);
        a.play("wave", { fade: 0.2 });
        a.setExpression("happy");
        await this.wait(0.9);
        await g.replay.play({ focus: a, title: say("False start"), sub: BLOOPERS.rolled.what, from: at - 0.7, to: at + 1.6, dist: 6, only: loud(BLOOPERS.rolled.name) });
    }

    // ------------------------------------------------------------------ falling over

    /** Goes down (or stops for a sit): the player gets the legs back when it is over. */
    private _tumble(r: Runner, id: BlooperId, fall: Omit<Fall, "t">, shot: Parameters<typeof this.mishap>[2] = {}): void {
        const g = this.game;
        r.fall = { ...fall, t: 0 };
        r.done.add(id);
        r.showing = false;
        r.scuffs = 0;
        r.ribbon?.showLean(false);
        r.ribbon?.hideGauge("dip");
        r.a.tumble = 0;
        r.a.position.y = 0;
        r.a.anim.overlay("dip", null, { fade: 0.08 });
        r.a.anim.overlay("show", null, { fade: 0.08 });
        r.a.play(fall.clip, { fade: 0.07, restart: true });
        r.a.setExpression("wince", 1.4, "effort");
        g.buzz("crash", r.c);
        g.audio.aww();
        this._blooper(r, id, shot);
    }

    /** A player's blooper: noted for the replay after the race. */
    private _blooper(r: Runner, id: BlooperId, shot: Parameters<typeof this.mishap>[2] = {}): void {
        const g = this.game;
        this.mishap(id, r.c, shot);
        if (!r.c.isPlayer || this.practicing) return;
        this._oops = { at: g.replay.time, r, id };
        g.hud.popup(`${this._tag(r)}${say(BLOOPERS[id].name)}!`, g.shoutX(r.c), 55, TONE.bad);
        g.hype.add(-0.5, r.c);
    }

    private _falling(r: Runner, dt: number): void {
        const f = r.fall!;
        const g = this.game;
        f.t += dt;
        r.speed *= Math.exp(-f.drag * dt);
        if (r.speed > 1.5 && f.clip === "bellySlide" && Math.floor(f.t * 14) !== Math.floor((f.t - dt) * 14)) g.fx.burst("dust", new Vector3(r.a.position.x + 0.5, 0.05, r.a.position.z), 4, 0.25, 0.8);
        if (f.t < f.dur) return;
        r.fall = null;
        if (r.finished || !r.stride) return;
        // (whoever sat on a hurdle has paid for it already, and gets a running start)
        r.stride.speed = r.speed = Math.max(this._hurdles ? 5.2 : 3, r.speed);
        r.stride.rattle(true);
        if (this._hurdles) this._backOnBeat(r);
        r.a.play("run", { fade: 0.22 });
    }

    /** The feet are down after a hurdle: count the strides to the next from here. */
    private _backOnBeat(r: Runner): void {
        const a = r.a;
        const H = EVENTS_LAYOUT.hurdles;
        const more = this._hurdles && r.next < H.count;
        a.anim.params.aux = 0;
        // the third foot down a little before the best place to take off from
        r.stride?.land(more ? H.first + r.next * H.spacing - JUMP_IDEAL - 0.45 - r.dist : undefined);
        const leadPhase = a.anim.params.side > 0 ? 0 : 0.5;
        a.anim.params.phase = leadPhase;
        if (!this._hurdles || !r.c.isPlayer) return;
        r.cadence = 0;
        r.landStep = Math.floor(r.stride!.steps);
        r.phase0 = leadPhase + (1 - r.landStep) / 2;
        r.ribbon?.hideGauge("skim");
        if (more) r.ribbon?.pips(0, r.rhythm);
    }

    // ------------------------------------------------------------------ commentary
    private readonly _said = new Set<string>();
    private _leader: Runner | null = null;
    private _leaderSince = 0;
    private readonly _rankAt50 = new Map<Runner, number>();

    private _commentate(): void {
        const cm = this.game.commentary;
        const raceT = this.time - this._gun;
        const live = this._runners.filter((r) => !r.dq);
        if (!live.length) return;
        const order = live.slice().sort((a, b) => b.dist - a.dist);
        const lead = order[0];
        const once = (key: string, fn: () => void) => {
            if (this._said.has(key)) return;
            this._said.add(key);
            fn();
        };
        if (this._debut && this._me) {
            const me = this._me;
            const eff = me.stride!.eff;
            const place = order.indexOf(me);
            if (me.dist > 22) once("debut-1", () => cm.say(eff > 0.6 ? cm.pick([say("Look at the new face go!"), say("Well now. Lane four can run.")]) : say("Steady. Let the keys come to you."), 3, 2, eff > 0.6 ? "ray" : "babs"));
            if (me.dist > 58) once("debut-2", () => cm.say(place === 0 ? say("The newcomer leads!") : place < 3 ? say("They're all together, and the newcomer is right in it!") : say("Plenty of track left. Keep that beat."), 3, 2));
            return;
        }
        if (raceT > 0.9) {
            once("start", () => {
                if (lead.c.isPlayer) cm.say(cm.pick([say("A flier from {name}!", { name: cm.name(lead.c) }), say("{name} is away beautifully!", { name: cm.name(lead.c) })]), 2);
                else if (trait(lead.c, "start") > 0.5) cm.say(cm.pick([say("{name} is out like a shot!", { name: cm.call(lead.c) }), say("What a start from {name}!", { name: cm.name(lead.c) })]), 2);
                else cm.say(say("{name} gets the best of the start.", { name: cm.name(lead.c) }), 1);
            });
        }
        // lead changes (debounced, after the first 25 metres)
        if (lead !== this._leader) {
            if (this._leader && lead.dist > 25 && this.time - this._leaderSince > 0.8 && lead.dist < this._length - 4) {
                cm.say(cm.pick([say("{name} hits the front!", { name: cm.call(lead.c) }), say("{name} takes the lead!", { name: cm.name(lead.c) }), say("And now it's {name}!", { name: cm.name(lead.c) })]), 2);
            }
            this._leader = lead;
            this._leaderSince = this.time;
        }
        // remember the order at halfway, then call the closers and the faders
        if (lead.dist > this._length * 0.5 && !this._rankAt50.size) order.forEach((r, i) => this._rankAt50.set(r, i));
        if (this._rankAt50.size && lead.dist > this._length * 0.75) {
            order.forEach((r, i) => {
                const was = this._rankAt50.get(r) ?? i;
                if (trait(r.c, "finish") > 0.4 && was - i >= 2) once(`closer-${r.c.id}`, () => cm.say(cm.pick([say("Here comes {name}!", { name: cm.call(r.c) }), say("Look at {name} finishing!", { name: cm.name(r.c) })]), 3));
                if (trait(r.c, "start") > 0.5 && was === 0 && i >= 2) once(`fade-${r.c.id}`, () => cm.say(say("{name} is tying up!", { name: cm.name(r.c) }), 2));
            });
        }
        // showboating
        for (const r of live) {
            if (!r.showing) continue;
            if (r.c.isPlayer) once(`show-${r.c.id}`, () => cm.say(cm.pick([say("{name} is playing to the crowd! Brave, or foolish?", { name: cm.name(r.c) }), say("{name} is waving to the stands already!", { name: cm.name(r.c) })]), 3));
            else once(`show-${r.c.id}`, () => cm.say(say("{name} is celebrating already!", { name: cm.name(r.c) }), 3));
        }
        const me = this._me;
        if (me && this._said.has(`show-${me.c.id}`) && !me.finished) {
            const passer = order.find((r) => r !== me && r.dist > me.dist);
            if (passer && order.indexOf(me) > 0) once("caught", () => cm.say(say("And {name} catches the showboat!", { name: cm.call(passer.c) }), 4));
        }
    }

    /**
     * A little drama for the solo player on Easy and Normal: mid-race the pack is drawn gently
     * towards you (runners ahead ease up a touch, runners behind find a little more), so races
     * arrive at the line as races. The last 12 metres are left untouched: the finish is always
     * earned. Hard and Legend run pure: starts, finishes and nerve decide them.
     */
    private _packDrama(r: Runner): number {
        const me = this._me;
        if (this.game.party || pureRacing(this.game) || !me || me.dq || me.finished || !me.started) return 1;
        const k = clamp((r.dist - 15) / 20, 0, 1) * clamp((this._length - 12 - r.dist) / 10, 0, 1);
        return 1 + k * clamp((me.dist - r.dist) * 0.006, -0.012, 0.018);
    }

    /** Live place + gap chip, and the calls when you pass (or are passed by) someone. */
    private _runningOrder(dt: number): void {
        const g = this.game;
        const me = this._me;
        if (g.party || !me || me.dq || !me.started || me.finished) {
            if (this._lastPlace) g.hud.hideRacePos();
            this._lastPlace = 0;
            return;
        }
        this._posT -= dt;
        if (this._posT > 0) return;
        this._posT = 0.12;
        const order = this._runners.filter((r) => !r.dq).sort((a, b) => (a.finished !== b.finished ? (a.finished ? -1 : 1) : b.dist - a.dist));
        // (there is no order until somebody is properly under way: first out of the blocks and flat on your face is not first)
        if (order[0].dist < 4) return;
        const place = order.indexOf(me) + 1;
        const v = Math.max(5, me.speed);
        const last = (r: Runner) => lastName(r.c.name);
        if (this._ghost) g.hud.racePos(place, ...this._ghost.chip(me.dist, this._raceTime));
        else if (place === 1) {
            const second = order[1];
            g.hud.racePos(1, say("Leads by"), second ? ((me.dist - second.dist) / v).toFixed(2) : "0.00");
        } else {
            const lead = order[0];
            g.hud.racePos(place, say("Behind {name}", { name: last(lead) }), `+${(Math.max(0, lead.dist - me.dist) / v).toFixed(2)}`);
        }
        if (this._lastPlace && place !== this._lastPlace && me.dist > 8 && me.dist < this._length - 2) {
            const cm = g.commentary;
            if (place < this._lastPlace) {
                const passed = order[place];
                g.audio.blip(place === 1 ? 1.5 : 1.25);
                if (place === 1) g.stadium.crowd.cheer(0.9, 0.4);
                if (passed?.c.rival) cm.say(cm.pick([say("{name} goes past {other}!", { name: cm.name(me.c), other: cm.call(passed.c) }), say("And {name} has been passed!", { name: cm.call(passed.c) })]), 3);
            } else {
                const passer = order[place - 2];
                if (passer?.c.rival) cm.say(cm.pick([say("{name} comes through!", { name: cm.call(passer.c) }), say("{name} is past {other}!", { name: cm.name(passer.c), other: cm.name(me.c) })]), 3);
            }
        }
        this._lastPlace = place;
    }

    private _racePrompt(text: string): void {
        const g = this.game;
        if (g.party) {
            g.hud.hidePrompt();
            for (const h of this._humans) if (!h.dq && !h.finished) g.hud.seatPrompt(h.c.playerIndex ?? 1, ["left", "right", "action"], text);
        } else {
            g.hud.prompt(["left", "right", "action"], text);
        }
    }

    private readonly _tags: Tagged[] = this.game.humans().map(() => ({ seat: 1, at: new Vector3() }));

    /** With several of them flat out at once, each has their badge over their head. */
    public override tagged(): readonly Tagged[] {
        if (!this.game.party || (this._phase === "pre" || this._phase === "post")) return [];
        this._humans.forEach((r, i) => {
            const tag = this._tags[i];
            tag.seat = r.c.playerIndex ?? 1;
            tag.at.copyFrom(r.a.position);
            // down in the blocks, and up out of them
            const up = r.started ? clamp(r.dist / 6, 0, 1) : 0;
            tag.at.y += r.a.dims.height * (0.46 + 0.54 * up) + 0.3;
        });
        return this._tags;
    }

    private _raceShot(): { position: Vector3; target: Vector3; fov: number } {
        const active = this._runners.filter((r) => !r.dq);
        const out = this._humans.filter((r) => !r.dq && !r.finished);
        const subjects = out.length ? out : active;
        const focus = subjects.reduce((a, b) => b.dist > a.dist ? b : a, subjects[0] ?? this._runners[0]);
        // somebody left at the blocks has their ribbon to run by: the picture stays with the race
        // (and goes back for them when the others are home)
        const live = out.filter((r) => focus.dist - r.dist < PACK);
        const pair = live.length > 1;
        const along = live.map((r) => r.dist);
        const across = live.map((r) => laneZ(r.lane));
        const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) * 0.5;
        const dist = pair ? mid(along) : focus.dist;
        const z = pair ? mid(across) : laneZ(focus.lane);
        // four abreast take up more of the picture than two
        const wide = pair ? Math.max(0, Math.max(...across) - Math.min(...across) - TRACK.laneWidth) : 0;
        const fx = this._startX + dist;
        const speed = clamp((focus.speed - 2) / 9, 0, 1);
        const gap = pair ? Math.max(...along) - Math.min(...along) : 0;
        const remain = this._length - focus.dist;
        if (remain < 14 && remain > -2 && !this._finishOrder.length && gap < 4) {
            // From trackside, ease from a long lens into the photo finish.
            const near = 1 - clamp(remain / 14, 0, 1);
            return {
                position: new Vector3(TRACK.finishX + 6.2, 1.45 + (pair ? 0.95 : 0), laneZ(8) + 2.9),
                target: new Vector3(fx - 0.22, 0.94, z),
                fov: 0.42 + 0.105 * near + (pair ? 0.1 : 0) + 0.035 * wide,
            };
        }
        if (pair) {
            // Pull back with the competition gap. Every seat should be able to
            // see what is approaching, even in a wide-open race on a phone.
            const extra = Math.max(0, gap - 4) + wide * 0.5;
            // more than two abreast would hide behind each other from the side: the lens goes up
            // and round in front of them until there is daylight between every pair
            const round = clamp(wide / (2 * TRACK.laneWidth), 0, 1);
            // (the stand comes in close at the chute: the lens stays over the outside lane until it is past)
            const room = laneZ(8) + 1 + 6 * clamp((dist - 8) / 16, 0, 1);
            return {
                position: new Vector3(fx + 4.6 + 4.6 * round, 3.28 + 0.35 * extra + 0.9 * round, Math.min(room, z + 6.9 + 0.755 * extra - 1.1 * round)),
                target: new Vector3(fx + 1.65 - 0.75 * round, 0.95, z + 0.5 * round),
                fov: 0.84 + 0.07 * speed,
            };
        }
        // A low three-quarter drive rises to see the next barrier. The trackside
        // camera moves into profile at full speed. It leaves space ahead of the bib.
        const drive = 1 - clamp(dist / 15, 0, 1);
        const bars = this._hurdles ? 1 : 0;
        return {
            position: new Vector3(fx + 3.85 + 1.1 * drive, 1.99 - 0.88 * drive + 0.67 * bars, z + 4.5 + 0.9 * bars),
            target: new Vector3(fx + 0.52 + speed * (1.65 + 0.52 * bars), 0.91 + 0.15 * bars - 0.19 * drive, z - 0.12),
            fov: 0.67 + 0.143 * speed + 0.049 * bars,
        };
    }

    // ------------------------------------------------------------------ tick
    protected tick(dt: number): void {
        const g = this.game;
        // a party waits on the slower player: keep the winner's finish inside the replay buffer
        if (g.party && this._lineAt !== null && g.replay.recording && g.replay.time > this._lineAt + 1) g.replay.stop();
        if (this._phase === "race" || this._phase === "post") {
            if (this._phase === "race") this._raceTime = this.time - this._gun;
            // mid-race is no place for a lecture, but it is the place for a SHOWTIME
            for (const h of this._humans) if (this._phase === "race" && !h.finished && !h.jumping && h.dist < this._length - 20 && !g.controls(h.c).held) void g.introduceShowtime(h.c);
            this._pace?.update(this._raceTime);
            if (this._phase === "race") this._ghost?.update(this._raceTime);
            else this._ghost?.hide();
            for (const r of this._runners) this._updateRunner(r, dt);
            // Announce a photo finish in the order chests crossed, independent of lane order.
            if (this._crossings.length) {
                this._crossings.sort((a, b) => a.time - b.time);
                for (const r of this._crossings) {
                    this._finishOrder.push(r);
                    this._onFinish(r);
                }
                this._crossings.length = 0;
            }
            // the lens sits just off the outside lane: anyone passing right under it would fill the
            // frame with a head, so athletes inside its near zone step out of the picture
            if (this._phase === "race") {
                const cam = g.cam.position;
                for (const r of this._runners) {
                    if (r.dq) continue;
                    const p = r.a.position;
                    const d = Math.hypot(p.x - cam.x, p.z - cam.z);
                    r.a.setVisible(d > 2.1 || Math.abs(cam.y - 1.0) > 3);
                }
                this._ghost?.near(cam.x, cam.z, cam.y);
            } else {
                for (const r of this._runners) r.a.setVisible(true);
            }
            const me = this._me;
            const t = !this.game.party && me && me.finished && !me.dq ? me.time : this._raceTime;
            const text = t.toFixed(2);
            if (text !== this._clockText && this._phase === "race") {
                this._clockText = text;
                g.hud.clock(text, say("TIME"));
                if (Math.floor(t * 10) !== Math.floor((t - dt) * 10)) g.stadium.drawClock(g.stadium.finishClock, t.toFixed(1));
            }
            // stride ribbons & speed lines
            const running = this._humans.filter((h) => !h.dq && !h.finished);
            if (running.length && this._phase === "race") {
                for (const h of running) {
                    h.ribbon?.update(dt, h.stride!, say("{n} km/h", { n: (h.speed * 3.6).toFixed(0) }));
                    if (this._raceTime > 0.35) h.ribbon?.hideGauge("coil");
                    if (this._hurdles && h.started) this._approach(h);
                    if (!this._hurdles && h.dist > 40) h.ribbon?.showLean(false);
                }
                const fastest = running.reduce((a, b) => (b.speed > a.speed ? b : a));
                g.hud.speedlines((fastest.speed - 9) / 3);
                for (const h of running) h.a.effort = clamp((h.speed / 10) * (0.4 + 0.6 * h.stride!.eff), 0, 1);
            } else {
                g.hud.speedlines(0);
            }
            if (this._phase === "race") {
                this._commentate();
                this._runningOrder(dt);
            }
            // photo finish slow motion
            if (!this._slowDone && this._phase === "race") {
                const active = this._runners.filter((r) => !r.dq && !r.finished).sort((a, b) => b.dist - a.dist);
                if (active.length >= 2 && this._finishOrder.length === 0) {
                    const remain = this._length - active[0].dist;
                    // a real blanket finish, or a human right on the leader's shoulder
                    const close = active[0].dist - active[1].dist < 1.2 || this._humans.some((h) => !h.dq && !h.finished && h !== active[0] && active[0].dist - h.dist < 1.5);
                    if (remain < 3.5 && close) {
                        this._slowDone = true;
                        g.slowMo(0.25, 0.55);
                        g.commentary.say(g.commentary.pick([say("It's too close to call!"), say("Neck and neck at the line!"), say("Photo finish coming up!")]), 4);
                    }
                }
            }
        }
        // knocked hurdles topple
        for (const [h, t0] of this._knocked) {
            const k = clamp((this.time - t0) / 0.35, 0, 1);
            h.rotation.z = -(Math.PI / 2) * (k * k);
            if (k >= 1) this._knocked.delete(h);
        }
    }

    private _updateRunner(r: Runner, dt: number): void {
        const g = this.game;
        const a = r.a;
        if (r.dq) {
            if (a.anim.current !== "sadHands") a.play("sadHands", { fade: 0.4 });
            return;
        }
        const raceT = this.time - this._gun;
        // finished and slowing down: turn to the cameras and the main stand
        if (r.turnTo !== undefined) {
            let dh = r.turnTo - a.heading;
            dh = Math.atan2(Math.sin(dh), Math.cos(dh));
            a.heading += dh * (1 - Math.exp(-dt * 3.2));
        }
        // ----- speed
        if (r.fall) this._falling(r, dt);
        else if (!r.finished && this._phase === "race") {
            if (r.c.isPlayer) {
                const ctl = g.controls(r.c);
                const stride = r.stride!;
                stride.window = g.hype.windowFor(r.c);
                stride.lag = g.lag;
                const tapL = !ctl.bot && ctl.pressed("left");
                const tapR = !ctl.bot && ctl.pressed("right");
                ctl.consumeMash();
                // a loaded coil leaks while you wait: the faster you let go after the gun, the more drive
                if (!r.started && r.coiled && ctl.held) r.coil = Math.max(0, r.coil - dt * 1.6);
                const released = r.coiled && !ctl.held;
                // (a newcomer told to wait for the key to reach the line would wait for ever: their legs start themselves)
                if (!r.started && (ctl.bot ? raceT >= r.reaction + Math.abs(slipAt("gun")) : tapL || tapR || released || (this._debut && raceT > 0.4))) {
                    r.started = true;
                    r.reaction = raceT;
                    if (raceT < MIN_REACTION && !ctl.bot && !this._recall && !this._debut) {
                        this._recall = r;
                        return;
                    }
                    if (tapL || tapR || !this._debut) stride.begin();
                    // whole half-cycles only: the run clip's feet strike at phase 0 and 0.5, on the beat
                    r.phase0 = tapR && !tapL ? 0.5 : 0;
                    // the coil is the drive out of the blocks: a loaded, fresh coil is worth a stride
                    const q = r.coiled ? (r.coil >= COIL.sweet ? 1 : r.coil / COIL.sweet) * (r.coilHeld > COIL.shake ? 0.8 : 1) : 0;
                    if (q > 0) {
                        stride.speed += 1.9 * q;
                        stride.boost(0.12 * q);
                    }
                    if (this.isP1(r.c)) {
                        this.stats.reaction = raceT;
                        this.stats.coil = q;
                    }
                    g.hype.add(raceT < 0.15 ? 1 : raceT < 0.2 ? 0.4 : 0, r.c);
                    if (r.c.isPlayer) this.logDecision(r.c, `Reaction ${raceT.toFixed(3)} s`, `coil ${Math.round(q * 100)}%`);
                    const coil = r.coiled ? ` · ${t("coil {n}%", { n: Math.round(q * 100) })}` : "";
                    g.hud.popup(`${this._tag(r)}${t(raceT < 0.14 ? "Flyer! {s}" : "Reaction {s}", { s: raceT.toFixed(3) })}${coil}`, this.game.shoutX(r.c), 62, raceT < 0.16 && q > 0.9 ? TONE.great : TONE.good);
                }
                const othersDone = this._runners.every((o) => o === r || o.finished || o.dq);
                if (othersDone && !r.started && raceT > 2) r.started = true;
                // Showboating: leading late in the sprint, hold action to play to the crowd. It costs
                // speed (the rivals can catch you) and wins the crowd (hype -> SHOWTIME).
                const others = this._runners.filter((o) => o !== r && !o.dq);
                const lead = others.length ? r.dist - Math.max(...others.map((o) => o.dist)) : 0;
                const remain = this._length - r.dist;
                const canShow = !this._hurdles && !g.party && !this._debut && r.started && remain < 34 && remain > 15 && lead > 0.6;
                if (canShow && !this._showHinted) {
                    this._showHinted = true;
                    g.hud.prompt([tr("hold action")], tr("You're clear. Play to the crowd?"));
                }
                // the last 15 m: the dip gauge. Throw the chest at the line on the last stride; dip
                // early and you are leaning into thin air, braking
                if (!this._hurdles && !this._debut && r.started && remain < 15 && !r.dipUsed && r.ribbon) {
                    if (!this._dipHinted || !r.ribbon.hasGauge("dip")) {
                        if (this.isP1(r.c)) this._dipHinted = true;
                        if (!g.party) this._racePrompt(say("DIP: {action} on the last stride"));
                        const v = Math.max(6, r.speed);
                        const a0 = 1 - (v * DIP_PEAK[1]) / 15;
                        const a1 = 1 - (v * DIP_PEAK[0]) / 15;
                        r.ribbon.gauge("dip", say("Dip"), [
                            [a0 - 0.1, a0, "ok"],
                            [a0, a1, "sweet"],
                        ]);
                    }
                    r.ribbon.setGauge("dip", 1 - remain / 15);
                }
                r.showing = canShow && ctl.held;
                if (r.showing && this.isP1(r.c)) {
                    g.hype.add(1.6 * dt);
                    this.bump("showboat", dt);
                    g.stadium.crowd.cheer(0.9, 0.55);
                }
                if (r.started) {
                    const evs = stride.update(
                        dt,
                        { left: tapL, right: tapR, lean: ctl.held },
                        { airborne: r.jumping, effort: (r.stumble > 0 && stride.tumbling <= 0 ? 0.6 : 1) * (r.showing ? 0.9 : 1), leanAllowed: !this._hurdles && !this._debut && r.dist < 45 && !r.showing }
                    );
                    for (const e of evs) this._onStride(r, e);
                    if (this._hurdles && !r.jumping && r.cadence >= 0) {
                        const n = Math.max(0, Math.floor(stride.steps) - r.landStep);
                        if (n !== r.cadence) {
                            r.cadence = n;
                            r.ribbon?.pips(n, r.rhythm);
                        }
                        // the "UP" pip lands on the third strike itself: scheduled on the audio clock
                        if (n < 3 && r.next < EVENTS_LAYOUT.hurdles.count) {
                            const up = r.landStep + 3;
                            g.beat(`pip:${r.c.id}:${up}`, (up - stride.steps) / stride.cadence, (at) => g.audio.blip(1.5, at));
                        }
                    }
                    // nobody left on the track: jog it home rather than stalling the race
                    if ((othersDone || this._debut) && stride.speed < 4.5) stride.speed = Math.min(4.5, stride.speed + dt * 14);
                    r.speed = stride.speed;
                    if (!g.party) {
                        g.hud.litKey("left", ctl.down("left"), ctl.channel);
                        g.hud.litKey("right", ctl.down("right"), ctl.channel);
                    }
                }
                // test bot: jump at the ideal spot
                if (ctl.bot && this._hurdles && !r.jumping && r.started && r.next < EVENTS_LAYOUT.hurdles.count) {
                    const hd = EVENTS_LAYOUT.hurdles.first + r.next * EVENTS_LAYOUT.hurdles.spacing;
                    const late = slipAt(`bar:${r.next}`) * r.speed;
                    if (r.dist + r.speed * dt >= hd - JUMP_IDEAL + late) {
                        r.dist = hd - JUMP_IDEAL + late;
                        this._jump(r);
                    }
                }
                // hurdles risk play: keep holding the jump key through the flight to SKIM the barrier -
                // a flat, fast clearance if the take-off was clean, a crash if it was greedy
                // The skim arc: the jump key is held from take-off; let go while you are over the bar
                // to snap the trail leg through flat and fast. Let go early and it is an ordinary
                // clearance; hold on past the bar and the trail leg drags it down.
                if (this._hurdles && r.skim === 1 && r.jumping) {
                    const p = (r.dist - r.jumpFrom) / r.jumpLen;
                    const holding = ctl.bot ? BOT_SKIM > 0 && p < (BOT_SKIM === 3 ? 0.7 : 0.47) : ctl.held;
                    r.ribbon?.setGauge("skim", p, p >= SKIM[0] && p <= SKIM[1] ? "sweet" : p > SKIM[1] ? "danger" : "");
                    if (!holding) {
                        r.skim = 0;
                        r.ribbon?.hideGauge("skim");
                        if (p >= SKIM[0] && p <= SKIM[1]) {
                            r.skim = 2;
                            this._skim(r);
                        }
                    } else if (p > SKIM[1] && g.input.tapHolds) {
                        // played with taps, one tap is an ordinary hurdle: the skim is there for a second
                        r.skim = 0;
                        r.ribbon?.hideGauge("skim");
                    } else if (p > SKIM[1]) {
                        r.skim = 0;
                        r.ribbon?.hideGauge("skim");
                        // the trail knee hangs: the barrier goes when it gets there
                        r.a.anim.params.aux = 1;
                        r.clipAt = Math.max(r.dist, EVENTS_LAYOUT.hurdles.first + r.next * EVENTS_LAYOUT.hurdles.spacing + SHIN_TRAIL);
                        r.clipHard = false;
                        g.hud.popup(`${this._tag(r)}${say("DRAGGED IT!")}`, this.game.shoutX(r.c), 52, TONE.bad);
                    }
                }
                // dip / jump
                if (!ctl.bot && ctl.pressed("action")) {
                    // (with taps, the one that let them go from the blocks is not a jump as well)
                    if (this._hurdles && !r.jumping && r.started && r.dist > 0.5) this._jump(r);
                    else if (!this._hurdles && !this._debut && remain < 15 && !r.dipUsed && r.started) {
                        r.dip = DIP_LEN;
                        r.dipUsed = true;
                        r.dipFrom = remain;
                        r.ribbon?.setGauge("dip", 1 - remain / 15, "go");
                    }
                }
                if (ctl.bot && !this._hurdles && !r.dipUsed && remain < r.speed * (0.27 - slipAt("dip"))) {
                    r.dip = DIP_LEN;
                    r.dipUsed = true;
                    r.dipFrom = remain;
                }
                // a dip that will be over before the line is a lean into nothing: it brakes you
                if (r.dip > 0 && !r.finished && r.dipFrom > r.speed * DIP_LEN * 1.05) {
                    stride.speed *= 1 - 0.9 * dt;
                    r.speed = stride.speed;
                }
            } else {
                if (!r.started && raceT >= r.reaction) r.started = true;
                if (r.started) {
                    const t = raceT - r.reaction;
                    let v = r.vmax * (1 - Math.exp(-t / r.tau));
                    const fin = trait(r.c, "finish");
                    if (r.dist > 70) v *= 1 - (r.dist - 70) * 0.0007 * (1.2 - r.c.skill) * (1 - fin * 0.85);
                    if (r.dist > 60) v *= 1 + fin * 0.014;
                    v *= r.stumble > 0 ? 0.6 : 1;
                    v *= this._packDrama(r);
                    const me = this._debut ? this._me : undefined;
                    if (me && !me.finished) v = companySpeed(this._runners.filter((o) => !o.c.isPlayer).indexOf(r), r.dist, me.dist, me.speed, me.stride!.eff, this._length);
                    // the Showboat celebrates before the line whenever they're clear
                    if (r.c.rival?.showboat && !this._hurdles) {
                        const rest = this._runners.filter((o) => o !== r && !o.dq);
                        const lead = rest.length ? r.dist - Math.max(...rest.map((o) => o.dist)) : 0;
                        r.showing = lead > 1.0 && this._length - r.dist < 18 && this._length - r.dist > 2;
                        if (r.showing) v *= 0.9;
                    }
                    r.speed += (v - r.speed) * (1 - Math.exp(-dt * 6));
                    if (this._hurdles && !r.jumping) {
                        const H = EVENTS_LAYOUT.hurdles;
                        if (r.next < H.count) {
                            const hd = H.first + r.next * H.spacing;
                            const err = noise() * (0.55 * (1 - r.c.skill) + 0.14);
                            if (r.dist >= hd - 2.0 + err - r.speed * dt) this._jump(r);
                        }
                    }
                    if (!this._hurdles && !r.dipUsed && this._length - r.dist < r.speed * (0.22 + 0.12 * (1 - r.c.skill) * chance())) {
                        r.dip = DIP_LEN;
                        r.dipUsed = true;
                        r.dipFrom = this._length - r.dist;
                    }
                }
            }
        } else if (r.finished) {
            r.speed *= Math.exp(-dt * (r.posed ? 5 : 0.75));
            if (r.speed < 0.6) r.speed = 0;
        }
        r.stumble = Math.max(0, r.stumble - dt);

        // ----- hurdles: crash if we reach one without jumping
        if (this._hurdles && !r.finished) {
            const H = EVENTS_LAYOUT.hurdles;
            if (r.next < H.count) {
                const hd = H.first + r.next * H.spacing;
                if (r.clipAt >= 0) {
                    if (r.dist >= r.clipAt) {
                        r.clipAt = -1;
                        if (r.sit) this._sitOn(r);
                        else this._knock(r, r.clipHard);
                        r.next++;
                    }
                } else if (!r.jumping && r.dist >= hd - 0.25) {
                    this._knock(r, true, true);
                    r.next++;
                } else if (r.jumping && r.dist > hd + 0.3) {
                    r.next++;
                }
            }
        }

        // ----- integrate
        const prev = r.dist;
        // SHOWTIME carries the humans: +3 % over the ground
        const v = r.speed * this.game.hype.speedFor(r.c);
        r.dist += v * dt;
        if (!r.finished && this._phase === "race" && this.isP1(r.c)) this._tracer.pass(Math.min(r.dist, this._length), raceT);
        const hit = !r.finished && this._phase === "race" && crossing(this._length - prev, v, dt, r.dip);
        if (hit) {
            r.time = this.time - this._gun - dt + hit.offset;
            r.finished = true;
            this._crossings.push(r);
            if (hit.gain && r.c.isPlayer) this._dipResult(r, hit.gain);
        } else if (r.dip > 0 && r.dip <= dt && !r.finished && r.c.isPlayer) {
            g.hud.popup(`${this._tag(r)}${say("Dipped too early!")}`, this.game.shoutX(r.c), 48, TONE.warn);
            r.ribbon?.hideGauge("dip");
            // nowhere near it: the chest goes all the way down, and the line can come to them
            if (r.dipFrom > Math.max(8, r.speed * DIP_LEN * 1.45)) this._tumble(r, "dipSlide", { clip: "bellySlide", dur: 1.7, drag: 1.05 }, { cam: "close", slow: 0.36, hold: 1.8, core: 1.1 });
        }
        r.dip = Math.max(0, r.dip - dt);
        a.position.x = this._startX + r.dist;
        a.position.z = laneZ(r.lane);

        // ----- animation
        if (!r.started || r.fall) return;
        const st = r.stride;
        if (st && !r.finished && !r.jumping && st.tumbling <= 0) {
            // humans: the feet land on the beat, so the animation is driven by the stride itself
            a.anim.params.phase = r.phase0 + (st.steps - 1) / 2;
            a.anim.params.strideDistance = (2 * v) / st.cadence;
        } else {
            a.anim.params.strideDistance = runStrideLength(r.speed);
            a.anim.params.phase += (v * dt) / a.anim.params.strideDistance;
        }
        a.tumble = st && st.tumbling > 0 ? faceplantPitch(clamp(1 - st.tumbling, 0, 1)) : 0;
        const drive = clamp(1 - r.dist / 18, 0, 1);
        a.anim.params.drive = Math.max(drive * (st ? 0.57 : 0.82), !r.finished && st ? st.lean : 0);
        a.anim.params.wobble = st ? 0.16 * st.balance * Math.sin(this.time * 38) : 0;
        a.anim.params.speed = clamp(r.speed / 10.5, 0, 1);
        if (r.jumping) {
            const p = clamp((r.dist - r.jumpFrom) / r.jumpLen, 0, 1);
            // the top of the arc sits over the bar, wherever the take-off was
            const pa = r.jumpApex;
            const u = p < pa ? (0.5 * p) / pa : 0.5 + (0.5 * (p - pa)) / (1 - pa);
            a.anim.params.amount = u;
            r.jumpLift += ((r.skim >= 1 ? SKIM_LIFT : CLEAR_LIFT) - r.jumpLift) * (1 - Math.exp(-dt * 25));
            a.position.y = Math.sin(u * Math.PI) * r.jumpLift;
            if (p >= 1) {
                r.jumping = false;
                a.position.y = 0;
                this._backOnBeat(r);
                a.play("run", { fade: 0.12 });
                a.squash(-0.08);
                if (r.c.isPlayer) g.audio.step(1.2);
            }
        } else if (r.speed > 0.3 && !r.posed) {
            if (st && st.tumbling > 0) a.play("faceplant", { fade: 0.06 });
            else if (r.stumble > 0.25) a.play("stumble", { fade: 0.1 });
            else a.play("run", { fade: r.finished ? 0.5 : 0.2 });
        } else if (r.finished && !r.celebrated) {
            r.celebrated = true;
            r.turnTo = 1.2 + (chance() - 0.5) * 0.5;
            const rank = this._finishOrder.indexOf(r);
            if (rank === 0) {
                const any = CELEBRATIONS[Math.floor(chance() * CELEBRATIONS.length)];
                a.play(r.c.appearance.party ?? any, { fade: 0.4 });
                a.setExpression("joy");
            } else if (rank < 3) {
                a.play(chance() < 0.5 ? "celebrateJump" : "celebrateFlex", { fade: 0.4 });
                a.setExpression("happy");
            } else {
                a.play(DISAPPOINTMENTS[Math.floor(chance() * DISAPPOINTMENTS.length)], { fade: 0.5 });
                a.setExpression(chance() < 0.5 ? "sad" : "wince");
            }
        }
        if (r.dip > 0) {
            a.anim.overlay("dip", "dip", { mask: "upper", fade: 0.08 });
        } else {
            a.anim.overlay("dip", null, { fade: 0.2 });
        }
        if (r.showing && !r.finished) {
            a.anim.overlay("show", "celebrateAirplane", { mask: "upper", fade: 0.15 });
            if (a.expression !== "joy") a.setExpression("joy");
        } else {
            a.anim.overlay("show", null, { fade: 0.2 });
        }
        if (r.c.isPlayer && !r.finished && r.started) {
            // teeth gritted through the drive, a gulp of air into the last metres
            const want = r.dist > this._length - 12 ? "gasp" : "grit";
            if (a.expression !== want && a.expression !== "wince" && r.speed > 2 && !r.showing) a.setExpression(want);
            // footsteps: the stride is the metronome, so each strike is scheduled on the audio clock
            // for the instant the foot lands (no frame latency); the dust comes off the frame
            const st = r.stride;
            if (st && !r.jumping && st.tumbling <= 0) {
                const n = Math.floor(st.steps) + 1;
                const v = 0.6 + (r.speed / 12) * 0.6;
                g.beat(`step:${r.c.id}:${n}`, (n - st.steps) / st.cadence, (at) => g.audio.step(v, at, g.party ? r.c.playerIndex : undefined));
            }
            const step = Math.floor(a.anim.params.phase * 2);
            if (step !== r.lastFoot && !r.jumping) {
                r.lastFoot = step;
                if (!st) g.audio.step(0.6 + (r.speed / 12) * 0.6);
                if (g.wet || r.dist < 12) g.fx.burst("dust", new Vector3(a.position.x - 0.2, 0.05, a.position.z), 3, 0.1, 0.6);
            }
        }
    }

    private _dipResult(r: Runner, gain: number): void {
        const p = this.game.shoutX(r.c);
        const label = gain > 0.04 ? say("PERFECT DIP") : gain > 0.02 ? say("Dip") : say("Late dip");
        this.game.hud.popup(`${this._tag(r)}${label} −${say("{n} s", { n: gain.toFixed(3) })}`, p, 48, gain > 0.04 ? TONE.great : TONE.good);
        r.ribbon?.hideGauge("dip");
        if (gain > 0.04 && this.isP1(r.c)) this.bump("perfectDips");
    }

    private _onStride(r: Runner, e: StrideEvent): void {
        const g = this.game;
        const p1 = this.isP1(r.c);
        const px = this.game.shoutX(r.c);
        switch (e.kind) {
            case "plant":
                r.ribbon?.result(e.beat, e.grade, e.err);
                g.buzz(e.grade === "perfect" || e.grade === "good" ? "step" : "scuff", r.c);
                if (e.grade === "perfect" && p1) this.bump("perfectSteps");
                if (e.grade === "miss" || e.grade === "double") g.audio.step(0.18);
                // beat after beat with nothing under it, at speed: the legs stop agreeing with each other
                r.scuffs = e.grade === "miss" || e.grade === "double" ? r.scuffs + 1 : e.grade === "perfect" || e.grade === "good" ? 0 : r.scuffs;
                if (!this._debut && !this._hurdles && r.scuffs >= 3 && r.speed > 6 && r.stride!.tumbling <= 0 && !r.done.has("splits") && this._length - r.dist > 12) this._tumble(r, "splits", { clip: "splits", dur: 1.3, drag: 0.9 });
                break;
            case "groove":
                if (e.on) {
                    g.hud.popup(`${this._tag(r)}${say("In the groove!")}`, px, 70, TONE.great);
                    g.hype.add(0.5, r.c);
                    if (p1) this.bump("grooves");
                    g.stadium.crowd.cheer(0.7, 0.35);
                }
                break;
            case "stand": {
                r.ribbon?.showLean(false);
                if (!g.party) this._racePrompt(say("Tap on the beat. Dip at the line"));
                const text = { perfect: say("Clean drive!"), good: say("Good drive"), early: say("Stood early"), late: say("Late!") }[e.grade];
                g.hud.popup(`${this._tag(r)}${text}`, px, 55, e.grade === "perfect" ? TONE.great : e.grade === "good" ? TONE.good : TONE.warn);
                if (e.grade === "perfect") {
                    g.audio.perfect();
                    g.impact("light");
                    g.fx.burst("sparkle", r.a.position.add(new Vector3(0, 1.2, 0)), 12, 0.3);
                    g.hype.add(0.6, r.c);
                    if (p1) this.bump("cleanDrives");
                }
                break;
            }
            case "warn":
                g.hud.popup(`${this._tag(r)}${say("Stand up!")}`, px, 55, TONE.warn);
                g.audio.blip(0.6);
                break;
            case "tumble": {
                r.ribbon?.showLean(false);
                if (!g.party) this._racePrompt(say("Find the beat again"));
                r.stumble = Math.max(r.stumble, 1.0);
                g.buzz("crash", r.c);
                g.audio.clank();
                g.audio.aww();
                g.impact("medium");
                this._blooper(r, "faceplant", { slow: 0.3, at: 0.15 });
                g.fx.burst("dust", new Vector3(r.a.position.x + 0.8, 0.2, r.a.position.z), 14, 0.25);
                r.a.setExpression("wince", 1.0, "effort");
                g.hype.add(-0.3, r.c);
                if (p1) this.bump("tumbles");
                break;
            }
        }
    }

    /** The approach and the airborne release share a slot on the stride ribbon. */
    private _approach(r: Runner): void {
        const bar = EVENTS_LAYOUT.hurdles;
        const ribbon = r.ribbon;
        if (!ribbon) return;
        const toBar = bar.first + r.next * bar.spacing - r.dist;
        if (r.jumping || r.next >= bar.count || toBar > JUMP_GAUGE) {
            ribbon.hideGauge("jump");
            return;
        }
        const pos = (metres: number) => 1 - metres / JUMP_GAUGE;
        const width = JUMP_WINDOW * r.stride!.window;
        if (r.jumpWindow !== width || !ribbon.hasGauge("jump")) {
            r.jumpWindow = width;
            ribbon.gauge("jump", say("Jump"), [
                [pos(2.9), pos(JUMP_IDEAL + width), "ok"],
                [pos(JUMP_IDEAL + width), pos(JUMP_IDEAL - width), "sweet"],
                [pos(JUMP_IDEAL - width), pos(0.7), "ok"],
                [pos(0.7), 1, "danger"],
            ]);
        }
        ribbon.setGauge("jump", pos(toBar), Math.abs(toBar - JUMP_IDEAL) <= width ? "sweet" : toBar < 0.7 ? "danger" : "");
    }

    private _jump(r: Runner): void {
        if (r.c.isPlayer) {
            this.game.controls(r.c).grip();
            this.game.buzz("plant", r.c, 0.5);
        }
        const H = EVENTS_LAYOUT.hurdles;
        r.jumping = true;
        r.jumpFrom = r.dist;
        r.jumpLen = 3.5;
        r.jumpApex = 0.5;
        r.clipAt = -1;
        r.clipHard = false;
        r.sit = false;
        r.skim = r.c.isPlayer && this._hurdles ? 1 : 0;
        r.jumpLift = r.skim ? SKIM_LIFT : CLEAR_LIFT;
        r.skimErr = 9;
        r.a.anim.params.side = r.lane % 2 ? 1 : -1;
        r.a.anim.params.amount = 0;
        r.a.anim.params.aux = 0;
        r.a.play("hurdle", { fade: 0.08 });
        r.a.squash(0.1);
        if (r.next >= H.count) return;
        const hd = H.first + r.next * H.spacing;
        const err = r.dist - (hd - JUMP_IDEAL);
        const cm = { n: Math.round(Math.abs(err) * 100) };
        r.out = err > 0 ? t("{n} cm too close", cm) : t("{n} cm too far out", cm);
        const g = this.game;
        const px = this.game.shoutX(r.c);
        if (r.c.isPlayer && this._hurdles) {
            r.ribbon?.gauge("skim", say("Skim"), [
                [SKIM[0], SKIM[1], "sweet"],
                [SKIM[1], 1, "danger"],
            ]);
            // the 3-stride rhythm: land, three strides, up. Real hurdlers never break it
            if (r.cadence >= 0) {
                if (r.cadence === 3) {
                    r.rhythm++;
                    r.stride!.speed *= 1.005;
                    r.stride!.boost(0.06);
                    g.hud.popup(`${this._tag(r)}${say("3-STRIDE")}${r.rhythm > 1 ? ` ×${r.rhythm}` : ""}`, px, 44, TONE.great);
                    g.audio.blip(1.2 + Math.min(4, r.rhythm) * 0.08);
                    if (this.isP1(r.c)) this.bump("threeStrides");
                    g.hype.add(0.2 + Math.min(4, r.rhythm) * 0.05, r.c);
                } else {
                    r.rhythm = 0;
                    if (r.cadence >= 4) {
                        r.stride!.speed *= 0.985;
                        g.hud.popup(`${this._tag(r)}${say("CHOPPED")}`, px, 44, TONE.warn);
                    } else g.hud.popup(`${this._tag(r)}${say("OVER-REACHED")}`, px, 44, TONE.warn);
                }
            }
            r.cadence = -1;
            r.ribbon?.pips(null);
        }
        r.skimErr = BOT_SKIM === 2 && r.c.isPlayer ? 1 : Math.abs(err) / g.hype.windowFor(r.c);
        const clean = hd >= r.dist + 0.7 && hd <= r.dist + 2.9;
        if (clean) r.jumpApex = clamp((hd - r.dist - (HEEL_REACH - KNEE_TRAIL) / 2) / r.jumpLen, 0.2, 0.7);
        if (Math.abs(err) <= JUMP_WINDOW * g.hype.windowFor(r.c)) {
            if (this.isP1(r.c)) this.bump("perfectHurdles");
            g.hype.add(0.7, r.c);
            if (r.c.isPlayer) {
                g.hud.popup(`${this._tag(r)}${say("PERFECT!")}`, px, 55, TONE.great);
                g.audio.perfect();
                g.impact("light");
                g.fx.burst("sparkle", r.a.position.add(new Vector3(0, 1.2, 0)), 12, 0.3);
                r.stride!.speed *= 1.02;
                r.stride!.boost(0.1);
            }
            r.speed *= 1.01;
        } else if (!clean) {
            // the barrier is inside the take-off/landing zone: it goes down when the lead heel (too close)
            // or the trail knee (too early) reaches it
            if (r.c.isPlayer && !this.practicing && hd > r.dist + 2.9 && hd <= r.dist + 3.6 && !r.done.has("astride")) {
                // comes down on top of it
                r.clipAt = hd - 0.02;
                r.sit = true;
                r.skim = 0;
                r.ribbon?.hideGauge("skim");
            } else if (hd >= r.dist - 0.25 && hd <= r.dist + 3.6) {
                r.clipAt = hd < r.dist + 1.5 ? Math.max(r.dist, hd - HEEL_REACH) : Math.min(hd + KNEE_TRAIL, r.dist + r.jumpLen);
                if (r.skim) {
                    r.skim = 0;
                    r.ribbon?.hideGauge("skim");
                }
            } else if (r.c.isPlayer) {
                g.hud.popup(`${this._tag(r)}${say("TOO EARLY")} · ${r.out}`, px, 55, TONE.warn);
                r.stride!.speed *= 0.93;
                r.stride!.boost(-0.1);
            }
        } else if (r.c.isPlayer) {
            g.hud.popup(`${this._tag(r)}${say("GOOD")} · ${r.out}`, px, 55, TONE.good);
        }
    }

    /**
     * The hurdles' opt-in risk: held through the flight, a take-off inside the tight window turns into
     * a skim (speed, crowd, a flat low clearance); any worse and the hurdle wins.
     */
    private _skim(r: Runner): void {
        const g = this.game;
        if (r.stumble > 0 || r.next >= EVENTS_LAYOUT.hurdles.count) return;
        const px = this.game.shoutX(r.c);
        if (r.skimErr <= 0.26) {
            r.speed *= 1.035;
            r.dist += 0.3; // the flat clearance gains real ground (about 0.04 s a barrier)
            if (r.stride) {
                r.stride.speed = r.speed;
                r.stride.boost(0.2);
            }
            g.hype.add(1.1, r.c);
            if (this.isP1(r.c)) {
                this.bump("skims");
                g.replay.mark(say("SKIMMED IT"), { cam: "close", slow: 0.3 });
            }
            g.hud.popup(`${this._tag(r)}${say("SKIMMED!")}`, px, 52, TONE.great);
            g.audio.perfect();
            g.impact("medium", { stop: false });
            g.fx.burst("sparkle", r.a.position.add(new Vector3(0, 0.6, 0)), 18, 0.35);
            g.commentary.say(g.commentary.pick([say("Skimmed it! Barely a gap!"), say("That barrier hardly noticed."), say("Low and flat. Lovely.")]), 3);
        } else {
            r.a.anim.params.aux = 1;
            r.clipAt = Math.max(r.dist, EVENTS_LAYOUT.hurdles.first + r.next * EVENTS_LAYOUT.hurdles.spacing + SHIN_TRAIL);
            r.clipHard = true;
            g.hud.popup(`${this._tag(r)}${say("TOO GREEDY!")} ${r.out}`, px, 52, TONE.bad);
            g.commentary.say(g.commentary.pick([say("Too greedy! The hurdle wins."), say("Wanted it flat. The hurdle disagreed.")]), 3);
        }
    }

    /** Came down on the bar: a moment to reflect, and then it goes over with them. */
    private _sitOn(r: Runner): void {
        const g = this.game;
        const H = EVENTS_LAYOUT.hurdles;
        const h = this._hurdleMeshes[r.lane]?.[r.next];
        if (h && !this._knocked.has(h) && h.rotation.z === 0) this._knocked.set(h, this.time + 0.95);
        r.jumping = false;
        r.sit = false;
        r.dist = H.first + r.next * H.spacing - 0.02;
        r.speed = Math.min(r.speed, 0.5);
        r.knocks++;
        if (this.isP1(r.c)) this.bump("knocks");
        g.impact("medium");
        this._tumble(r, "astride", { clip: "astride", dur: 1.3, drag: 0.2 }, { cam: "lead", slow: 0.4, hold: 1.4 });
    }

    private _knock(r: Runner, crash: boolean, through = false): void {
        const g = this.game;
        const h = this._hurdleMeshes[r.lane]?.[r.next];
        if (h && !this._knocked.has(h) && h.rotation.z === 0) this._knocked.set(h, this.time);
        r.stumble = crash ? 0.7 : 0.35;
        r.speed *= crash ? 0.55 : 0.8;
        if (this.isP1(r.c)) this.bump("knocks");
        g.hype.add(crash ? -1 : -0.5, r.c);
        r.knocks++;
        const show = r.c.isPlayer && !this.practicing;
        const wear = show && r.knocks >= 3 && !!r.worn && !r.worn.isEnabled();
        const cut = show && through && !wear && !r.done.has("shortcut");
        if (wear) {
            // the third one has had enough of being run into
            r.worn!.setEnabled(true);
            h?.setEnabled(false);
            r.done.add("wearing");
            this._blooper(r, "wearing", { cam: "lead" });
        } else if (cut) {
            r.done.add("shortcut");
            this._blooper(r, "shortcut");
        } else if (this.isP1(r.c)) g.replay.mark(crash ? say("CLATTERED IT") : say("CLIPPED IT"), { cam: "close", slow: 0.32 });
        if (r.c.isPlayer) {
            r.stride!.speed = r.speed;
            r.stride!.rattle(crash);
            g.buzz("crash", r.c, crash ? 1 : 0.6);
            g.audio.clank();
            if (!wear && !cut) g.commentary.say(g.commentary.pick(crash ? [say("Down goes the hurdle!"), say("Oh, that's clattered the barrier."), say("A heavy contact there.")] : [say("Just clipped that one."), say("A touch on the barrier.")]), 2);
            if (!wear && !cut) g.hud.popup(`${this._tag(r)}${crash ? say("OUCH!") : say("CLIPPED!")}${r.clipHard ? "" : ` ${r.out}`}`, this.game.shoutX(r.c), 55, TONE.bad);
            r.a.setExpression("wince", 0.8, "effort");
            g.impact(crash ? "medium" : "light");
        }
        g.fx.burst("dust", new Vector3(r.a.position.x + 0.6, 0.3, r.a.position.z), 8, 0.2);
    }

    private _onFinish(r: Runner): void {
        const g = this.game;
        const place = this._finishOrder.length;
        if (place === 1) {
            const cm = g.commentary;
            cm.say(r.c.isPlayer ? cm.pick([say("{name} wins it in {time}!", { name: cm.name(r.c), time: r.time.toFixed(2) }), say("It's {name}! {time}!", { name: cm.name(r.c), time: r.time.toFixed(2) })]) : cm.pick([say("{name} takes it in {time}.", { name: cm.call(r.c), time: r.time.toFixed(2) }), say("{name} gets there first, {time}.", { name: cm.name(r.c), time: r.time.toFixed(2) })]), 5, 3.4);
        }
        if (place === 2 && r.time - this._finishOrder[0].time < 0.03) {
            g.hud.stamp(say("Photo finish"), { tone: TONE.info, size: "md", ms: 1600 });
            g.audio.cheer(1.2, 2.5);
        }
        if (place === 1) {
            g.cameraFlashes(80, 2);
            g.audio.cheer(1.1, 3.5);
            g.audio.applause(4, 1);
            g.stadium.crowd.cheer(1.2, 0.5);
            g.stadium.drawClock(g.stadium.finishClock, r.time.toFixed(2));
            // the home crowd prints the winner's flag (louder still when it is you)
            if (r.c.isPlayer) g.stadium.crowd.cardStunt({ kind: "nation", nation: r.c.nation }, 7);
        }
        if (g.party ? r.c.isPlayer && this._lineAt === null : this.isP1(r.c)) {
            this._lineAt = g.replay.time;
            g.replay.mark(place === 1 ? say("FIRST OVER THE LINE") : place === 2 ? say("SECOND, BY THIS MUCH") : say("THE LINE"), { cam: "lead", slow: 0.3, at: -0.1 });
        }
        if (r.c.isPlayer) {
            const humansLeft = this._humans.some((h) => !h.finished && !h.dq);
            if (!humansLeft) {
                g.hud.hidePrompt();
                g.hud.hideMeter();
                for (const h of this._humans) g.hud.custom(`stride${h.c.playerIndex ?? 1}`, null);
                g.hud.touch(null);
            }
            g.hud.hideRacePos();
            if (g.party) g.hud.home(r.c.playerIndex ?? 1, place, r.time.toFixed(2));
            else {
                g.hud.place(place, r.time.toFixed(2));
                g.hud.clock(r.time.toFixed(2), say("FINAL"));
            }
            if (place === 1) {
                g.audio.fanfare("short");
                g.impact("heavy", { flash: true, stop: false });
            }
        }
        if (this._finishOrder.length === 1) {
            g.hud.leaderboard(say("FINISH"), []);
        }
        g.hud.leaderboard(
            say("FINISH"),
            this._finishOrder.map((x) => ({ flag: this.flag(x.c), name: this.short(x.c), value: x.time.toFixed(2), me: x.c.isPlayer, seat: this.seatOf(x.c) }))
        );
    }
}
