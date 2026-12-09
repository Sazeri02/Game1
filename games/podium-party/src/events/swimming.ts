import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import type { Game } from "../game/game";
import { flagDataUrl } from "../game/nations";
import type { Competitor, EventInfo } from "../game/types";
import { POOL, poolLaneZ, type Pool } from "../world/pool";
import { SportEvent, clamp, difficultyFactor, noise } from "./base";
import { RacePace } from "../world/broadcast";
import { PALETTE } from "../engine/look";
import { TONE } from "../ui/tone";
import { trait } from "../game/rivals";

const IDEAL = 0.44; // seconds between strokes for a perfect rhythm
/** Root (hips) x at which the outstretched hand touches the wall. */
const TOUCH_X = POOL.endX - 1.3;
const STROKE_GAIN = 0.41;
const DRAG = 0.19;

interface Swimmer {
    c: Competitor;
    a: Athlete;
    lane: number;
    x: number;
    v: number;
    phase: "block" | "dive" | "glide" | "swim" | "done";
    t: number;
    reaction: number;
    time: number;
    o2: number;
    breathing: number;
    lastStroke: number;
    lastSide: "left" | "right" | null;
    vTarget: number;
    strokePhase: number;
    celebrated: boolean;
    splashT: number;
    streak: number;
    gasped: boolean;
    strokeRate: number;
}

export class Swimming extends SportEvent {
    private _halfCalled = false;
    private readonly _swimmers: Swimmer[] = [];
    private _horn = -1;
    private _pace: RacePace | null = null;
    private _state: "pre" | "marks" | "race" | "post" = "pre";
    private _finishOrder: Swimmer[] = [];
    private _falseStart = false;
    private _slowDone = false;
    private _posT = 0;
    private _lastPlace = 0;
    /** Take times (seconds into the recorded race) of the moments the replay can be built around. */
    private _gaspAt: number | null = null;
    private _touchAt: number | null = null;

    constructor(game: Game, info: EventInfo, field: Competitor[]) {
        super(game, info, field);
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
        return this.game.party && s.c.playerIndex ? `P${s.c.playerIndex} ` : "";
    }

    /** HUD slot for a human: centred in solo play, left/right halves in party mode. */
    private _slot(s: Swimmer): { key: string; x: number } {
        if (!this.game.party) return { key: "", x: 50 };
        return s.c.playerIndex === 2 ? { key: "2", x: 75 } : { key: "1", x: 25 };
    }

    protected setup(): void {
        for (const c of this.field) this.ath(c).setBib(null);
        const rec = this.game.save.record(this.info.id).value;
        const pb = this.game.party ? undefined : this.game.save.data.personalBests[this.info.id];
        this._pace = new RacePace(
            this.game.scene,
            [
                { spec: { id: "record", label: "Record pace", value: rec.toFixed(2), at: 0, color: PALETTE.butter }, total: rec },
                ...(pb !== undefined && isFinite(pb) && pb > rec + 0.05 ? [{ spec: { id: "best", label: "Your best", value: pb.toFixed(2), at: 0, color: "#49c2b4" }, total: pb }] : []),
            ],
            { z0: poolLaneZ(1) - POOL.laneWidth / 2, z1: poolLaneZ(POOL.lanes) + POOL.laneWidth / 2, y: POOL.waterY + 0.06, tagScale: 0.9 },
            { startX: POOL.startX, length: POOL.length, tau: 0.9, react: 0.2 }
        );
        const lanes = [4, 5, 3, 6, 2, 7, 1, 8];
        const order = this.field.slice().sort((a, b) => (a.isPlayer !== b.isPlayer ? (a.isPlayer ? -1 : 1) : a.isPlayer ? (a.playerIndex ?? 1) - (b.playerIndex ?? 1) : b.skill - a.skill));
        const diff = difficultyFactor(this.game);
        order.forEach((c, i) => {
            const a = this.ath(c);
            const lane = lanes[i];
            a.setVisible(true);
            a.groundY = POOL.deckY;
            a.teleport(new Vector3(POOL.startX - 2.2, POOL.deckY, poolLaneZ(lane)), Math.PI / 2);
            a.play(i % 2 ? "ready" : "idle", { fade: 0, time: Math.random() * 2 });
            a.setExpression("determined");
            this._swimmers.push({
                c,
                a,
                lane,
                x: POOL.startX,
                v: 0,
                phase: "block",
                t: 0,
                reaction: Math.max(0.12, 0.15 + (1 - c.skill) * 0.12 + Math.random() * 0.05 - trait(c, "start") * 0.03),
                time: 0,
                o2: 1,
                breathing: 0,
                lastStroke: 0,
                lastSide: null,
                vTarget: 1.95 + 0.3 * c.skill + diff * 0.1 + noise() * 0.03,
                strokePhase: Math.random(),
                celebrated: false,
                splashT: 0,
                strokeRate: 1 / IDEAL,
                streak: 0,
                gasped: false,
            });
        });
        this.pool.drawBoard("50m FREESTYLE", "FINAL", this._swimmers.slice().sort((a, b) => a.lane - b.lane).map((s) => ({ name: `L${s.lane} ${this.short(s.c)}`, value: s.c.nation.code })));
        this.game.audio.setCrowd(0.4);
    }

