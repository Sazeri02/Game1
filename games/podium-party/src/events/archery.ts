import { hands, slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { CreatePlane, DynamicTexture, Mesh, Quaternion, TransformNode, Vector3, type Scene } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import { PALETTE } from "../engine/look";
import { hex } from "../world/geo";
import type { Athlete } from "../characters/athlete";
import type { Game } from "../game/game";
import { BLOOPERS, type BlooperId } from "../game/bloopers";
import { flagDataUrl } from "../game/nations";
import type { Competitor, EventInfo } from "../game/types";
import { h, lampDigits } from "../ui/ui";
import { EVENTS_LAYOUT } from "../world/layout";
import { WindFlags, buildArrow, buildBow, buildTarget } from "../world/props";
import { SportEvent, clamp, difficultyFactor, noise } from "./base";
import { TONE } from "../ui/tone";
import { PulseMeter } from "./pulseMeter";
import { trait } from "../game/rivals";
import { Hype } from "../game/hype";
import type { Controls } from "../core/input";
import { loud, t, tr } from "../text/t";
import { FONT_DISPLAY } from "../world/paint";

const AR = EVENTS_LAYOUT.archery;
const ENDS = 2;
/** Seconds between heartbeats at the start of full draw (the heart quickens as the hold goes on). */
const BEAT = 0.85;
/** Heart cycle phases: the lub at 0, the dub here, then diastole, the lull to loose in. */
const DUB = 0.3;
const LULL_FROM = 0.42;
const LULL_TO = 0.97;
/** Sideways drift at the target (m) per m/s of crosswind. */
const DRIFT = 0.035;
/** Sight windage range (m/s of crosswind), in clicks of 0.5. */
const SIGHT_MAX = 4;
const ARROWS = 3;
const FACE_R = 0.61;
/** Seconds to loose each arrow (the clock shows for the last ten); an arrow not shot scores a miss. */
const SHOT_CLOCK = 40;
const TARGET_Y = 1.3;
/** Half the straw butt, and how far behind its face the painted wall is (m). */
const BUTT = 0.65;
const WALL = 2.62;

function ringScore(r: number): number {
    if (r > FACE_R) return 0;
    return Math.min(10, 10 - Math.floor(r / (FACE_R / 10)));
}

interface Shot {
    phase: "ready" | "draw" | "aim" | "flight" | "hit" | "done";
    t: number;
    hold: number;
    draw: number;
    aim: { x: number; y: number };
    wind: { x: number; y: number };
    impact: { x: number; y: number };
    score: number;
    arrow: Mesh | null;
    from: Vector3;
    to: Vector3;
    p1: boolean;
    c: Competitor;
    /** heart cycles at full draw (fraction = where in the beat we are) */
    beat: number;
    /** in the diastolic lull */
    lull: boolean;
    /** 0..1, eases in through the lull: the sight settles */
    calm: number;
    /** sight windage dialled before the draw (m/s of crosswind it cancels) */
    windage: number;
    sightRaw: number;
    showtime: boolean;
    n: number;
    /** seconds since the archer stepped up: the shot clock */
    clock: number;
    /** how this one is going wrong */
    oops: BlooperId | null;
    /** the height the arrow fell from, when it was dropped */
    drop: number;
}

/**
 * The painted backstop behind the boards. The print keeps to the edges: at the height of the faces
 * there is one calm tone, so in the scope a target reads against that and not against the crowd.
 */
function buildBackstop(scene: Scene): Mesh {
    const W = 2048, H = 692;
    const wide = 16, high = 5.4;
    const m = W / wide;
    const tex = new DynamicTexture("backstopPrint", { width: W, height: H }, scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const y = (up: number) => H - up * m;
    // the archers look at the back of the plane
    c.translate(W, 0);
    c.scale(-1, 1);
    const tone = c.createLinearGradient(0, 0, 0, H);
    tone.addColorStop(0, "#2b3f74");
    tone.addColorStop(0.55, "#2f5a7c");
    tone.addColorStop(1, "#2c6a78");
    c.fillStyle = tone;
    c.fillRect(0, 0, W, H);
    // a low sun behind the middle butt, in rings a shade apart
    for (const [r, alpha] of [[4.3, 0.09], [3.5, 0.1], [2.7, 0.1]]) {
        c.fillStyle = `rgba(255, 214, 140, ${alpha})`;
        c.beginPath();
        c.arc(W / 2, y(0.9), r * m, 0, Math.PI * 2);
        c.fill();
    }
    // two ridges of coast along the foot of the wall
    for (const [base, swell, fill] of [[0.95, 0.42, "#25506d"], [0.55, 0.3, "#1d3c5c"]] as const) {
        c.fillStyle = fill;
        c.beginPath();
        c.moveTo(0, H);
        for (let x = 0; x <= W; x += 16) c.lineTo(x, y(base + swell * Math.sin(x / 190 + base * 9) + 0.12 * Math.sin(x / 61)));
        c.lineTo(W, H);
        c.fill();
    }
    // the five-band stripe comes up from one corner, runs along the top and dives into the other
    c.lineCap = "butt";
    PALETTE.stripe.forEach((tint, k) => {
        const off = k * 0.19 * m;
        c.strokeStyle = tint;
        c.lineWidth = 0.2 * m;
        c.beginPath();
        c.moveTo(-20, y(2.2) + off);
        c.bezierCurveTo(1.3 * m, y(2.2) + off, 1.1 * m, y(4.75) + off, 3.1 * m, y(4.75) + off);
        c.lineTo(W - 3.1 * m, y(4.75) + off);
        c.bezierCurveTo(W - 1.1 * m, y(4.75) + off, W - 1.3 * m, y(2.2) + off, W + 20, y(2.2) + off);
        c.stroke();
    });
    // the numbers of the butts, each over its own board
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `italic 900 ${1.15 * m}px ${FONT_DISPLAY}`;
    for (let i = -1; i <= 1; i++) {
        c.fillStyle = "#f6eedc";
        c.globalAlpha = 0.82;
        c.fillText(String(i + 2), W / 2 + i * 3.2 * m, y(3.05));
        c.globalAlpha = 1;
    }
    c.font = `italic 900 ${0.86 * m}px ${FONT_DISPLAY}`;
    c.fillStyle = PALETTE.butter;
    for (const side of [-1, 1]) c.fillText("70 M", W / 2 + side * 6.65 * m, y(1.15));
    // kick board
    c.fillStyle = PALETTE.ink;
    c.fillRect(0, y(0.24), W, 0.24 * m);
    c.fillStyle = PALETTE.butter;
    for (let x = 0; x < W; x += m * 0.5) c.fillRect(x, y(0.2), m * 0.25, 0.05 * m);
    tex.update(true);
    const back = CreatePlane("archeryBackstop", { width: wide, height: high }, scene);
    back.position.set(AR.targetX + 2.6, high / 2, AR.z);
    back.rotation.y = Math.PI / 2;
    const mat = toonMaterial(scene, "backstop", { rim: 0, emissive: hex("#3a3a4c"), backFaceCulling: false });
    mat.diffuseTexture = tex;
    back.material = mat;
    back.isPickable = false;
    return back;
}

export class Archery extends SportEvent {
    private readonly _scores = new Map<string, number[]>();
    private readonly _targets: TransformNode[] = [];
    private readonly _arrows: Mesh[] = [];
    /** the arrow in the air */
    private readonly _loosed: Mesh[] = [];
    public override get flying(): readonly Mesh[] {
        return this._loosed;
    }
    /** each archer's latest arrow this end (the board shows it beside the total) */
    private readonly _last = new Map<string, number>();
    private _bow: { bow: Mesh; stringTop: Mesh; stringBottom: Mesh } | null = null;
    private _shot: Shot | null = null;
    private _archer: Athlete | null = null;
    private _end = 0;
    private _flags: WindFlags | null = null;
    private _wind = { x: (chance() - 0.5) * 6, y: (chance() - 0.5) * 2.5 };
    private readonly _sight = new Map<string, number>();
    private _shots = 0;
    private readonly _pulse = new PulseMeter(LULL_FROM, LULL_TO);
    private _secondsLeft = 0;
    /** the archer who is up: every draw, aim and loose goes through their own controls */
    private _ctl: Controls | null = null;
    private _ptrDown: Controls | null = null;
    private readonly _onDown = (e: PointerEvent) => {
        if ((e.target as HTMLElement).closest?.(".tbtn, button") || !this._ctl) return;
        this._ptrDown = this._ctl;
        this._ctl.virtual("action", true, "ptr");
        this.game.input.pointerAim = true;
    };
    private readonly _onMove = (e: PointerEvent) => {
        if (!this._ptrDown || !this._shot) return;
        this._shot.aim.x -= e.movementX * 0.0016;
        this._shot.aim.y -= e.movementY * 0.0016;
    };
    private readonly _onUp = () => {
        if (!this._ptrDown) return;
        this._ptrDown.virtual("action", false, "ptr");
        this._ptrDown = null;
        this.game.input.pointerAim = false;
    };

    constructor(game: Game, info: EventInfo, field: Competitor[]) {
        super(game, info, field);
    }

    private get _targetPos(): Vector3 {
        return new Vector3(AR.targetX, TARGET_Y, AR.z);
    }

    protected setup(): void {
        const g = this.game;
        for (let i = -1; i <= 1; i++) {
            const t = buildTarget(g.scene);
            t.position.set(AR.targetX, TARGET_Y, AR.z + i * 3.2);
            t.rotation.y = -Math.PI / 2;
            this._targets.push(t);
        }
        this._targets.push(buildBackstop(g.scene));
        this._bow = buildBow(g.scene);
        // pennants on the target stands (in the scope) and down both sides of the range
        const spots: { x: number; z: number; h: number; scale?: number }[] = [-1, 0, 1].map((i) => ({ x: AR.targetX + 0.4, z: AR.z + i * 3.2 + 0.85, h: 2.75 }));
        for (const x of [AR.x + 18, AR.x + 40, AR.x + 60]) for (const side of [-1, 1]) spots.push({ x, z: AR.z + side * 6.5, h: 4.2, scale: 1.5 });
        this._flags = new WindFlags(g.scene, spots);
        this._flags.ribbonRoot.setEnabled(false);
        this._setWind(this._wind);
        this.field.forEach((c, i) => {
            const a = this.ath(c);
            a.setVisible(true);
            a.teleport(new Vector3(AR.x - 4 - (i % 4) * 1.1, 0, AR.z + 3 + Math.floor(i / 4) * 1.2), Math.PI / 2 + 0.4);
            a.play(i % 2 ? "idle" : "clap", { fade: 0, time: chance() * 2 });
        });
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, t("ARCHERY"), t("FINAL"), this.info.color);
        const canvas = g.renderer.engine.getRenderingCanvas()!;
        canvas.addEventListener("pointerdown", this._onDown);
        window.addEventListener("pointermove", this._onMove);
        window.addEventListener("pointerup", this._onUp);
        g.stadium.crowd.excitement = 0.15;
    }

    public dispose(): void {
        const g = this.game;
        const canvas = g.renderer.engine.getRenderingCanvas()!;
        canvas.removeEventListener("pointerdown", this._onDown);
        window.removeEventListener("pointermove", this._onMove);
        window.removeEventListener("pointerup", this._onUp);
        g.input.pointerAim = false;
        for (const t of this._targets) t.dispose(false, true);
        for (const a of this._arrows) a.dispose();
        if (this._bow) for (const m of [this._bow.bow, this._bow.stringTop, this._bow.stringBottom]) m.dispose();
        this._flags?.dispose();
        g.audio.lull(0);
        g.hud.custom("aim", null);
        g.hud.custom("wind", null);
        g.hud.custom("sight", null);
        g.hud.custom("shotclock", null);
        g.hud.touchChannel = 0;
        if (this._archer) this._archer.anim.overlay("bow", null, { fade: 0 });
    }

    private _total(c: Competitor): number {
        return (this._scores.get(c.id) ?? []).reduce((a, b) => a + b, 0);
    }

    private _standings(): Competitor[] {
        return this.field.slice().sort((a, b) => this._total(b) - this._total(a));
    }

    private _board(): void {
        this.game.hud.leaderboard(
            t("END {n} / {of}", { n: this._end, of: ENDS }),
            this._standings().map((c) => {
                const last = this._last.get(c.id);
                return { flag: this.flag(c), name: this.short(c), value: String(this._total(c)), last: last === undefined ? undefined : last === 0 ? "M" : `+${last}`, me: c.isPlayer, seat: this.seatOf(c), active: c === this._shot?.c && this._shot.phase !== "done" };
            })
        );
    }

    private _aiArrow(c: Competitor): number {
        // Rayleigh-distributed miss distance around the centre
        const sigma = (0.04 + (1 - c.skill) * 0.07 - difficultyFactor(this.game) * 0.012) * (1 - 0.2 * trait(c, "nerve"));
        const r = sigma * Math.sqrt(-2 * Math.log(Math.max(1e-6, chance())));
        const ang = chance() * Math.PI * 2;
        // the crosswind they read wrong: a gust after they dialled (the better the archer, the closer)
        const misread = (chance() - 0.5) * 7 * DRIFT * (0.3 - 0.22 * c.skill);
        return ringScore(Math.hypot(r * Math.cos(ang) + misread, r * Math.sin(ang)));
    }

    /** Wind in the range's frame: +x drifts the arrow screen-left (toward -z), +y lifts it. */
    private _setWind(w: { x: number; y: number }): void {
        // a steady breeze down the range plus the crosswind: the pennants swing round with it
        this._flags?.set(1, -w.x);
    }

    protected async script(): Promise<void> {
        const g = this.game;
        // (from the far side: there is a parasol on the near one)
        g.cam.shot({ position: new Vector3(AR.x - 6, 2.5, AR.z - 5), target: new Vector3(AR.targetX, 1.2, AR.z), fov: 0.6 }, true);
        g.hud.badge(this.info, t("Final · 2 × 3 arrows"));
        await this.showIntro();
        const humans = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        const rivals = this.field.filter((c) => !c.isPlayer);
        for (this._end = 1; this._end <= ENDS; this._end++) {
            // the rivals shoot on the next butts: their arrows come up one at a time, each beside
            // yours, so every arrow you shoot is set against one from each of them
            const pending = new Map(rivals.map((c) => [c.id, Array.from({ length: ARROWS }, () => this._aiArrow(c))]));
            this._last.clear();
            this._board();
            g.hud.slate(this._end === 2 ? t("Final end") : t("End {n}", { n: this._end }), this._end === 2 ? t("three arrows") : t("of {n}", { n: 2 }), 1300);
            await this.wait(1.2);
            let up: Competitor | null = null;
            for (let k = 0; k < ARROWS; k++) {
                for (const me of humans) {
                    // the archer's own stripe: their tens win it, their SHOWTIME burns it
                    g.hype.use(me);
                    if (g.party && up !== me) {
                        g.hud.slate(t("Player {n}", { n: me.playerIndex }), t("up next"), 1100);
                        await this.wait(0.8);
                    }
                    up = me;
                    await g.introduceShowtime(me);
                    this.sofa?.ask(me, { title: t("Player {n} · arrow {k}", { n: me.playerIndex, k: k + 1 }), low: t("8 or less"), high: t("9 or 10") }, (v) => v >= 9);
                    const sc = await this._playerArrow(me, k + 1);
                    const list = this._scores.get(me.id) ?? [];
                    list.push(sc);
                    this._scores.set(me.id, list);
                    this._last.set(me.id, sc);
                    this._board();
                }
                // ...and the same arrow from each rival
                for (const c of rivals) {
                    const sc = pending.get(c.id)![k];
                    this._scores.set(c.id, [...(this._scores.get(c.id) ?? []), sc]);
                    this._last.set(c.id, sc);
                }
                this._board();
                if (humans.length) this._callRivalArrows(humans, rivals, k);
                await this.wait(humans.length ? 1.1 : 0.2);
            }
            g.hype.use(null);
        }
        await this.wait(0.5);
        const winner = this._standings()[0];
        const wa = this.ath(winner);
        wa.anim.overlay("bow", null, { fade: 0.2 });
        wa.play(winner.appearance.party ?? "celebrateFlex", { fade: 0.3 });
        wa.setExpression("joy");
        g.cam.shot({ position: wa.position.add(new Vector3(2.5, 1.4, 3)), target: wa.position.add(new Vector3(0, 1, 0)), fov: 0.7 });
        g.audio.cheer(1, 3);
        g.stadium.drawScreensList(t("ARCHERY RESULTS"), this._standings().map((c) => ({ name: this.short(c), value: String(this._total(c)) })));
        await this.wait(2.5);
        this.finish(this.field.map((c) => ({ competitor: c, value: this._total(c), note: (this._scores.get(c.id) ?? []).join(" ") })));
    }

    /** The booth sets your arrow against the best of the rivals' same arrow. */
    private _callRivalArrows(humans: Competitor[], rivals: Competitor[], k: number): void {
        const cm = this.game.commentary;
        const at = (c: Competitor) => (this._scores.get(c.id) ?? [])[(this._end - 1) * ARROWS + k] ?? 0;
        const best = rivals.slice().sort((a, b) => at(b) - at(a))[0];
        if (!best) return;
        const me = humans[0];
        const mine = at(me);
        const theirs = at(best);
        if (humans.length > 1) cm.say(t(["Their first arrows in: {name} best of the rest with {theirs}.", "Their second arrows in: {name} best of the rest with {theirs}.", "Their third arrows in: {name} best of the rest with {theirs}."][k], { name: cm.name(best), theirs }), 1, 2.2);
        else if (mine > theirs) cm.say(t(["Your {mine} beats every rival’s first arrow. {name} had {theirs}.", "Your {mine} beats every rival’s second arrow. {name} had {theirs}.", "Your {mine} beats every rival’s third arrow. {name} had {theirs}."][k], { mine, name: cm.name(best), theirs }), 2, 2.4);
        else if (mine === theirs) cm.say(t("{mine} from you and {theirs} from {name}. Level on that arrow.", { mine, name: cm.name(best), theirs }), 1, 2.4);
        else cm.say(t("{theirs} from {name} with that arrow, against your {mine}.", { name: cm.name(best), theirs, mine }), 1, 2.4);
    }

    private async _playerArrow(c: Competitor, n: number): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        const ctl = (this._ctl = this.take(c));
        this._archer = a;
        a.teleport(new Vector3(AR.x, 0, AR.z), 0);
        a.anim.params.amount = 0;
        a.anim.params.aux = 0;
        a.effort = 0.1;
        this._secondsLeft = 0;
        a.play("bowDraw", { fade: 0.3 });
        a.setExpression("squint");
        a.lookAt(null);
        const bow = this._bow!;
        bow.bow.parent = null;
        bow.bow.rotation.set(0, Math.PI, 0);
        bow.bow.setEnabled(true);
        // the wind wanders between arrows rather than jumping
        const wind = { x: clamp(this._wind.x * 0.45 + (chance() - 0.5) * (this.game.wet ? 7 : 5.5), -3.8, 3.8), y: (chance() - 0.5) * 2.5 };
        this._wind = wind;
        this._setWind(wind);
        // the sight keeps its clicks from the last arrow; the bot dials the crosswind it reads
        const sight = ctl.bot ? clamp(Math.round(wind.x * 2) / 2, -SIGHT_MAX, SIGHT_MAX) : (this._sight.get(c.id) ?? 0);
        const shot: Shot = { phase: "ready", t: 0, hold: 0, draw: 0, aim: { x: 0, y: 0 }, wind, impact: { x: 0, y: 0 }, score: 0, arrow: null, from: new Vector3(), to: new Vector3(), p1: this.isP1(c), c, beat: 0.2, lull: false, calm: 0, windage: sight, sightRaw: sight, showtime: false, n: ++this._shots, clock: 0, oops: null, drop: 0 };
        this._shot = shot;
        this._windHud(wind);
        this._sightHud(shot.windage);
        // while the archer shoots, the board is them and the archer to beat
        this._board();
        g.hud.standingsCompact(true);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, t("Arrow {n} of {of}", { n: (this._end - 1) * ARROWS + n, of: ENDS * ARROWS }));
        this.promptFor(c, ["left", "right", tr("hold draw")], tr("Click the sight into the wind, then hold {draw} to draw"));
        g.hud.touch(["l", "r"]);
        ctl.loosen();
        this._portrait(a, 0);
        await this.until(() => shot.phase === "done");
        this._sight.set(c.id, shot.windage);
        await this._mishapReplay(c, a);
        g.hud.standingsCompact(false);
        g.hud.hideLowerThird();
        g.hud.custom("aim", null);
        g.hud.custom("shotclock", null);
        this._ctl = null;
        return shot.score;
    }

    /** An arrow only gets a replay if something went wrong with it (and with a sofa waiting, once each). */
    private readonly _seen = new Set<string>();
    private async _mishapReplay(c: Competitor, a: Athlete): Promise<void> {
        const g = this.game;
        const id = this.blooped.get(c);
        this.blooped.delete(c);
        if (!id || (g.players > 2 && this._seen.has(c.id)) || !g.replay.hasTake) return g.replay.cancel();
        this._seen.add(c.id);
        g.hud.custom("wind", null);
        g.hud.custom("sight", null);
        await g.replay.play({
            focus: a,
            reel: { event: this.info.id, score: 2.6 },
            title: `${t(this.info.name)} · ${this.captionName(c)}`,
            sub: BLOOPERS[id].what,
            from: this._oopsAt - 1.2,
            to: this._oopsAt + 2.2,
            dist: 6.5,
            only: loud(BLOOPERS[id].name),
        });
    }

    /** Replay time of the last thing that went wrong. */
    private _oopsAt = 0;
    private _blooper(s: Shot, id: BlooperId, shot: Parameters<typeof this.mishap>[2] = {}): void {
        s.oops = id;
        this._oopsAt = this.game.replay.time;
        this.mishap(id, s.c, shot);
    }

    /** The last ten seconds of the shot clock, by the scorebug. */
    private _clockHud(s: Shot): void {
        const left = Math.ceil(SHOT_CLOCK - s.clock);
        if (left > 10 || left === this._secondsLeft) return;
        this._secondsLeft = left;
        this.game.hud.custom("shotclock", h("div", { class: `shot-clock${left <= 4 ? " late" : ""}` }, h("span", { class: "lbl" }, t("Shot clock")), h("b", {}, lampDigits(String(left)))));
    }

    /** The clock ran out before the arrow left the bow: it scores a miss. */
    private _timeOut(s: Shot): void {
        const g = this.game;
        s.phase = "hit";
        s.t = 0;
        s.score = 0;
        this.sofa?.settle(0);
        g.audio.lull(0);
        g.hud.hidePrompt();
        g.hud.custom("aim", null);
        g.hud.custom("shotclock", null);
        g.hud.stamp(t("Time’s up"), { sub: t("The clock ran out: that arrow scores a miss"), tone: TONE.bad, ms: 1800 });
        g.audio.aww();
        if (this._archer) this._archer.anim.params.amount = 0;
        s.drop = s.arrow ? s.arrow.position.y : 0;
    }

    /** Start taping the archer. */
    private _roll(s: Shot, a: Athlete): void {
        const bow = this._bow!;
        if (s.arrow) this.game.replay.begin([a], [bow.bow, bow.stringTop, bow.stringBottom, s.arrow]);
    }

    /** Out of time, and out of grip: the arrow comes off the string and lands, point first, on a foot. */
    private _dropArrow(s: Shot, dt: number): void {
        const a = this._archer;
        const arrow = s.arrow;
        if (!a || !arrow) return;
        const T = 0.34;
        const u = Math.min(1, s.t / T);
        const toe = a.footBounds("L").max;
        if (s.t < T) arrow.position.set(arrow.position.x + (toe.x - arrow.position.x) * Math.min(1, dt * 9), s.drop + (0.62 - s.drop) * u * u, arrow.position.z + (AR.z + 0.1 - arrow.position.z) * Math.min(1, dt * 9));
        Quaternion.RotationYawPitchRollToRef(0, 0, -1.42 * u, arrow.rotationQuaternion!);
        if (s.t >= T && s.t - dt < T) {
            this.game.cam.shot({ position: new Vector3(AR.x + 0.7, 1.35, AR.z + 5), target: new Vector3(AR.x - 0.75, 1.35, AR.z), fov: 0.62 });
            a.play("hopFoot", { fade: 0.08 });
            a.setExpression("wince");
            this._blooper(s, "toes", { cam: "close" });
        }
    }

    private _windHud(w: { x: number; y: number }): void {
        const speed = Math.hypot(w.x, w.y);
        // +x drift is screen-left, +y drift is up
        const ang = Math.atan2(-w.y, -w.x);
        const arrow = h("span", { class: "wind-arrow", style: { transform: `rotate(${ang}rad)` } });
        arrow.innerHTML = `<svg viewBox="0 0 40 40" width="30" height="30"><path d="M 6 20 L 30 20 M 22 11 L 32 20 L 22 29" fill="none" stroke="${TONE.lamp}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
        const el = h("div", { class: "wind-chip" }, h("span", { class: "lbl" }, t("Wind")), arrow, h("span", { class: "v" }, lampDigits(t("{n} m/s", { n: speed.toFixed(1) }))));
        this.game.hud.custom("wind", el);
    }

    /** The sight's windage scale under the wind chip: ticks per m/s, the marker where it is dialled. */
    private _sightHud(v: number): void {
        let ticks = "";
        for (let i = -SIGHT_MAX; i <= SIGHT_MAX; i++) ticks += `<line x1="${60 + i * 13}" y1="${i ? 6 : 2}" x2="${60 + i * 13}" y2="14" stroke="${TONE.paper}" stroke-width="${i ? 1.5 : 2.5}"/>`;
        const x = 60 + v * 13;
        const bar = h("span", { class: "sight-bar" });
        bar.innerHTML = `<svg viewBox="0 0 120 22" width="120" height="22">${ticks}<path d="M ${x - 6} 22 L ${x} 13 L ${x + 6} 22 Z" fill="${TONE.lamp}"/></svg>`;
        // (which way it is set: "R" is right, "L" is left)
        const label = v === 0 ? "0.0" : v > 0 ? t("R {n}", { n: v.toFixed(1) }) : t("L {n}", { n: (-v).toFixed(1) });
        this.game.hud.custom("sight", h("div", { class: "wind-sight" }, h("span", { class: "lbl" }, t("Sight")), bar, h("span", { class: "v" }, lampDigits(label))));
    }

    /** A portrait on the athlete's open side, then a broadcast cut into the
     * beat. The zoom finishes continuously without sweeping through the crowd. */
    private _portrait(a: Athlete, progress: number): void {
        if (progress < 0.69) {
            const u = progress / 0.69;
            this.game.cam.shot({
                position: new Vector3(AR.x + 1.87 - u * 0.81, 1.21 + 0.16 * u, AR.z + 3.57 - 0.82 * u),
                target: new Vector3(AR.x + 0.08, 0.94 + 0.22 * u, AR.z),
                fov: 0.65 - 0.032 * u,
            }, true);
            return;
        }
        const t = (progress - 0.69) / 0.31;
        const zoom = t * t * (3 - 2 * t);
        this.game.cam.shot({
            position: a.position.add(new Vector3(0.05, 1.5, 0.38)),
            target: this._targetPos,
            fov: 0.22 * Math.pow(0.065 / 0.22, zoom),
        }, true);
    }

    /** Seconds per heartbeat: it quickens as the hold drags on; SHOWTIME slows it. */
    private _heart(s: Shot): number {
        return BEAT * (1 - 0.28 * clamp((s.hold - 2.5) / 5, 0, 1)) * (this.game.hype.active ? 1.12 : 1);
    }

    private _sway(s: Shot): { x: number; y: number } {
        const t = this.time;
        // SHOWTIME steadies the bow arm
        const tired = (1 + Math.max(0, s.hold - 3.5) * 0.7) * (this.game.hype.active ? 0.55 : 1);
        // the lub knocks the sight up and away, the dub a smaller knock; in diastole the arm settles
        const p = s.beat % 1;
        const kick = (Math.exp(-p * 7) * 0.055 + (p > DUB ? Math.exp(-(p - DUB) * 14) * 0.02 : 0)) * tired;
        const drift = tired * (1 - 0.45 * s.calm);
        return { x: (Math.sin(t * 1.3) * 0.05 + Math.sin(t * 3.1 + 1) * 0.025) * drift + kick * 0.5, y: (Math.sin(t * 1.05 + 2) * 0.045 + Math.sin(t * 3.7) * 0.02) * drift + kick };
    }

    protected tick(dt: number): void {
        const s = this._shot;
        const a = this._archer;
        if (!s || !a) return;
        const g = this.game;
        const ctl = this._ctl;
        if (!ctl) return;
        s.t += dt;
        if (s.phase === "ready" || s.phase === "draw" || s.phase === "aim") {
            s.clock += dt;
            this._clockHud(s);
            // whatever happens next, the cameras have it
            if (s.phase === "ready" && s.clock > SHOT_CLOCK - 1.5 && s.clock - dt <= SHOT_CLOCK - 1.5) this._roll(s, a);
            if (s.clock >= SHOT_CLOCK && s.phase !== "aim") return this._timeOut(s);
        }
        // bow string follows the drawing hand
        if (this._bow && s.phase !== "flight" && s.phase !== "hit" && s.phase !== "done") this._updateString(a);
        switch (s.phase) {
            case "ready":
            case "draw": {
                // windage: hold left / right to click the sight into the wind (0.5 m/s a click)
                const dir = (ctl.down("right") ? 1 : 0) - (ctl.down("left") ? 1 : 0) + ctl.stick.x;
                if (!ctl.bot && Math.abs(dir) > 0.25) {
                    s.sightRaw = clamp(s.sightRaw + clamp(dir, -1, 1) * 2.5 * dt, -SIGHT_MAX, SIGHT_MAX);
                    const click = Math.round(s.sightRaw * 2) / 2;
                    if (click !== s.windage) {
                        s.windage = click;
                        g.audio.tock(1.5, 0.05);
                        this._sightHud(click);
                    }
                } else s.sightRaw = s.windage;
                const holding = ctl.held || ctl.bot;
                if (holding) {
                    if (s.phase === "ready") this._roll(s, a);
                    s.phase = "draw";
                    s.draw = Math.min(1, s.draw + dt / 0.9);
                } else s.draw = Math.max(0, s.draw - dt * 2);
                a.anim.params.amount = s.draw;
                a.effort = 0.15 + 0.47 * s.draw;
                if (s.draw >= 1) {
                    s.phase = "aim";
                    s.t = 0;
                    s.hold = 0;
                    this.promptFor(s.c, ["aim"], tr("Aim, then let go in the lull between heartbeats"));
                    g.hud.touch(null);
                    g.hud.hideLowerThird();
                    g.hud.custom("aim", this._pulse.el);
                    this._pulse.update(s.beat, 0.35, 0, false, this._heart(s));
                    g.audio.blip(0.7);
                }
                this._portrait(a, s.draw);
                break;
            }
            case "aim": {
                s.hold += dt;
                // the band holds its breath while the archer is at full draw
                g.audio.bandHush(0.35);
                // the heart: lub-dub on the audio clock, then diastole, when the crowd falls quiet too
                const iv = this._heart(s);
                s.beat += dt / iv;
                const beatN = Math.floor(s.beat);
                const p = s.beat - beatN;
                // the pad beats with it, and the lull between is what the hand waits for
                if (Math.floor(s.beat - dt / iv) !== beatN) g.buzz("lub", s.c);
                else if (p >= DUB && p - dt / iv < DUB) g.buzz("dub", s.c);
                g.beat(`lub:${s.n}:${beatN + 1}`, (1 - p) * iv, (at) => g.audio.thud(0.24, at));
                const dubN = p < DUB ? beatN : beatN + 1;
                g.beat(`dub:${s.n}:${dubN}`, (dubN + DUB - s.beat) * iv, (at) => g.audio.thud(0.12, at));
                const lull = p >= LULL_FROM && p < LULL_TO;
                if (lull !== s.lull) {
                    s.lull = lull;
                    g.audio.lull(lull ? 0.85 : 0);
                }
                s.calm = clamp(s.calm + (lull ? 4 : -8) * dt, 0, 1);
                const speed = 0.35;
                if (ctl.down("left")) s.aim.x += speed * dt;
                if (ctl.down("right")) s.aim.x -= speed * dt;
                if (ctl.aimDown("up")) s.aim.y += speed * dt;
                if (ctl.aimDown("down")) s.aim.y -= speed * dt;
                if (!g.input.pointerAim) {
                    s.aim.x -= ctl.stick.x * speed * dt;
                    s.aim.y -= ctl.stick.y * speed * dt;
                }
                s.aim.x = clamp(s.aim.x, -1.5, 1.5);
                s.aim.y = clamp(s.aim.y, -1.5, 1.5);
                if (ctl.bot) {
                    // aim off for what the sight does not cancel
                    s.aim.x += (-(s.wind.x - s.windage) * DRIFT + slipAt(`x${s.n}`) - s.aim.x) * dt * 3;
                    s.aim.y += (-s.wind.y * DRIFT + slipAt(`y${s.n}`) - s.aim.y) * dt * 3;
                }
                const sw = this._sway(s);
                const look = this._targetPos.add(new Vector3(0, s.aim.y + sw.y, -(s.aim.x + sw.x)));
                const eye = a.position.add(new Vector3(0.05, 1.5, 0.38));
                g.cam.shot({ position: eye, target: look, fov: 0.065 }, true);
                // from the fifth second the arms have opinions
                const tired = clamp((s.hold - 5) / 4, 0, 1);
                a.anim.params.aux = 0.003 * Math.sin(this.time * 2) + 0.045 * tired * Math.sin(this.time * 41);
                if (tired > 0.3 && a.expression !== "grit") a.setExpression("grit");
                const beat = Math.exp(-p * 7) + (p > DUB ? Math.exp(-(p - DUB) * 14) * 0.57 : 0);
                this._pulse.update(p, beat, s.calm, s.lull, iv);
                a.effort = 0.61 + 0.2 * beat + 0.19 * clamp(s.hold / 7, 0, 1);
                const release = ctl.bot ? s.hold > 1.6 && s.lull && Math.hypot(sw.x, sw.y) < 0.03 + hands.slop : !ctl.held;
                if (release) this._loose(s, a, sw);
                else if (s.hold > 9 || s.clock >= SHOT_CLOCK) this._loose(s, a, sw, true);
                break;
            }
            case "flight": {
                const u = clamp(s.t / 0.9, 0, 1);
                const p = Vector3.Lerp(s.from, s.to, u);
                p.y += Math.sin(u * Math.PI) * 0.6;
                const arrow = s.arrow!;
                arrow.position.copyFrom(p);
                const ahead = Vector3.Lerp(s.from, s.to, Math.min(1, u + 0.02));
                ahead.y += Math.sin(Math.min(1, u + 0.02) * Math.PI) * 0.6;
                const d = ahead.subtract(p);
                const yaw = Math.atan2(-d.z, d.x);
                const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
                Quaternion.RotationYawPitchRollToRef(yaw, 0, pitch, arrow.rotationQuaternion!);
                // The broadcast swings out from the shoulder and tightens on the
                // score. Trigger the slow-motion shot only once, even at 30 fps.
                const sweep = Math.sin(Math.PI * u);
                if (s.oops === "overWall") g.cam.shot({ position: new Vector3(AR.targetX - 17, 2.1, AR.z + 5.5), target: new Vector3(AR.targetX + 1.5, 3.1 + 1.4 * u, AR.z), fov: 0.62 }, true);
                else g.cam.shot({
                    position: p.add(new Vector3(-2.36 - 0.65 * u, 0.29 + 0.42 * sweep, 0.56 + 0.36 * u)),
                    target: p.add(new Vector3(2.6 * (1 - u), -0.07, 0)),
                    fov: 0.48 + 0.135 * sweep,
                }, true);
                if (u >= 0.78 && s.t - dt < 0.9 * 0.78) g.slowMo(0.3, 0.4);
                if (u >= 1) this._hit(s);
                break;
            }
            case "hit": {
                if (s.drop > 0) this._dropArrow(s, dt);
                if (s.oops === "scenery" && s.arrow) {
                    // hums in the paintwork
                    Quaternion.RotationYawPitchRollToRef(0, 0, 0.16 * Math.sin(s.t * 46) * Math.exp(-s.t * 2.6), s.arrow.rotationQuaternion!);
                }
                if (s.t > (s.oops ? 2.8 : 2.4)) s.phase = "done";
                break;
            }
        }
    }

    private _updateString(a: Athlete): void {
        const bow = this._bow!;
        // the bow is a world-oriented prop held by the left hand (grip is 0.18 m from its origin)
        bow.bow.position.copyFrom(a.worldPos("gripL").subtract(new Vector3(0.18, 0, 0)));
        const top = bow.bow.position.add(new Vector3(-0.05, 0.675, 0));
        const bot = bow.bow.position.add(new Vector3(-0.05, -0.675, 0));
        // the tell-tale ribbon is tied just under the upper limb's tip
        const ribbon = this._flags?.ribbonRoot;
        if (ribbon) {
            ribbon.position.copyFrom(top.add(new Vector3(0, -0.07, 0)));
            ribbon.setEnabled(true);
        }
        const hand = a.worldPos("gripR");
        const place = (m: Mesh, from: Vector3, to: Vector3) => {
            const d = to.subtract(from);
            const len = d.length();
            m.position.copyFrom(from.add(to).scale(0.5));
            m.scaling.set(1, len, 1);
            const up = new Vector3(0, 1, 0);
            const axis = Vector3.Cross(up, d.normalize());
            const ang = Math.acos(clamp(Vector3.Dot(up, d.normalize()), -1, 1));
            m.rotationQuaternion = axis.lengthSquared() < 1e-6 ? Quaternion.Identity() : Quaternion.RotationAxis(axis.normalize(), ang);
        };
        const nock = this._shot && (this._shot.phase === "draw" || this._shot.phase === "aim") ? hand : top.add(bot).scale(0.5).add(new Vector3(-0.05, 0, 0));
        place(bow.stringTop, top, nock);
        place(bow.stringBottom, bot, nock);
        // an arrow sits on the string from the set-up through the whole draw, its shaft through the
        // bow's window towards the target; the same shaft is the one that flies
        const s = this._shot;
        if (s && (s.phase === "ready" || s.phase === "draw" || s.phase === "aim")) {
            if (!s.arrow) {
                s.arrow = buildArrow(this.game.scene);
                s.arrow.rotationQuaternion = Quaternion.Identity();
                this._arrows.push(s.arrow);
            }
            s.arrow.position.copyFrom(nock);
            const d = a.worldPos("gripL").add(new Vector3(0, 0.03, 0)).subtract(nock);
            if (d.x < 0.1) d.set(1, 0, 0);
            Quaternion.RotationYawPitchRollToRef(Math.atan2(-d.z, d.x), 0, Math.atan2(d.y, Math.hypot(d.x, d.z)), s.arrow.rotationQuaternion!);
        }
    }

    private _loose(s: Shot, a: Athlete, sw: { x: number; y: number }, spent = false): void {
        const g = this.game;
        // the nocked shaft, on the string at full draw: it leaves from there
        this._updateString(a);
        s.phase = "flight";
        this.sofa?.lock();
        s.t = 0;
        s.showtime = g.hype.active;
        g.audio.lull(0);
        // loosed in the lull the release is clean; on the beat the bow arm flinches with it
        const p = s.beat % 1;
        const jitter = s.lull ? 0.004 : p < DUB ? 0.018 : 0.008;
        // a human's feedback (the bot only ever plays player 1)
        if (!this._ctl?.bot) {
            if (s.lull && Math.hypot(sw.x, sw.y) < 0.025) {
                g.hud.popup(t("IN THE LULL"), 50, 62, TONE.great);
                g.hype.add(0.25);
            } else if (p < DUB) g.hud.popup(t("FLINCH"), 50, 62, TONE.bad);
        }
        s.impact.x = s.aim.x + sw.x + (s.wind.x - s.windage) * DRIFT + noise() * jitter;
        s.impact.y = s.aim.y + sw.y + s.wind.y * DRIFT + noise() * jitter;
        const human = s.c.isPlayer && !this._ctl?.bot;
        // let go the moment it was drawn, on the thump: the string finds the nose, and the arrow finds its own way
        const snatched = human && !spent && s.hold < 0.34 && !s.lull;
        if (snatched) {
            s.impact.x += (chance() < 0.5 ? -1 : 1) * (0.14 + 0.1 * chance());
            s.impact.y -= 0.12 + 0.1 * chance();
        }
        s.from = s.arrow ? s.arrow.position.clone() : a.worldPos("gripL");
        if (s.arrow) this._loosed.push(s.arrow);
        s.to = this._targetPos.add(new Vector3(-0.12, s.impact.y, -s.impact.x));
        if (spent && human) {
            // the arms go, the bow goes up, and so does everything else
            s.impact.y = 9;
            s.to = this._targetPos.add(new Vector3(9, 7.2, -s.impact.x));
        } else if (Math.max(Math.abs(s.impact.x), Math.abs(s.impact.y)) > BUTT) {
            // past the straw: on to the wall behind it
            const on = (s.to.x + WALL - s.from.x) / (s.to.x - s.from.x);
            s.to = s.from.add(s.to.subtract(s.from).scale(on));
        }
        a.anim.params.amount = 0.2;
        a.squash(0.06);
        a.effort = 0.15;
        a.setExpression("determined");
        g.hud.custom("shotclock", null);
        g.audio.twang();
        g.hud.hidePrompt();
        g.hud.custom("aim", null);
        this._updateString(a);
        if (spent && human) {
            a.setExpression("shock");
            this._blooper(s, "overWall", { cam: "lead", slow: 0.45 });
        } else if (snatched) {
            a.play("noseHold", { fade: 0.08 });
            a.setExpression("wince", 2.6);
            this._blooper(s, "twanged", { cam: "close", slow: 0.36 });
        }
    }

    /** Where it went, by how much, and what sent it there: "12 cm left · the sight was 3.5 m/s out". */
    private _why(s: Shot): string {
        const { x, y } = s.impact;
        const across = Math.abs(x) >= Math.abs(y);
        const n = Math.round(Math.max(Math.abs(x), Math.abs(y)) * 100);
        // (+x is to the left on the screen)
        const where = across ? (x > 0 ? t("{n} cm left", { n }) : t("{n} cm right", { n })) : y > 0 ? t("{n} cm high", { n }) : t("{n} cm low", { n });
        if (!s.c.isPlayer) return where;
        const sight = s.wind.x - s.windage;
        if (across && Math.abs(sight) >= 0.5 && (sight * DRIFT) / x > 0.5) return `${where} · ${t("the sight was {n} m/s out", { n: Math.abs(sight).toFixed(1) })}`;
        return s.beat % 1 < DUB ? `${where} · ${t("you let go on the beat")}` : where;
    }

    private _hit(s: Shot): void {
        const g = this.game;
        s.phase = "hit";
        s.t = 0;
        const r = Math.hypot(s.impact.x, s.impact.y);
        s.score = ringScore(r);
        this.sofa?.settle(s.score);
        const arrow = s.arrow!;
        this._loosed.length = 0;
        arrow.position.copyFrom(s.to.add(new Vector3(-0.65, 0, 0)));
        const tp = this._targetPos;
        const wide = s.score === 0 && !s.oops && s.to.x > tp.x + 1;
        if (s.oops !== "overWall") g.audio.thunk();
        else {
            arrow.setEnabled(false);
            g.audio.comic("bonk");
        }
        if (wide && s.c.isPlayer) this._blooper(s, "scenery", { cam: "lead" });
        if (s.oops === "overWall") {
            // nothing to see at the target: hold on the top of the wall
        } else if (wide) g.cam.shot({ position: s.to.add(new Vector3(-4.4, 0.35, 1.9)), target: s.to.add(new Vector3(-0.3, -0.05, 0)), fov: 0.5 }, true);
        else g.cam.shot({ position: tp.add(new Vector3(-3.2, 0.25, 1.1)), target: tp.add(new Vector3(0, s.impact.y * 0.5, -s.impact.x * 0.5)), fov: 0.42 }, true);
        // SHOWTIME widens the inner-ten ring
        const x = s.score > 0 && r < (FACE_R / 20) * (s.showtime ? Hype.INNER_TEN : 1);
        if (x) g.audio.bandHit();
        if (s.score >= 9) g.impact(x ? "heavy" : s.score >= 10 ? "medium" : "light", { flash: x });
        if (s.p1) {
            if (x) this.bump("innerTens");
            if (s.score >= 10) this.bump("tens");
        }
        if (s.c.isPlayer) this.logDecision(s.c, `Arrow ${s.n} · ${x ? "X" : s.score}`, `${Math.round(r * 100)} cm from centre · ${s.lull ? "in the lull" : "on the beat"} · ${Math.round(60 / this._heart(s))} bpm`);
        // the archer who is up: their own stripe (hype.use)
        g.hype.add(x ? 1.5 : s.score >= 10 ? 1 : s.score >= 9 ? 0.5 : s.score === 0 ? -0.6 : 0);
        const cm = g.commentary;
        if (!s.oops) cm.say(x ? cm.pick([t("Dead centre!"), t("Right through the middle. An inner ten!")]) : s.score >= 10 ? cm.pick([t("A ten!"), t("Perfect. Ten.")]) : s.score >= 9 ? t("A nine, nicely done.") : s.score >= 7 ? t("{n}. The wind had a say in that.", { n: s.score }) : s.score > 0 ? t("Only {n} for that one.", { n: s.score }) : t("Oh, it's missed the face altogether!"), 2);
        if (s.score === 0) {
            g.hud.stamp(t("Miss"), { sub: s.oops === "overWall" ? undefined : this._why(s), tone: TONE.bad, ms: 1700 });
            g.audio.aww();
        } else {
            g.hud.stamp(String(s.score), { sub: x ? t("Inner ten") : this._why(s), size: "xl", ms: 1900, tone: s.score >= 9 ? TONE.great : s.score >= 7 ? TONE.bad : TONE.info });
            if (s.score >= 9) {
                g.audio.cheer(0.9, 2.2);
                g.stadium.crowd.cheer(0.8, 0.15);
                g.fx.burst("sparkle", s.to, 16, 0.2);
            } else g.audio.applause(1.2, 0.5);
            this._archer?.setExpression(s.score >= 9 ? "joy" : s.score >= 7 ? "happy" : "sad", 2.2);
        }
    }
}
