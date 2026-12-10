import { CreatePlane, Mesh, Quaternion, TransformNode, Vector3 } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import { hex } from "../world/geo";
import type { Athlete } from "../characters/athlete";
import type { Game } from "../game/game";
import { flagDataUrl } from "../game/nations";
import type { Competitor, EventInfo } from "../game/types";
import { h, lampDigits } from "../ui/ui";
import { EVENTS_LAYOUT } from "../world/layout";
import { WindFlags, buildArrow, buildBow, buildTarget } from "../world/props";
import { SportEvent, clamp, difficultyFactor, noise } from "./base";
import { TONE } from "../ui/tone";
import { trait } from "../game/rivals";
import { Hype } from "../game/hype";
import type { Controls } from "../core/input";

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
}

export class Archery extends SportEvent {
    private readonly _scores = new Map<string, number[]>();
    private readonly _targets: TransformNode[] = [];
    private readonly _arrows: Mesh[] = [];
    /** each archer's latest arrow this end (the board shows it beside the total) */
    private readonly _last = new Map<string, number>();
    private _bow: { bow: Mesh; stringTop: Mesh; stringBottom: Mesh } | null = null;
    private _shot: Shot | null = null;
    private _archer: Athlete | null = null;
    private _end = 0;
    private _flags: WindFlags | null = null;
    private _wind = { x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 2.5 };
    private readonly _sight = new Map<string, number>();
    private _shots = 0;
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
        // a plain backstop behind the boards: in the scope the face reads against one calm tone,
        // not the crowd (the pennants stay in front of it)
        const back = CreatePlane("archeryBackstop", { width: 16, height: 5.4 }, g.scene);
        back.position.set(AR.targetX + 2.6, 2.7, AR.z);
        back.rotation.y = Math.PI / 2;
        back.material = toonMaterial(g.scene, "backstop", { color: hex("#5c7d77"), rim: 0, backFaceCulling: false });
        back.isPickable = false;
        this._targets.push(back);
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
            a.play(i % 2 ? "idle" : "clap", { fade: 0, time: Math.random() * 2 });
        });
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, "ARCHERY", "FINAL", this.info.color);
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
            `END ${this._end} / ${ENDS}`,
            this._standings().map((c) => {
                const last = this._last.get(c.id);
                return { flag: this.flag(c), name: this.short(c), value: String(this._total(c)), last: last === undefined ? undefined : last === 0 ? "M" : `+${last}`, me: c.isPlayer, active: c === this._shot?.c && this._shot.phase !== "done" };
            })
        );
    }

    private _aiArrow(c: Competitor): number {
        // Rayleigh-distributed miss distance around the centre
        const sigma = (0.04 + (1 - c.skill) * 0.07 - difficultyFactor(this.game) * 0.012) * (1 - 0.2 * trait(c, "nerve"));
        const r = sigma * Math.sqrt(-2 * Math.log(Math.max(1e-6, Math.random())));
        const ang = Math.random() * Math.PI * 2;
        // the crosswind they read wrong: a gust after they dialled (the better the archer, the closer)
        const misread = (Math.random() - 0.5) * 7 * DRIFT * (0.3 - 0.22 * c.skill);
        return ringScore(Math.hypot(r * Math.cos(ang) + misread, r * Math.sin(ang)));
    }

    /** Wind in the range's frame: +x drifts the arrow screen-left (toward -z), +y lifts it. */
    private _setWind(w: { x: number; y: number }): void {
        // a steady breeze down the range plus the crosswind: the pennants swing round with it
        this._flags?.set(1, -w.x);
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(AR.x - 6, 2.5, AR.z + 6), target: new Vector3(AR.targetX, 1.2, AR.z), fov: 0.6 }, true);
        g.hud.badge(this.info, "Final, two ends of three arrows");
        await this.showIntro();
        const humans = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        const rivals = this.field.filter((c) => !c.isPlayer);
        for (this._end = 1; this._end <= ENDS; this._end++) {
            // the rivals shoot on the next butts: their arrows come up one at a time, each beside
            // yours, so every arrow you shoot is set against one from each of them
            const pending = new Map(rivals.map((c) => [c.id, Array.from({ length: ARROWS }, () => this._aiArrow(c))]));
            this._last.clear();
            this._board();
            g.hud.slate(this._end === 2 ? "Final end" : `End ${this._end}`, this._end === 2 ? "three arrows" : "of 2", 1300);
            await this.wait(1.2);
            let up: Competitor | null = null;
            for (let k = 0; k < ARROWS; k++) {
                for (const me of humans) {
                    // the archer's own stripe: their tens win it, their SHOWTIME burns it
                    g.hype.use(me);
                    if (g.party && up !== me) {
                        g.hud.slate(`Player ${me.playerIndex}`, "up next", 1100);
                        await this.wait(0.8);
                    }
                    up = me;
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
        wa.play("celebrateFlex", { fade: 0.3 });
        wa.setExpression("joy");
        g.cam.shot({ position: wa.position.add(new Vector3(2.5, 1.4, 3)), target: wa.position.add(new Vector3(0, 1, 0)), fov: 0.7 });
        g.audio.cheer(1, 3);
        g.stadium.drawScreensList("ARCHERY RESULTS", this._standings().map((c) => ({ name: this.short(c), value: String(this._total(c)) })));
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
        const n = ["first", "second", "third"][k] ?? "next";
        if (humans.length > 1) cm.say(`Their ${n} arrows in: ${cm.name(best)} best of the rest with ${theirs}.`, 1, 2.2);
        else if (mine > theirs) cm.say(`Your ${mine} beats every rival's ${n} arrow. ${cm.name(best)} had ${theirs}.`, 2, 2.4);
        else if (mine === theirs) cm.say(`${mine} against ${cm.name(best)}'s ${theirs}. Level on that ${n} arrow.`, 1, 2.4);
        else cm.say(`${cm.name(best)}'s ${n} arrow: ${theirs}, against your ${mine}.`, 1, 2.4);
    }

    private async _playerArrow(c: Competitor, n: number): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        const ctl = (this._ctl = this.take(c));
        this._archer = a;
        a.teleport(new Vector3(AR.x, 0, AR.z), 0);
        a.anim.params.amount = 0;
        a.anim.params.aux = 0;
        a.play("bowDraw", { fade: 0.3 });
        a.setExpression("squint");
        a.lookAt(null);
        const bow = this._bow!;
        bow.bow.parent = null;
        bow.bow.rotation.set(0, Math.PI, 0);
        bow.bow.setEnabled(true);
        // the wind wanders between arrows rather than jumping
        const wind = { x: clamp(this._wind.x * 0.45 + (Math.random() - 0.5) * 5.5, -3.8, 3.8), y: (Math.random() - 0.5) * 2.5 };
        this._wind = wind;
        this._setWind(wind);
        // the sight keeps its clicks from the last arrow; the bot dials the crosswind it reads
        const sight = ctl.bot ? clamp(Math.round(wind.x * 2) / 2, -SIGHT_MAX, SIGHT_MAX) : (this._sight.get(c.id) ?? 0);
        const shot: Shot = { phase: "ready", t: 0, hold: 0, draw: 0, aim: { x: 0, y: 0 }, wind, impact: { x: 0, y: 0 }, score: 0, arrow: null, from: new Vector3(), to: new Vector3(), p1: this.isP1(c), c, beat: 0.2, lull: false, calm: 0, windage: sight, sightRaw: sight, showtime: false, n: ++this._shots, clock: 0 };
        this._shot = shot;
        this._windHud(wind);
        this._sightHud(shot.windage);
        // while the archer shoots, the board is them and the archer to beat
        this._board();
        g.hud.standingsCompact(true);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, `Arrow ${(this._end - 1) * ARROWS + n} of ${ENDS * ARROWS}`);
        // a party archer is shown the draw key that leaves their up key free to aim (Space / Enter)
        this.promptFor(c, [ctl.keys.left, ctl.keys.right, `HOLD ${this._drawKey(ctl)}`], `Click the sight into the wind, then hold ${this._drawKey(ctl)} to draw`, true);
        g.hud.touch(["l", "r"]);
        g.cam.shot({ position: new Vector3(AR.x - 2.6, 1.8, AR.z + 2.4), target: new Vector3(AR.x + 4, 1.4, AR.z), fov: 0.7 });
        await this.until(() => shot.phase === "done");
        this._sight.set(c.id, shot.windage);
        g.hud.standingsCompact(false);
        g.hud.hideLowerThird();
        g.hud.custom("aim", null);
        g.hud.custom("shotclock", null);
        this._ctl = null;
        return shot.score;
    }

    /** The key to draw on: W and ↑ draw too, but Space and Enter leave them free to aim up. */
    private _drawKey(ctl: Controls): string {
        return ctl.channel === 2 ? "ENTER" : "SPACE";
    }

    /** The last ten seconds of the shot clock, by the scorebug. */
    private _clockHud(s: Shot): void {
        const left = SHOT_CLOCK - s.clock;
        if (left > 10 || s.phase === "flight" || s.phase === "hit" || s.phase === "done") return this.game.hud.custom("shotclock", null);
        this.game.hud.custom("shotclock", h("div", { class: `shot-clock${left < 4 ? " late" : ""}` }, h("span", { class: "lbl" }, "Shot clock"), h("b", {}, lampDigits(String(Math.ceil(left))))));
    }

    /** The clock ran out before the arrow left the bow: it scores a miss. */
    private _timeOut(s: Shot): void {
        const g = this.game;
        s.phase = "hit";
        s.t = 0;
        s.score = 0;
        g.audio.lull(0);
        g.hud.hidePrompt();
        g.hud.custom("aim", null);
        g.hud.custom("shotclock", null);
        g.hud.stamp("Time", { sub: "The clock ran out: that arrow scores a miss", tone: TONE.bad, ms: 1800 });
        g.audio.aww();
        if (this._archer) this._archer.anim.params.amount = 0;
        // the arrow never left the string: put it back in the quiver
        if (s.arrow) {
            this._arrows.splice(this._arrows.indexOf(s.arrow), 1);
            s.arrow.dispose();
            s.arrow = null;
        }
    }

    private _windHud(w: { x: number; y: number }): void {
        const speed = Math.hypot(w.x, w.y);
        // +x drift is screen-left, +y drift is up
        const ang = Math.atan2(-w.y, -w.x);
        const arrow = h("span", { class: "wind-arrow", style: { transform: `rotate(${ang}rad)` } });
        arrow.innerHTML = `<svg viewBox="0 0 40 40" width="30" height="30"><path d="M 6 20 L 30 20 M 22 11 L 32 20 L 22 29" fill="none" stroke="${TONE.lamp}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
        const el = h("div", { class: "wind-chip" }, h("span", { class: "lbl" }, "Wind"), arrow, h("span", { class: "v" }, lampDigits(`${speed.toFixed(1)} m/s`)));
        this.game.hud.custom("wind", el);
    }

    /** The sight's windage scale under the wind chip: ticks per m/s, the marker where it is dialled. */
    private _sightHud(v: number): void {
        let ticks = "";
        for (let i = -SIGHT_MAX; i <= SIGHT_MAX; i++) ticks += `<line x1="${60 + i * 13}" y1="${i ? 6 : 2}" x2="${60 + i * 13}" y2="14" stroke="${TONE.paper}" stroke-width="${i ? 1.5 : 2.5}"/>`;
        const x = 60 + v * 13;
        const bar = h("span", { class: "sight-bar" });
        bar.innerHTML = `<svg viewBox="0 0 120 22" width="120" height="22">${ticks}<path d="M ${x - 6} 22 L ${x} 13 L ${x + 6} 22 Z" fill="${TONE.lamp}"/></svg>`;
        const label = v === 0 ? "0.0" : `${v > 0 ? "R" : "L"} ${Math.abs(v).toFixed(1)}`;
        this.game.hud.custom("sight", h("div", { class: "wind-sight" }, h("span", { class: "lbl" }, "Sight"), bar, h("span", { class: "v" }, lampDigits(label))));
    }

    /**
     * The scope reticle runs on the heart: through the beat the ring is vermilion and jumps; in
     * diastole it closes to teal and an arc drains away the time left in the lull.
     */
    private _aimHud(s: Shot, pulse: number): void {
        const p = s.beat % 1;
        const left = s.lull ? (LULL_TO - p) / (LULL_TO - LULL_FROM) : 0;
        const C = 2 * Math.PI * 40;
        const ring = s.lull ? TONE.good : TONE.bad;
        const r = s.lull ? 24 - 4 * s.calm : 28 + 9 * pulse;
        const w = 4 + 3 * pulse;
        // paper under-strokes keep the rings readable over the vermilion and gold of the face
        const arc = s.lull ? `<circle r="40" fill="none" stroke="${TONE.paper}" stroke-width="9" stroke-dasharray="${(left * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90)"/><circle r="40" fill="none" stroke="${TONE.good}" stroke-width="5" stroke-dasharray="${(left * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90)"/>` : "";
        // the whole picture beats with it: an ink pulse closes in round the scope on each beat, gone in the lull
        const edge = s.lull ? 0 : 0.28 + 0.45 * pulse;
        const el = h("div", { class: "vignette", style: { position: "absolute", inset: "0", zIndex: "-1", background: `radial-gradient(ellipse at center, transparent 36%, rgba(31, 26, 46, ${edge.toFixed(2)}) 100%)` } });
        const ret = h("div", { style: { position: "absolute", left: "50%", top: "50%", width: "104px", height: "104px", transform: "translate(-50%,-50%)" } });
        el.append(ret);
        const cross = [[-46, 0, -12, 0], [46, 0, 12, 0], [0, -46, 0, -12], [0, 46, 0, 12]].map(([a, b, c, d]) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${TONE.paper}" stroke-width="3.5"/>`).join("");
        ret.innerHTML = `<svg viewBox="-52 -52 104 104" width="104" height="104">${arc}<circle r="${r.toFixed(1)}" fill="none" stroke="${TONE.paper}" stroke-width="${(w + 4).toFixed(1)}"/><circle r="${r.toFixed(1)}" fill="none" stroke="${ring}" stroke-width="${w.toFixed(1)}"/>${cross}<circle r="3" fill="${TONE.paper}"/></svg>`;
        this.game.hud.custom("aim", el);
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
                const holding = ctl.down("action") || ctl.bot;
                if (holding) {
                    s.phase = "draw";
                    s.draw = Math.min(1, s.draw + dt / 0.9);
                } else s.draw = Math.max(0, s.draw - dt * 2);
                a.anim.params.amount = s.draw;
                if (s.draw >= 1) {
                    s.phase = "aim";
                    s.t = 0;
                    s.hold = 0;
                    const k = ctl.keys;
                    this.promptFor(s.c, g.input.lastDevice === "keyboard" ? [k.left, k.right, k.up, k.down] : g.input.lastDevice === "gamepad" ? ["STICK"] : ["DRAG"], "Aim, then let go in the lull between heartbeats", true);
                    g.hud.touch(null);
                    g.audio.blip(0.7);
                }
                // camera creeps toward the scope view
                const k = s.draw;
                const head = a.position.add(new Vector3(0.05, 1.42, 0.1));
                const from = new Vector3(AR.x - 2.6, 1.8, AR.z + 2.4);
                g.cam.shot({ position: Vector3.Lerp(from, head.add(new Vector3(-0.6, 0.1, 0.35)), k), target: Vector3.Lerp(new Vector3(AR.x + 4, 1.4, AR.z), this._targetPos, k), fov: 0.7 - 0.55 * k });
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
                    s.aim.x += (-(s.wind.x - s.windage) * DRIFT - s.aim.x) * dt * 3;
                    s.aim.y += (-s.wind.y * DRIFT - s.aim.y) * dt * 3;
                }
                const sw = this._sway(s);
                const look = this._targetPos.add(new Vector3(0, s.aim.y + sw.y, -(s.aim.x + sw.x)));
                const eye = a.position.add(new Vector3(0.05, 1.5, 0.38));
                g.cam.shot({ position: eye, target: look, fov: 0.065 }, true);
                a.anim.params.aux = 0.003 * Math.sin(this.time * 2);
                this._aimHud(s, Math.exp(-p * 7));
                const release = ctl.bot ? s.hold > 1.6 && s.lull && Math.hypot(sw.x, sw.y) < 0.03 : !ctl.down("action");
                if (release) this._loose(s, a, sw);
                else if (s.hold > 9 || s.clock >= SHOT_CLOCK) this._loose(s, a, sw);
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
                // chase cam
                g.cam.shot({ position: p.add(new Vector3(-2.2, 0.35, 0.5)), target: p.add(new Vector3(3, -0.05, 0)), fov: 0.5 }, true);
                if (u > 0.78 && s.t < 0.9 * 0.8) g.slowMo(0.3, 0.4);
                if (u >= 1) this._hit(s);
                break;
            }
            case "hit": {
                if (s.t > 2.4) s.phase = "done";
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

    private _loose(s: Shot, a: Athlete, sw: { x: number; y: number }): void {
        const g = this.game;
        // the nocked shaft, on the string at full draw: it leaves from there
        this._updateString(a);
        s.phase = "flight";
        s.t = 0;
        s.showtime = g.hype.active;
        g.audio.lull(0);
        // loosed in the lull the release is clean; on the beat the bow arm flinches with it
        const p = s.beat % 1;
        const jitter = s.lull ? 0.004 : p < DUB ? 0.018 : 0.008;
        // a human's feedback (the bot only ever plays player 1)
        if (!this._ctl?.bot) {
            if (s.lull && Math.hypot(sw.x, sw.y) < 0.025) {
                g.hud.popup("IN THE LULL", 50, 62, TONE.great);
                g.hype.add(0.25);
            } else if (p < DUB) g.hud.popup("FLINCH", 50, 62, TONE.bad);
        }
        s.impact.x = s.aim.x + sw.x + (s.wind.x - s.windage) * DRIFT + noise() * jitter;
        s.impact.y = s.aim.y + sw.y + s.wind.y * DRIFT + noise() * jitter;
        s.from = s.arrow ? s.arrow.position.clone() : a.worldPos("gripL");
        s.to = this._targetPos.add(new Vector3(-0.12, s.impact.y, -s.impact.x));
        a.anim.params.amount = 0.2;
        a.squash(0.06);
        g.audio.twang();
        g.hud.hidePrompt();
        g.hud.custom("aim", null);
        this._updateString(a);
    }

    private _hit(s: Shot): void {
        const g = this.game;
        s.phase = "hit";
        s.t = 0;
        const r = Math.hypot(s.impact.x, s.impact.y);
        s.score = ringScore(r);
        const arrow = s.arrow!;
        arrow.position.copyFrom(s.to.add(new Vector3(-0.65, 0, 0)));
        g.audio.thunk();
        const tp = this._targetPos;
        g.cam.shot({ position: tp.add(new Vector3(-3.2, 0.25, 1.1)), target: tp.add(new Vector3(0, s.impact.y * 0.5, -s.impact.x * 0.5)), fov: 0.42 }, true);
        // SHOWTIME widens the inner-ten ring
        const x = s.score > 0 && r < (FACE_R / 20) * (s.showtime ? Hype.INNER_TEN : 1);
        if (x) g.audio.bandHit();
        if (s.score >= 9) g.impact(x ? "heavy" : s.score >= 10 ? "medium" : "light", { flash: x });
        if (s.p1) {
            if (x) this.bump("innerTens");
            if (s.score >= 10) this.bump("tens");
        }
        if (s.c.isPlayer) this.logDecision(s.c, `Arrow ${s.n}: ${x ? "X" : s.score}`, `${Math.round(r * 100)} cm from centre · wind ${s.wind.x.toFixed(1)} m/s · sight ${s.windage.toFixed(1)}`);
        // the archer who is up: their own stripe (hype.use)
        g.hype.add(x ? 1.5 : s.score >= 10 ? 1 : s.score >= 9 ? 0.5 : s.score === 0 ? -0.6 : 0);
        const cm = g.commentary;
        cm.say(x ? cm.pick(["Dead centre!", "Right through the middle. An inner ten!"]) : s.score >= 10 ? cm.pick(["A ten!", "Perfect. Ten."]) : s.score >= 9 ? "A nine, nicely done." : s.score >= 7 ? `${s.score}. The wind had a say in that.` : s.score > 0 ? `Only ${s.score} for that one.` : "Oh, it's missed the face altogether!", 2);
        if (s.score === 0) {
            g.hud.stamp("Miss", { tone: TONE.bad, ms: 1500 });
            g.audio.aww();
        } else {
            g.hud.stamp(String(s.score), { sub: x ? "Inner ten" : undefined, size: "xl", ms: 1700, tone: s.score >= 9 ? TONE.great : s.score >= 7 ? TONE.bad : TONE.info });
            if (s.score >= 9) {
                g.audio.cheer(0.9, 2.2);
                g.stadium.crowd.cheer(0.8, 0.15);
                g.fx.burst("sparkle", s.to, 16, 0.2);
            } else g.audio.applause(1.2, 0.5);
            this._archer?.setExpression(s.score >= 9 ? "joy" : s.score >= 7 ? "happy" : "sad", 2.2);
        }
    }
}