    public dispose(): void {
        this._pace?.dispose();
        for (const sw of this._swimmers) sw.a.groundY = 0;
        for (const k of ["", "1", "2"]) {
            this.game.hud.hideOxygen(k);
            this.game.hud.hideRing(k);
        }
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(POOL.startX + 8, 4.5, 15), target: new Vector3(POOL.startX, 0.5, 0), fov: 0.8 }, true);
        g.hud.badge(this.info, "Final");
        await this.showIntro();
        // pan along the blocks
        g.cam.shot({ position: new Vector3(POOL.startX + 4, 2.2, -12), target: new Vector3(POOL.startX - 2, 1.2, -2), fov: 0.7 });
        for (const s of this._swimmers) {
            s.a.play(s.c.isPlayer ? "wave" : "ready", { fade: 0.3 });
            s.a.lookAt(g.cam.position.clone());
        }
        const me = this._me;
        if (me) g.hud.lowerThird(String(me.lane), flagDataUrl(me.c.nation, 66, 44), me.c.name, `${me.c.nation.name} (you)`);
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
        g.cam.shot({ position: new Vector3(POOL.endX - 3.5, 1.8, poolLaneZ(w.lane) + 3), target: new Vector3(POOL.endX - 0.5, 0, poolLaneZ(w.lane)), fov: 0.7 });
        this.pool.drawBoard("50m FREESTYLE", "RESULTS", this._finishOrder.map((s) => ({ name: this.short(s.c), value: s.time.toFixed(2) })));
        await this.wait(3);
        this.finish(this._swimmers.map((s) => ({ competitor: s.c, value: s.time, note: s.c.isPlayer ? `Reaction ${s.reaction.toFixed(2)}s` : undefined })));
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
        }
        const humans = this._humans.filter((h) => h.phase === "block");
        const z = humans.length ? humans.reduce((a, h) => a + poolLaneZ(h.lane), 0) / humans.length : 0;
        g.cam.shot({ position: new Vector3(POOL.startX + 3.5, 1.6, z + 4.2), target: new Vector3(POOL.startX - 0.6, 0.9, z - 0.4), fov: 0.7 });
        g.hud.cue("Take your marks", 1, 0);
        if (g.party) g.hud.prompt([g.controls(humans[0]?.c ?? this.field[0]).keys.action, g.controls(humans[1]?.c ?? this.field[1]).keys.action], "P1 / P2: dive on the horn!");
        else g.hud.prompt(["SPACE"], "Dive on the horn");
        g.hud.touch(["l", "r", "a"], "DIVE");
        this._state = "marks";
        g.audio.setCrowd(0.1);
        const hold = 1.6 + Math.random() * 1.4;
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
            g.audio.aww();
            if (this._falseStart) {
                g.hud.stamp("Disqualified", { tone: TONE.bad, sub: `${this._tag(e)}Second false start`, ms: 2200 });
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
                this._falseStart = true;
                g.hud.stamp("False start", { tone: TONE.bad, sub: `${this._tag(e)}One more and you're out`, ms: 2000 });
                await this.wait(2.2);
                return false;
            }
        }
        this._horn = this.time;
        this._state = "race";
        g.replay.begin(this._swimmers.map((s) => s.a));
        g.audio.horn();
        g.audio.cheer(0.8, 2.5);
        this.pool.crowd.cheer(0.9, 0.55);
        g.audio.setCrowd(0.65);
        g.hud.cue("GO!", 3, 800, true);
        g.cam.follow(() => this._shot(), false, 3, 5);
        return true;
    }

    /**
     * The director's replay of your swim: the last stretch into the wall, or, if you ran out of
     * air on the way, the gasp that cost you the race.
     */
    private async _raceReplay(): Promise<void> {
        const g = this.game;
        const mine = this._swimmers.find((s) => this.isP1(s.c) && isFinite(s.time));
        if (!mine || !g.replay.hasTake || this._touchAt === null) {
            g.replay.cancel();
            return;
        }
        const cm = g.commentary;
        const place = this._finishOrder.indexOf(mine);
        const ahead = this._finishOrder[place === 0 ? 1 : 0];
        const margin = ahead ? Math.abs(ahead.time - mine.time) : 0;
        const gasp = this._gaspAt !== null && this._touchAt - this._gaspAt < 15;
        const close = margin < 0.1;
        const lines = gasp
            ? ["Out of air, and the pool knows it. Watch the shoulders go.", "That is the moment the lungs filed a complaint.", "Never breathe late. Here is why."]
            : place === 0
              ? close
                  ? [`By ${margin.toFixed(2)} seconds. That is a fingernail.`, "Touch it and pray. They did both.", "Look at that finish. Nobody breathes in the last five metres."]
                  : ["Clean from the dive to the wall. Textbook.", "Stroke after stroke, on the beat. That's a swimmer.", "And the breath, right where you want it."]
                : place < 3
                  ? close
                      ? [`${margin.toFixed(2)} seconds. One more stroke and it is a different story.`, "So close. The wall does not care how close.", "The last stretch again. Count the strokes."]
                      : ["A podium swim. Here is the closing stretch.", "Well swum. Let's look at the last length again.", "Not the win, but look at that rhythm."]
                  : ["Another look at the last lap.", "The stroke rhythm is the whole race. Watch it again.", "We'll leave the lane lines out of it. Replay."];
        const touch = this._touchAt;
        await g.replay.play({
            focus: mine.a,
            reel: { event: this.info.id, score: 1 + (gasp ? 2 : place === 0 ? 2.2 : place < 3 ? 1.2 : 0) + (close ? 0.8 : 0) + Math.min(1, g.hype.value * 0.15) },
            title: `50m freestyle · ${mine.time.toFixed(2)}`,
            sub: cm.pick(lines),
            dist: 9,
            air: true,
            raise: 5,
            chalkMid: 0.45,
            chalkScale: 0.55,
            from: gasp ? this._gaspAt! - 2.2 : touch - 6.5,
            to: touch + 1.6,
        });
    }

    private _shot(): { position: Vector3; target: Vector3; fov: number } {
        const live = this._humans.filter((h) => h.phase !== "done");
        const lead = this._swimmers.reduce((a, b) => (b.x > a.x ? b : a));
        const f = live.length ? live.reduce((a, b) => (b.x > a.x ? b : a)) : lead;
        const z = live.length ? live.reduce((a, h) => a + poolLaneZ(h.lane), 0) / live.length : poolLaneZ(f.lane);
        if (f.phase === "block" || f.phase === "dive") return { position: new Vector3(f.x + 3, 2.2, z + 5), target: new Vector3(f.x + 2, 0, z), fov: 0.75 };
        // the touch: high on the deck above the pennant line, the wall and the lanes side by side
        if (POOL.endX - f.x < 7 && this._finishOrder.length === 0) return { position: new Vector3(POOL.endX - 0.8, 3.8, z + 6.8), target: new Vector3(POOL.endX - 2.4, 0, z), fov: 0.62 };
        return { position: new Vector3(f.x + 2.5, 3.2, z + 7.5), target: new Vector3(f.x + 1.5, -0.2, z), fov: 0.72 };
    }

    protected tick(dt: number): void {
        const g = this.game;
        if (this._state !== "race" && this._state !== "post") return;
        const raceT = this.time - this._horn;
        this._pace?.update(raceT);
        for (const s of this._swimmers) this._update(s, dt, raceT);
        if (this._state === "race" && !this._halfCalled) {
            const order = this._swimmers.filter((s) => s.phase === "swim").sort((a, b) => b.x - a.x);
            if (order.length && order[0].x > (POOL.startX + POOL.endX) / 2) {
                this._halfCalled = true;
                const cm = g.commentary;
                cm.say(order[0].c.isPlayer ? `${cm.name(order[0].c)} leads at halfway!` : `${cm.call(order[0].c)} leads at halfway.`, 2);
            }
        }
        if (this._state === "race") this._runningOrder(dt);
        const me = this._me;
        if (me && this._state === "race") {
            g.hud.clock((!g.party && me.phase === "done" && isFinite(me.time) ? me.time : raceT).toFixed(2), "TIME");
        }
    }

    /** Solo only: the field is drawn gently towards the player mid-length; the last 8 m are pure. */
    private _packDrama(s: Swimmer): number {
        const me = this._me;
        if (this.game.party || !me || me.phase !== "swim") return 1;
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
        const last = (s: Swimmer) => s.c.name.split(" ").slice(-1)[0];
        if (place === 1) {
            const second = order[1];
            g.hud.racePos(1, "Leads by", second ? ((me.x - second.x) / v).toFixed(2) : "0.00");
        } else {
            const lead = order[0];
            g.hud.racePos(place, `Behind ${last(lead)}`, `+${(Math.max(0, lead.x - me.x) / v).toFixed(2)}`);
        }
        if (this._lastPlace && place !== this._lastPlace && me.phase === "swim") {
            const cm = g.commentary;
            if (place < this._lastPlace) {
                g.audio.blip(place === 1 ? 1.5 : 1.25);
                const passed = order[place];
                if (this.isP1(me.c)) g.replay.mark(passed?.c.rival ? `PAST ${last(passed).toUpperCase()}` : "MOVING UP", { cam: "tele", slow: 0.6, hold: 0.8, core: 0.7 });
                if (passed?.c.rival) cm.say(cm.pick([`${cm.name(me.c)} edges past ${cm.call(passed.c)}!`, `${cm.call(passed.c)} has been reeled in!`]), 3);
            } else {
                const passer = order[place - 2];
                if (passer?.c.rival) cm.say(`${cm.call(passer.c)} surges past ${cm.name(me.c)}!`, 3);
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
                const go = ctl ? ctl.pressed("action") || ctl.bot : raceT >= s.reaction;
                if (go) {
                    s.reaction = raceT;
                    s.phase = "dive";
                    s.t = 0;
                    a.squash(0.2);
                    if (isP) {
                        g.hud.popup(`${this._tag(s)}Reaction ${raceT.toFixed(2)}`, this._slot(s).x, 62, raceT < 0.25 ? TONE.good : TONE.great);
                        g.audio.whoosh(1, 0.3);
                        g.hud.hidePrompt();
                    }
                } else if (isP && raceT > 4) {
                    // fell asleep on the block: push off automatically
                    s.reaction = raceT;
                    s.phase = "dive";
                    s.t = 0;
                }
                break;
            }
            case "dive": {
                a.groundY = null;
                const T = 0.75;
                const u = clamp(s.t / T, 0, 1);
                s.x = POOL.startX - 0.45 + 4.6 * u;
                a.position.x = s.x;
                a.position.y = 0.78 + (surfaceY - 0.25 - 0.78) * u + Math.sin(u * Math.PI) * 0.7;
                a.anim.params.amount = 0.2 + u * 0.8;
                if (u >= 1) {
                    s.phase = "glide";
                    s.t = 0;
                    s.v = 3.6;
                    g.fx.burst("splash", new Vector3(s.x, 0.05, poolLaneZ(s.lane)), isP ? 70 : 30, 0.4, 1.1);
                    g.fx.rings(new Vector3(s.x, 0, poolLaneZ(s.lane)), isP ? 1.3 : 0.9, 2, 1.1);
                    if (isP) {
                        g.audio.splash(0.6);
                        if (g.party) g.hud.prompt(["A", "D", "←", "→"], "Stroke in rhythm, breathe with W or ↑");
                        else g.hud.prompt(["←", "→"], "Stroke in time with the ring, SPACE to breathe");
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
                    a.play("swim", { fade: 0.35 });
                    if (isP) a.setExpression("grit");
                }
                break;
            }
            case "swim": {
                if (isP) this._playerStroke(s, dt);
                else {
                    // closers find more in the second half of the length
                    const late = s.x > (POOL.startX + POOL.endX) / 2 ? 1 + trait(s.c, "finish") * 0.02 : 1;
                    s.v += (s.vTarget * late * this._packDrama(s) - s.v) * (1 - Math.exp(-dt * 1.5));
                    s.strokePhase += dt / (IDEAL * 2);
                    a.anim.params.aux = Math.max(0, Math.sin(s.strokePhase * Math.PI * 2 / 3)) > 0.97 ? 1 : 0;
                }
                s.v -= DRAG * s.v * s.v * dt * (isP ? 1 : 0);
                s.x += s.v * dt;
                a.position.x = s.x;
                a.position.y = surfaceY + Math.sin(this.time * 7 + s.lane) * 0.02;
                a.anim.params.phase = isP ? a.anim.params.phase : s.strokePhase;
                a.anim.params.speed = clamp(s.v / 2.6, 0, 1);
                s.splashT -= dt;
                if (s.splashT <= 0) {
                    s.splashT = 0.16;
                    g.fx.burst("spray", new Vector3(s.x - 0.9, 0.05, poolLaneZ(s.lane)), 3, 0.15, 0.7);
                }
                if (s.x >= TOUCH_X) this._touch(s, raceT, dt);
                break;
            }
            case "done": {
                s.v *= Math.exp(-dt * 3);
                if (!s.celebrated && isFinite(s.time)) {
                    s.celebrated = true;
                    a.position.x = POOL.endX - 0.7;
                    a.position.y = -a.dims.legLength * 0.95;
                    a.heading = -Math.PI / 2;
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

    private _playerStroke(s: Swimmer, dt: number): void {
        const g = this.game;
        const a = s.a;
        const since = this.time - s.lastStroke;
        // breathing
        s.o2 -= dt / 6.5;
        if (s.breathing > 0) s.breathing -= dt;
        const ctl = g.controls(s.c);
        const slot = this._slot(s);
        const wantBreath = ctl.pressed("action") || (ctl.bot && s.o2 < 0.3 && s.breathing <= 0);
        if (wantBreath && s.breathing <= 0) {
            const good = s.o2 < 0.4;
            s.breathing = 0.35;
            s.o2 = 1;
            s.v *= good ? 0.97 : 0.88;
            a.anim.params.aux = 1;
            g.audio.blip(good ? 1.6 : 0.8);
            if (good) g.hud.popup(`${this._tag(s)}BREATH!`, slot.x, 52, TONE.info);
        }
        if (s.breathing <= 0) a.anim.params.aux = 0;
        const outOfAir = s.o2 <= 0;
        if (outOfAir) {
            s.o2 = 0;
            if (!s.gasped && this.isP1(s.c)) {
                s.gasped = true;
                this.bump("outOfAir");
                g.hype.add(-0.4);
                this._gaspAt = g.replay.time;
                g.replay.mark("OUT OF AIR", { cam: "tele", slow: 0.45, hold: 1.2, core: 0.8 });
            }
            if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) g.hud.popup(`${this._tag(s)}NEED AIR!`, slot.x, 52, TONE.bad);
        }
        g.hud.oxygen(s.o2, s.o2 < 0.4 && Math.floor(this.time * 6) % 2 === 0, slot.key);
        // strokes
        const mash = ctl.bot ? (since >= IDEAL ? { side: "x" } : null) : ctl.pressed("left") ? { side: "left" } : ctl.pressed("right") ? { side: "right" } : null;
        if (mash) {
            const ratio = since / IDEAL;
            let q: number;
            const sameSide = mash.side !== "x" && mash.side === s.lastSide;
            const w = g.hype.window;
            if (sameSide) q = 0.2;
            else if (ratio < 0.7) q = 0.12;
            else if (ratio < 1 - 0.14 * w) q = 0.7;
            else if (ratio <= 1 + 0.18 * w) q = 1.08;
            else q = 0.85;
            if (this.isP1(s.c)) {
                s.streak = q >= 1 ? s.streak + 1 : 0;
                this.stats.bestStreak = Math.max(this.stats.bestStreak ?? 0, s.streak);
                if (q >= 1 && s.streak % 4 === 0) g.hype.add(0.5);
            }
            if (outOfAir) q *= 0.45;
            if (ratio < 0.7) s.v *= 0.97;
            s.v += STROKE_GAIN * q;
            s.lastStroke = this.time;
            s.lastSide = mash.side === "x" ? (s.lastSide === "left" ? "right" : "left") : (mash.side as "left" | "right");
            s.strokeRate = clamp(1 / Math.max(0.05, since), 0.8, 3.5);
            g.audio.stroke();
            g.fx.burst("splash", new Vector3(s.x + 0.4, 0.05, poolLaneZ(s.lane) + (s.lastSide === "left" ? 0.3 : -0.3)), 10, 0.15, 0.6);
            if (q >= 1) g.hud.popup(`${this._tag(s)}GREAT`, slot.x, 58, TONE.good);
            else if (q < 0.3) g.hud.popup(`${this._tag(s)}SPLASHY`, slot.x, 58, TONE.warn);
        }
        // arms turn at the current stroke tempo (one stroke = half a cycle); slows if idle
        if (since > 1) s.strokeRate = Math.max(0.6, s.strokeRate - dt * 2);
        a.anim.params.phase += (dt * s.strokeRate) / 2;
        a.effort = clamp(s.v / 2.6, 0, 1);
        const ring = clamp(since / IDEAL, 0, 1.4) / 1.4;
        g.hud.ring(ring, 0.86 / 1.4, 1.18 / 1.4, `${this._tag(s)}${(s.v * 3.6).toFixed(1)}`, false, slot.key, slot.x);
    }

    private _touch(s: Swimmer, raceT: number, dt: number): void {
        const g = this.game;
        const over = (s.x - TOUCH_X) / Math.max(0.01, s.v);
        s.time = raceT - over;
        void dt;
        s.phase = "done";
        this._finishOrder.push(s);
        const place = this._finishOrder.length;
        g.fx.burst("splash", new Vector3(POOL.endX - 0.5, 0.1, poolLaneZ(s.lane)), 30, 0.3);
        g.fx.rings(new Vector3(POOL.endX - 0.6, 0, poolLaneZ(s.lane)), 0.9, 2, 0.9);
        if (this.isP1(s.c)) {
            this._touchAt = g.replay.time;
            g.replay.mark(place === 1 ? "FIRST TO THE WALL" : "THE TOUCH", { cam: "tele", slow: 0.3, hold: 1.4, core: 0.9, fx: () => g.audio.splash(0.5) });
        }
        if (place === 1) {
            g.audio.cheer(1.1, 3.5);
            g.audio.applause(4, 1);
            this.pool.crowd.cheer(1.2, 0.5);
            const cm = g.commentary;
            cm.say(s.c.isPlayer ? `${cm.name(s.c)} touches first! ${s.time.toFixed(2)}!` : `${cm.call(s.c)} gets the touch, ${s.time.toFixed(2)}.`, 5, 3.2);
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
            g.hud.place(place, s.time.toFixed(2), { who: g.party ? `Player ${s.c.playerIndex}` : undefined });
            if (place === 1) g.impact("heavy", { flash: true, stop: false });
            if (!g.party) g.hud.clock(s.time.toFixed(2), "FINAL");
        }
        if (!this._slowDone && place === 1) {
            this._slowDone = true;
            g.slowMo(0.3, 0.5);
        }
        g.hud.leaderboard(
            "TOUCH",
            this._finishOrder.map((x) => ({ flag: this.flag(x.c), name: this.short(x.c), value: x.time.toFixed(2), me: x.c.isPlayer }))
        );
    }
}
