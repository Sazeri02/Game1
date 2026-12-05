import { Mesh, Quaternion, TransformNode, Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import type { Game } from "../game/game";
import { flagDataUrl } from "../game/nations";
import type { Competitor, EventInfo } from "../game/types";
import { h, lampDigits } from "../ui/ui";
import { EVENTS_LAYOUT } from "../world/layout";
import { buildArrow, buildBow, buildTarget } from "../world/props";
import { SportEvent, clamp, difficultyFactor, noise } from "./base";
import { TONE } from "../ui/tone";
import { trait } from "../game/rivals";

const AR = EVENTS_LAYOUT.archery;
const ENDS = 2;
/** Seconds between heartbeats at full draw: each beat jolts the sight, the gap after it is the quiet. */
const BEAT = 0.85;
const ARROWS = 3;
const FACE_R = 0.61;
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
    /** heartbeats counted at full draw */
    beatN: number;
}

export class Archery extends SportEvent {
    private readonly _scores = new Map<string, number[]>();
    private readonly _targets: TransformNode[] = [];
    private readonly _arrows: Mesh[] = [];
    private _bow: { bow: Mesh; stringTop: Mesh; stringBottom: Mesh } | null = null;
    private _shot: Shot | null = null;
    private _archer: Athlete | null = null;
    private _end = 0;
    private _ptrDown = false;
    private readonly _onDown = (e: PointerEvent) => {
        if ((e.target as HTMLElement).closest?.(".tbtn, button")) return;
        this._ptrDown = true;
        this.game.input.virtual("action", true, "ptr");
        this.game.input.pointerAim = true;
    };
    private readonly _onMove = (e: PointerEvent) => {
        if (!this._ptrDown || !this._shot) return;
        this._shot.aim.x -= e.movementX * 0.0016;
        this._shot.aim.y -= e.movementY * 0.0016;
    };
    private readonly _onUp = () => {
        if (!this._ptrDown) return;
        this._ptrDown = false;
        this.game.input.virtual("action", false, "ptr");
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
        this._bow = buildBow(g.scene);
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
        g.hud.custom("aim", null);
        g.hud.custom("wind", null);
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
            this._standings().map((c) => ({ flag: this.flag(c), name: this.short(c), value: String(this._total(c)), me: c.isPlayer }))
        );
    }

    private _aiArrow(c: Competitor): number {
        // Rayleigh-distributed miss distance around the centre
        const sigma = (0.045 + (1 - c.skill) * 0.07 - difficultyFactor(this.game) * 0.012) * (1 - 0.2 * trait(c, "nerve"));
        const r = sigma * Math.sqrt(-2 * Math.log(Math.max(1e-6, Math.random())));
        return ringScore(r);
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(AR.x - 6, 2.5, AR.z + 6), target: new Vector3(AR.targetX, 1.2, AR.z), fov: 0.6 }, true);
        g.hud.badge(this.info, "Final, two ends of three arrows");
        await this.showIntro();
        const humans = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        for (this._end = 1; this._end <= ENDS; this._end++) {
            for (const c of this.field) {
                if (c.isPlayer) continue;
                const list = this._scores.get(c.id) ?? [];
                for (let k = 0; k < ARROWS; k++) list.push(this._aiArrow(c));
                this._scores.set(c.id, list);
            }
            this._board();
            g.hud.slate(this._end === 2 ? "Final end" : `End ${this._end}`, this._end === 2 ? "three arrows" : "of 2", 1300);
            await this.wait(1.2);
            for (const me of humans) {
                if (g.party) {
                    g.hud.slate(`Player ${me.playerIndex}`, "up next", 1100);
                    await this.wait(0.8);
                }
                for (let k = 0; k < ARROWS; k++) {
                    const sc = await this._playerArrow(me, k + 1);
                    const list = this._scores.get(me.id) ?? [];
                    list.push(sc);
                    this._scores.set(me.id, list);
                    this._board();
                }
            }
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

    private async _playerArrow(c: Competitor, n: number): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        this._archer = a;
        a.teleport(new Vector3(AR.x, 0, AR.z), 0);
        a.anim.params.amount = 0;
        a.anim.params.aux = 0;
        a.play("bowDraw", { fade: 0.3 });
        a.setExpression("determined");
        a.lookAt(null);
        const bow = this._bow!;
        bow.bow.parent = null;
        bow.bow.rotation.set(0, Math.PI, 0);
        bow.bow.setEnabled(true);
        const wind = { x: (Math.random() - 0.5) * 7, y: (Math.random() - 0.5) * 2.5 };
        const shot: Shot = { phase: "ready", t: 0, hold: 0, draw: 0, aim: { x: 0, y: 0 }, wind, impact: { x: 0, y: 0 }, score: 0, arrow: null, from: new Vector3(), to: new Vector3(), p1: this.isP1(c), beatN: 0 };
        this._shot = shot;
        this._windHud(wind);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, `Arrow ${(this._end - 1) * ARROWS + n} of ${ENDS * ARROWS}`);
        g.hud.prompt(["HOLD SPACE"], "Draw the bow (or hold the mouse / touch)");
        g.hud.touch(null);
        g.cam.shot({ position: new Vector3(AR.x - 2.6, 1.8, AR.z + 2.4), target: new Vector3(AR.x + 4, 1.4, AR.z), fov: 0.7 });
        await this.until(() => shot.phase === "done");
        g.hud.hideLowerThird();
        g.hud.custom("aim", null);
        return shot.score;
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

    private _aimHud(steady: number, pulse = 0): void {
        const el = h("div", { style: { position: "absolute", left: "50%", top: "50%", width: "60px", height: "60px", transform: "translate(-50%,-50%)" } });
        el.innerHTML = `<svg viewBox="-30 -30 60 60" width="60" height="60"><circle r="${(20 + 7 * pulse).toFixed(1)}" fill="none" stroke="${steady > 0.5 ? TONE.good : TONE.bad}" stroke-width="${(3 + 2 * pulse).toFixed(1)}"/><line x1="-28" y1="0" x2="-8" y2="0" stroke="${TONE.paper}" stroke-width="3"/><line x1="28" y1="0" x2="8" y2="0" stroke="${TONE.paper}" stroke-width="3"/><line x1="0" y1="-28" x2="0" y2="-8" stroke="${TONE.paper}" stroke-width="3"/><line x1="0" y1="28" x2="0" y2="8" stroke="${TONE.paper}" stroke-width="3"/><circle r="2.5" fill="${TONE.paper}"/></svg>`;
        this.game.hud.custom("aim", el);
    }

    private _sway(s: Shot): { x: number; y: number } {
        const t = this.time;
        // SHOWTIME steadies the bow arm
        const tired = (1 + Math.max(0, s.hold - 3.5) * 0.7) * (this.game.hype.active ? 0.55 : 1);
        // every heartbeat knocks the sight up and away, then it settles: the gap before the next beat is the quiet
        const kick = Math.exp(-((s.hold % BEAT) / BEAT) * 7) * 0.055 * tired;
        return { x: (Math.sin(t * 1.3) * 0.05 + Math.sin(t * 3.1 + 1) * 0.025) * tired + kick * 0.5, y: (Math.sin(t * 1.05 + 2) * 0.045 + Math.sin(t * 3.7) * 0.02) * tired + kick };
    }

    protected tick(dt: number): void {
        const s = this._shot;
        const a = this._archer;
        if (!s || !a) return;
        const g = this.game;
        s.t += dt;
        // bow string follows the drawing hand
        if (this._bow && s.phase !== "flight" && s.phase !== "hit" && s.phase !== "done") this._updateString(a);
        switch (s.phase) {
            case "ready":
            case "draw": {
                const holding = g.input.down("action") || g.input.bot;
                if (holding) {
                    s.phase = "draw";
                    s.draw = Math.min(1, s.draw + dt / 0.9);
                } else s.draw = Math.max(0, s.draw - dt * 2);
                a.anim.params.amount = s.draw;
                if (s.draw >= 1) {
                    s.phase = "aim";
                    s.t = 0;
                    s.hold = 0;
                    g.hud.prompt(g.input.lastDevice === "keyboard" ? ["←", "→", "↑", "↓"] : ["DRAG"], "Aim, then release to shoot");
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
                const beatN = Math.floor(s.hold / BEAT);
                if (beatN !== s.beatN) {
                    s.beatN = beatN;
                    g.audio.thud(0.2);
                }
                const speed = 0.35;
                if (g.input.down("aimLeft")) s.aim.x += speed * dt;
                if (g.input.down("aimRight")) s.aim.x -= speed * dt;
                if (g.input.down("up")) s.aim.y += speed * dt;
                if (g.input.down("down")) s.aim.y -= speed * dt;
                s.aim.x -= g.input.aimX * speed * dt;
                s.aim.y -= g.input.aimY * speed * dt;
                s.aim.x = clamp(s.aim.x, -1.5, 1.5);
                s.aim.y = clamp(s.aim.y, -1.5, 1.5);
                if (g.input.bot) {
                    // aim upwind
                    s.aim.x += (-s.wind.x * 0.035 - s.aim.x) * dt * 3;
                    s.aim.y += (-s.wind.y * 0.035 - s.aim.y) * dt * 3;
                }
                const sw = this._sway(s);
                const look = this._targetPos.add(new Vector3(0, s.aim.y + sw.y, -(s.aim.x + sw.x)));
                const eye = a.position.add(new Vector3(0.05, 1.5, 0.38));
                g.cam.shot({ position: eye, target: look, fov: 0.065 }, true);
                a.anim.params.aux = 0.003 * Math.sin(this.time * 2);
                this._aimHud(1 - clamp(Math.hypot(sw.x, sw.y) / 0.08, 0, 1), Math.exp(-((s.hold % BEAT) / BEAT) * 7));
                const release = g.input.bot ? s.hold > 1.2 && Math.hypot(sw.x, sw.y) < 0.03 : !g.input.down("action");
                if (release) this._loose(s, a, sw);
                else if (s.hold > 9) this._loose(s, a, sw);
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
    }

    private _loose(s: Shot, a: Athlete, sw: { x: number; y: number }): void {
        const g = this.game;
        s.phase = "flight";
        s.t = 0;
        // released in the quiet between two heartbeats, with the sight dead still
        if (s.p1 && !g.input.bot && (s.hold % BEAT) / BEAT > 0.4 && Math.hypot(sw.x, sw.y) < 0.02) {
            g.hud.popup("BETWEEN BEATS", 50, 62, TONE.great);
            g.hype.add(0.25);
        }
        s.impact.x = s.aim.x + sw.x + s.wind.x * 0.035 + noise() * 0.008;
        s.impact.y = s.aim.y + sw.y + s.wind.y * 0.035 + noise() * 0.008;
        const arrow = buildArrow(g.scene);
        arrow.rotationQuaternion = Quaternion.Identity();
        s.arrow = arrow;
        this._arrows.push(arrow);
        s.from = a.worldPos("gripL");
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
        const x = s.score > 0 && r < FACE_R / 20;
        if (x) g.audio.bandHit();
        if (s.score >= 9) g.impact(x ? "heavy" : s.score >= 10 ? "medium" : "light", { flash: x });
        if (s.p1) {
            if (x) this.bump("innerTens");
            if (s.score >= 10) this.bump("tens");
            g.hype.add(x ? 1.5 : s.score >= 10 ? 1 : s.score >= 9 ? 0.5 : s.score === 0 ? -0.6 : 0);
        }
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
