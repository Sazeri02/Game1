import { chance } from "../core/chance";
import { query } from "../debug";
import { Color3, CreatePlane, CreateSphere, DynamicTexture, Matrix, Mesh, StandardMaterial, Vector3, type Observer, type Scene } from "../engine/babylon";
import { BLOOPERS } from "../game/bloopers";
import type { ClipName } from "../anim/clips";
import { PALETTE } from "../engine/look";
import { FieldLines, type TargetSpec } from "../world/broadcast";
import type { Competitor } from "../game/types";
import type { ReplayRequest } from "../game/replay";
import { SportEvent } from "./base";
import { standingOf, worthShowing, type Standing } from "./standing";
import { drawFlag, flagDataUrl, lastName } from "../game/nations";
import { TONE } from "../ui/tone";
import { h } from "../ui/ui";
import { RetakeCard } from "../ui/retake";
import { bustLine, pickLine } from "../game/rivals";
import { Hype } from "../game/hype";
import { playtest } from "../game/playtest";
import { loud, shown, t, tr } from "../text/t";

/** Crowd bands a retake costs (of five): it competes with a banked SHOWTIME, which needs all five. */
const RETAKE_COST = Hype.RETAKE;
/** Seconds the offer stays on the table. */
const RETAKE_TIME = 5;
/** A flight path: seconds since the implement (or jumper) left, and where it was. */
type Path = { t: number; p: Vector3 }[];

/** Test harness: the automated player calls for a retake whenever it is offered (URL flag `?retake=1`). */
const BOT_RETAKE = __PP_DEBUG__ && query("retake") === "1";

/** A ghost's disc: the flag of whoever set the mark, printed see-through. */
export function discMaterial(scene: Scene, tex: DynamicTexture): StandardMaterial {
    const mat = new StandardMaterial("ghostMat", scene);
    mat.disableLighting = true;
    mat.diffuseColor = new Color3(0, 0, 0);
    mat.specularColor = new Color3(0, 0, 0);
    mat.emissiveColor = new Color3(0, 0, 0);
    mat.emissiveTexture = tex;
    mat.opacityTexture = tex;
    mat.alpha = 0.72;
    mat.backFaceCulling = false;
    return mat;
}

/** The dots along its flight. */
export function dotMaterial(scene: Scene): StandardMaterial {
    const mat = new StandardMaterial("ghostDotMat", scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.FromHexString(PALETTE.butter);
    mat.specularColor = new Color3(0, 0, 0);
    mat.alpha = 0.85;
    return mat;
}

/**
 * Shared structure for field events (long jump, javelin, hammer): three rounds, the player
 * competes live, one rival per round is shown live too, the rest get simulated marks, and a
 * running leaderboard is kept on screen.
 */
export abstract class FieldEvent extends SportEvent {
    /** The human who is up (their row is the focus of the collapsed standings). */
    private _up: Competitor | null = null;
    /** Whoever is on the runway or in the circle: the bench turns its heads to follow them. */
    private _watching: Competitor | null = null;

    private _watch(c: Competitor | null): void {
        this._watching = c;
        if (!c) for (const o of this.field) this.ath(o).lookAt(null);
    }
    protected readonly marks = new Map<string, number[]>();
    protected get rounds(): number {
        return this.game.house.attempts ?? 3;
    }
    /** How many of them everybody gets, for the badge. */
    protected goes(three: string, one: string): string {
        return this.rounds === 1 ? one : three;
    }
    protected round = 0;
    /** Broadcast target lines over the landing area (set by each event). */
    protected lines: FieldLines | null = null;
    /** A mark with its unit, for captions. */
    protected unit: string = tr("{n} m");
    protected withUnit(v: number): string {
        return t(this.unit, { n: this.formatMark(v) });
    }
    private _linesCompetitor: Competitor | null = null;
    /** One retake per player per event: the director only has so much tape. */
    private readonly _retaken = new Set<string>();
    /** True while the retake offer is on screen (the test harness waits on it). */
    public offering = false;
    /** The word on the board and the captions for an attempt that doesn't count. */
    protected foulWord = t("Foul");
    /** What decided the human's last attempt, in the marshal's words (e.g. "3 cm over the board"). Set by the event. */
    protected verdict = "";
    /**
     * The warm-up as live practice (events that set it): the human's own attempt, stopped by the
     * event at its deciding frame (frozen and measured), as often as they like.
     */
    protected liveDrill: { title: string; coach: string } | null = null;
    /** Set by the event at a practice rep's deciding frame: was it clean? */
    protected repClean = false;
    /** Which flank the reaction and winner shots are taken from (hammer's cage is in the way on one). */
    protected reactSide: 1 | -1 = 1;
    /** Diving has no bench to step out of: it only gets the card. */
    protected reactShots = true;
    /** Per-event direction for the replay director (e.g. the hammer is filmed from the open side of the cage). */
    protected replayExtra: Partial<ReplayRequest> = {};
    /** Size (m) of the ghost's flag disc, for the event's camera distances. */
    protected ghostSize = 1.2;
    /** Where the ghost rides relative to the recorded flight. */
    protected ghostOffset = new Vector3(0, 0, 0);
    /** Caption on the freeze-frame picture-in-picture of a live rival's attempt. */
    protected pipLabel = t("Release");
    /** Every valid live flight is recorded; a competitor's best becomes their ghost. */
    private readonly _ghosts = new Map<string, { path: Path; mark: number }>();
    private _flight: Path | null = null;
    private _flightT0 = 0;
    private _ghost: { c: Competitor; path: Path; mark: number; mesh: Mesh; dots: Mesh; times: number[] } | null = null;
    private _pip: { frames: { t: number; cv: HTMLCanvasElement }[]; i: number; obs: Observer<Scene> | null; c: Competitor; tag: HTMLElement | null; until: number } | null = null;
    /** The commentator's lines over the broadcast replay of a human attempt. */
    protected replayLines: { ok: string[]; foul: string[] } = { ok: [t("Another look at that.")], foul: [t("Let's see where that went wrong.")] };

    /** Off for an event that puts its own question to the sofa, at its own moment. */
    protected sofaAsks = true;

    /** What this attempt is up against: their own best so far, or the middle of the field's. */
    protected bookLine(c: Competitor): number {
        const own = this.best(c);
        if (isFinite(own)) return own;
        const all = this.field.flatMap((o) => this.marks.get(o.id) ?? []).filter((v) => isFinite(v)).sort((a, b) => a - b);
        return all.length ? all[all.length >> 1] : NaN;
    }

    /** Puts the attempt to whoever isn't up. */
    private _askSofa(c: Competitor): void {
        const line = this.bookLine(c);
        if (!this.sofa || !this.sofaAsks || !isFinite(line)) return;
        const who = c.isPlayer ? t("Player {n}", { n: c.playerIndex! }) : this.short(c);
        this.sofa.ask(c, { title: `${who} · ${this.withUnit(line)}`, low: t("Under"), high: t("Over") }, (v) => v > line, c.isPlayer);
    }

    /** The mark is known: the sofa's calls are marked, and now and then the booth has a word for them. */
    private _settleSofa(v: number): void {
        const right = this.sofa?.settle(v);
        if (!right) return;
        const cm = this.game.commentary;
        if (right.length === 1 && Math.random() < 0.4) this.game.fx.later(2.4, () => cm.say(cm.pick([t("Player {n} called that one.", { n: right[0] }), t("Player {n} knows their athletics.", { n: right[0] })]), 1, 2, "babs"));
    }

    /** Simulated mark for an AI competitor (NaN = foul). */
    protected abstract simulate(c: Competitor): number;
    /** Live attempt; resolves with the mark (NaN = foul). */
    protected abstract attempt(c: Competitor, isShowcase: boolean): Promise<number>;
    /** Where idle competitors wait. */
    protected abstract benchPosition(i: number): { pos: Vector3; heading: number };

    protected best(c: Competitor): number {
        const list = this.marks.get(c.id) ?? [];
        const valid = list.filter((v) => isFinite(v));
        return valid.length ? Math.max(...valid) : NaN;
    }

    protected formatMark(v: number): string {
        return isFinite(v) ? v.toFixed(2) : "X";
    }

    protected placeBench(): void {
        this.field.forEach((c, i) => {
            const a = this.ath(c);
            const b = this.benchPosition(i);
            a.setVisible(true);
            a.teleport(b.pos, b.heading);
            a.play(i % 3 === 0 ? "ready" : i % 3 === 1 ? "idle" : "clap", { fade: 0, time: chance() * 3 });
            a.setExpression("neutral");
            a.lookAt(null);
        });
    }

    protected returnToBench(c: Competitor): void {
        const i = this.field.indexOf(c);
        const a = this.ath(c);
        const b = this.benchPosition(i);
        a.teleport(b.pos, b.heading);
        a.position.y = 0;
        a.play("idle", { fade: 0.3 });
    }

    protected standings(): Competitor[] {
        return this.field.slice().sort((a, b) => {
            const va = this.best(a);
            const vb = this.best(b);
            if (!isFinite(va) && !isFinite(vb)) return 0;
            if (!isFinite(va)) return 1;
            if (!isFinite(vb)) return -1;
            return vb - va || this.countback(a) - this.countback(b);
        });
    }

    /** Splits equal marks (lower ranks higher). Distances don't need one: a tie is a tie. */
    protected countback(_c: Competitor): number {
        return 0;
    }

    protected showBoard(): void {
        this.game.hud.leaderboard(
            t("ROUND {n} / {of}", { n: this.round, of: this.rounds }),
            this.standings().map((c) => ({ flag: this.flag(c), name: this.short(c), value: (this.marks.get(c.id) ?? []).length ? this.formatMark(this.best(c)) : "—", me: c.isPlayer, seat: this.seatOf(c), active: c === this._up }))
        );
    }

    /** A human's attempt, retaken or not, goes to the playtest log (`?playtest=1`). */
    private _logAttempt(c: Competitor, v: number, retake: boolean): void {
        playtest({ kind: "attempt", event: this.info.id, player: c.playerIndex ?? 1, device: this.game.input.lastDevice, round: this.round, retake, mark: isFinite(v) ? this.formatMark(v) : "foul", verdict: this.verdict });
    }

    protected addMark(c: Competitor, v: number): void {
        const prev = this.best(c);
        const list = this.marks.get(c.id) ?? [];
        list.push(v);
        this.marks.set(c.id, list);
        // a new best keeps its flight as the competitor's ghost
        this.game.hud.custom("ghost", null);
        if (this._flight && c === this._linesCompetitor) {
            if (isFinite(v) && !(v <= prev) && this._flight.length > 3) this._ghosts.set(c.id, { path: this._flight, mark: v });
            this._flight = null;
        }
        const pip = this._pip;
        if (pip?.c === c && pip.tag) {
            pip.tag.textContent = shown(isFinite(v) ? this.withUnit(v) : this.foulWord);
            pip.tag.classList.toggle("foul", !isFinite(v));
            pip.until = this.time + 2;
        }
    }

    public override update(dt: number, realDt: number): void {
        super.update(dt, realDt);
        this.lines?.update(realDt);
        if (this._ghost?.mesh.isEnabled()) this._placeGhost(this.time - this._flightT0);
        if (this._pip?.until && this.time > this._pip.until) this._closePip();
        const up = this._watching;
        if (up) {
            const head = this.ath(up).position.add(new Vector3(0, 1.1, 0));
            for (const c of this.field) if (c !== up) this.ath(c).lookAt(head);
        }
    }

    /** Lines, ghost and picture-in-picture away (from the event's dispose). */
    protected disposeField(): void {
        this.lines?.dispose();
        this._clearGhost();
        this._closePip();
    }

    // ------------------------------------------------------------------ ghosts

    /** A flag disc for a competitor's ghost: their nation printed in an ink ring, half see-through. */
    private _ghostDisc(o: Competitor): Mesh {
        const scene = this.game.scene;
        const tex = new DynamicTexture("ghostFlag", { width: 128, height: 128 }, scene, true);
        const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
        ctx.clearRect(0, 0, 128, 128);
        ctx.save();
        ctx.beginPath();
        ctx.arc(64, 64, 56, 0, Math.PI * 2);
        ctx.clip();
        drawFlag(ctx, o.nation, -22, 8, 172, 112);
        ctx.restore();
        ctx.lineWidth = 9;
        ctx.strokeStyle = PALETTE.ink;
        ctx.beginPath();
        ctx.arc(64, 64, 58, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.strokeStyle = PALETTE.paper;
        ctx.beginPath();
        ctx.arc(64, 64, 51, 0, Math.PI * 2);
        ctx.stroke();
        tex.hasAlpha = true;
        tex.update(true);
        const mat = discMaterial(scene, tex);
        const m = CreatePlane("ghost", { size: this.ghostSize }, scene);
        m.material = mat;
        m.billboardMode = Mesh.BILLBOARDMODE_ALL;
        m.metadata = { noInk: true };
        m.isPickable = false;
        m.setEnabled(false);
        return m;
    }

    /**
     * The ghost's line of flight as butter dots, a few to a disc's width: thin instances of one mesh,
     * drawn in as the ghost travels, so the arc to beat stays on screen when the disc does not.
     */
    private _ghostDots(path: Path): { dots: Mesh; times: number[] } {
        const scene = this.game.scene;
        const dots = CreateSphere("ghostDots", { diameter: this.ghostSize * 0.12, segments: 4 }, scene);
        dots.material = dotMaterial(scene);
        dots.metadata = { noInk: true };
        dots.isPickable = false;
        const step = this.ghostSize * 0.6;
        const buf: number[] = [];
        const times: number[] = [];
        let run = step;
        const m = new Matrix();
        for (let i = 1; i < path.length; i++) {
            run += Vector3.Distance(path[i - 1].p, path[i].p);
            if (run < step) continue;
            run = 0;
            const p = path[i].p.add(this.ghostOffset);
            Matrix.TranslationToRef(p.x, p.y, p.z, m);
            m.copyToArray(buf, buf.length);
            times.push(path[i].t);
        }
        dots.thinInstanceSetBuffer("matrix", new Float32Array(buf), 16, true);
        dots.thinInstanceCount = 0;
        dots.alwaysSelectAsActiveMesh = true;
        dots.setEnabled(false);
        return { dots, times };
    }

    private _clearGhost(): void {
        this.game.hud.custom("ghost", null);
        if (!this._ghost) return;
        this._ghost.mesh.dispose(false, true);
        this._ghost.dots.dispose(false, true);
        this._ghost = null;
    }

    private _placeGhost(t: number): void {
        const { path, mesh, dots, times } = this._ghost!;
        let n = 0;
        while (n < times.length && times[n] <= t) n++;
        dots.thinInstanceCount = n;
        let i = 0;
        while (i < path.length - 2 && path[i + 1].t < t) i++;
        const a = path[i];
        const b = path[i + 1] ?? a;
        const u = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-4, b.t - a.t)));
        Vector3.LerpToRef(a.p, b.p, u, mesh.position);
        mesh.position.addInPlace(this.ghostOffset);
    }

    // ------------------------------------------------------------------ picture-in-picture

    /**
     * A live rival's attempt: keep the last half second of finished frames (print pass and all)
     * so the release can be pinned in a broadcast inset while the cameras follow the flight.
     */
    private _startPip(c: Competitor): void {
        this._closePip();
        const g = this.game;
        const src = g.renderer.engine.getRenderingCanvas()!;
        const w = 480;
        const hgt = Math.round((w * src.height) / Math.max(1, src.width));
        const frames = Array.from({ length: 10 }, () => {
            const cv = document.createElement("canvas");
            cv.width = w;
            cv.height = hgt;
            return { t: -1, cv };
        });
        const pip: NonNullable<FieldEvent["_pip"]> = { frames, i: 0, obs: null, c, tag: null, until: 0 };
        let n = 0;
        pip.obs = g.scene.onAfterRenderObservable.add(() => {
            if (n++ % 2) return;
            const f = frames[pip.i++ % frames.length];
            f.cv.getContext("2d")!.drawImage(src, 0, 0, w, hgt);
            f.t = this.time;
        });
        this._pip = pip;
    }

    /** The flight has begun: pin the frame from just before it as the inset. */
    private _freezePip(): void {
        const pip = this._pip;
        if (!pip?.obs) return;
        this.game.scene.onAfterRenderObservable.remove(pip.obs);
        pip.obs = null;
        const shot = pip.frames.filter((f) => f.t >= 0 && f.t <= this.time - 0.22).sort((a, b) => b.t - a.t)[0] ?? pip.frames.filter((f) => f.t >= 0).sort((a, b) => a.t - b.t)[0];
        if (!shot) return this._closePip();
        const c = pip.c;
        pip.tag = h("span", { class: "tag" }, this.pipLabel);
        const el = h("div", { class: "pip" }, shot.cv, h("div", { class: "pip-cap" }, h("img", { src: this.flag(c), alt: "" }), h("span", { class: "nm" }, this.short(c)), pip.tag));
        this.game.hud.custom("pip", el);
    }

    private _closePip(): void {
        const pip = this._pip;
        if (!pip) return;
        if (pip.obs) this.game.scene.onAfterRenderObservable.remove(pip.obs);
        this._pip = null;
        this.game.hud.custom("pip", null);
    }

    /** Lays out what this attempt has to beat: the game record, the leader, your best. */
    protected prepareLines(c: Competitor): void {
        if (!this.lines) return;
        this._linesCompetitor = c;
        // the ghost to chase: the best recorded live flight by anyone else
        this._flight = null;
        this._clearGhost();
        let pick: [string, { path: Path; mark: number }] | null = null;
        for (const e of this._ghosts) if (e[0] !== c.id && (!pick || e[1].mark > pick[1].mark)) pick = e;
        const who = pick && this.field.find((o) => o.id === pick![0]);
        if (pick && who) this._ghost = { c: who, ...pick[1], mesh: this._ghostDisc(who), ...this._ghostDots(pick[1].path) };
        const specs: TargetSpec[] = [];
        const rec = this.game.save.record(this.info.id).value;
        const today = Math.max(-Infinity, ...this.field.map((o) => this.best(o)).filter((x) => isFinite(x)));
        if (isFinite(rec) && rec >= today) specs.push({ id: "record", label: t("Game record"), value: t("{n} m", { n: rec.toFixed(2) }), at: rec, color: PALETTE.butter });
        const leader = this.standings().find((o) => o !== c && isFinite(this.best(o)));
        if (leader) {
            const last = lastName(leader.name);
            specs.push({ id: "leader", label: t("Leader, {name}", { name: last }), value: t("{n} m", { n: this.formatMark(this.best(leader)) }), at: this.best(leader), color: PALETTE.vermilion });
        }
        const mine = this.best(c);
        if (c.isPlayer && isFinite(mine)) specs.push({ id: "best", label: this.game.party ? t("P{n} best", { n: c.playerIndex }) : t("Your best"), value: t("{n} m", { n: this.formatMark(mine) }), at: mine, color: "#49c2b4" });
        else if (c.isPlayer && !this.game.party) {
            const pb = this.game.save.data.personalBests[this.info.id];
            if (pb !== undefined && isFinite(pb)) specs.push({ id: "best", label: t("Personal best"), value: t("{n} m", { n: this.formatMark(pb) }), at: pb, color: "#49c2b4" });
        }
        this.lines.set(specs);
    }

    /**
     * Feed the live distance of the attempt in flight. Passing a line lights it up, and for a
     * human the crowd reacts and the line is called out.
     */
    protected trackLines(d: number, pos?: Vector3): void {
        const c = this._linesCompetitor;
        if (!this.lines || !c) return;
        if (pos) {
            if (!this._flight) {
                // the flight starts: record it, launch the ghost alongside, pin the rival's release
                this._flight = [];
                this._flightT0 = this.time;
                this.sofa?.lock();
                if (this._ghost) {
                    this._ghost.mesh.setEnabled(true);
                    this._ghost.dots.setEnabled(true);
                    const gc = this._ghost.c;
                    this.game.hud.custom("ghost", h("div", { class: "ghost-chip" }, h("span", { class: "lbl" }, t("Ghost")), h("img", { src: this.flag(gc), alt: "" }), h("span", { class: "nm" }, this.short(gc)), h("span", { class: "v" }, `${this.withUnit(this._ghost.mark)}`)));
                }
                if (!c.isPlayer) this._freezePip();
            }
            this._flight.push({ t: this.time - this._flightT0, p: pos.clone() });
        }
        for (const spec of this.lines.track(d)) {
            const g = this.game;
            g.audio.blip(spec.id === "record" ? 1.6 : spec.id === "leader" ? 1.35 : 1.15);
            if (!c.isPlayer) continue;
            const text = spec.id === "record" ? t("Past the record!") : spec.id === "leader" ? t("Past the leader!") : t("Past your best!");
            g.hud.popup(text, 50, spec.id === "record" ? 26 : spec.id === "leader" ? 31 : 36, spec.color);
            g.audio.cheer(spec.id === "record" ? 1.2 : 0.7, 1.6);
            g.stadium.crowd.cheer(spec.id === "record" ? 1.2 : 0.7, 0.3);
        }
    }

    protected override async warmUp(botSkill = 0): Promise<void> {
        if (!this.liveDrill) return super.warmUp(botSkill);
        await this.reps(
            this.liveDrill.title,
            this.liveDrill.coach,
            async (c) => {
                this.repClean = false;
                this.verdict = "";
                await this.attempt(c, false);
                return this.repClean;
            },
            botSkill
        );
        for (const c of this.field) if (c.isPlayer) this.returnToBench(c);
    }

    /** Runs all rounds. */
    protected async runRounds(): Promise<void> {
        this.stats.goes = this.rounds;
        const humans = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        for (this.round = 1; this.round <= this.rounds; this.round++) {
            const ai = this.field.filter((c) => !c.isPlayer);
            // pick a rival to show live: the current AI leader (or strongest) - rotates per round
            const sorted = ai.slice().sort((a, b) => (this.best(b) || b.skill * 10) - (this.best(a) || a.skill * 10));
            const showcase = sorted[(this.round - 1) % Math.max(1, Math.min(3, sorted.length))];
            // from round 2 the cameras also stay with whoever is closest to the player's best mark
            const mine = Math.max(-Infinity, ...humans.map((h) => this.best(h)).filter((x) => isFinite(x)));
            const pool = sorted.filter((c) => c !== showcase);
            const chaser =
                this.round > 1 && pool.length >= 3 && isFinite(mine)
                    ? pool.slice().sort((a, b) => Math.abs((this.best(a) || -99) - mine) - Math.abs((this.best(b) || -99) - mine))[0]
                    : null;
            // (three or four on the sofa are the show: one rival is seen, once, to set the scene)
            const crowded = this.game.players > 2;
            const live = (crowded ? [this.round === 1 ? showcase : null] : [showcase, chaser]).filter((c): c is Competitor => !!c);
            const elsewhere: { c: Competitor; v: number; why: "bust" | "lead" }[] = [];
            let lead = Math.max(-Infinity, ...this.field.map((c) => this.best(c)).filter((x) => isFinite(x)));
            for (const c of ai) {
                if (live.includes(c)) continue;
                const v = this.simulate(c);
                if (!isFinite(v) && c.rival) elsewhere.push({ c, v, why: "bust" });
                else if (isFinite(v) && v > lead) elsewhere.push({ c, v, why: "lead" });
                if (isFinite(v) && v > lead) lead = v;
                this.addMark(c, v);
            }
            this.showBoard();
            this.game.hud.slate(this.rounds === 1 ? t("One go each") : this.round === this.rounds ? t("Final round") : t("Round {n}", { n: this.round }), this.round === this.rounds ? "" : t("of {of}", { of: this.rounds }), 1400);
            if (this.round > 1) {
                const top = this.standings()[0];
                const cm = this.game.commentary;
                if (top && isFinite(this.best(top))) cm.say(top.isPlayer ? t("{name} leads with {mark}.", { name: cm.name(top), mark: this.formatMark(this.best(top)) }) : t("{name} leads with {mark}.", { name: cm.call(top), mark: this.formatMark(this.best(top)) }), 1, 2.4);
            }
            await this.wait(1.2);
            await this._cutaways(elsewhere);
            for (const rv of live) {
                this.prepareLines(rv);
                if (this.lines) this._startPip(rv);
                this._watch(rv);
                this._askSofa(rv);
                const v = await this._watchRival(() => this.attempt(rv, true));
                this._settleSofa(v);
                this._watch(null);
                // a foul never flew: no inset
                if (this._pip?.obs) this._closePip();
                this._callMark(rv, v);
                this.addMark(rv, v);
                this.showBoard();
                this.returnToBench(rv);
            }
            for (const me of humans) {
                if (this.game.party) this.game.hud.slate(t("Player {n}", { n: me.playerIndex }), t("up next"), 1100);
                // the crowd's goodwill is the thrower's own: their stripe wins, burns and pays
                this.game.hype.use(me);
                this.prepareLines(me);
                // while they throw, the board is just them and the rival to beat
                this._up = me;
                this.showBoard();
                this.game.hud.standingsCompact(true);
                this._watch(me);
                this.verdict = "";
                await this.game.introduceShowtime(me);
                this._askSofa(me);
                let v = await this.attempt(me, false);
                this._logAttempt(me, v, false);
                if (await this._offerRetake(me, v)) {
                    // a clean take: fresh lines and the ghost back on its mark
                    this.prepareLines(me);
                    this.verdict = "";
                    this._askSofa(me);
                    v = await this.attempt(me, false);
                    this._logAttempt(me, v, true);
                }
                this._settleSofa(v);
                this._callMark(me, v);
                this.addMark(me, v);
                this._up = null;
                this._watch(null);
                this.game.hud.standingsCompact(false);
                this.showBoard();
                await this.replayAttempt(me, v);
                this.returnToBench(me);
            }
            this.game.hype.use(null);
        }
    }

    /**
     * The rivals the cameras didn't stay on: a foul from someone with a personality, or a new lead,
     * gets a short "elsewhere" card with their own line. At most two per round, personalities first.
     */
    private async _cutaways(list: { c: Competitor; v: number; why: "bust" | "lead" }[]): Promise<void> {
        const g = this.game;
        const cm = g.commentary;
        const picks = worthShowing(list.map((x) => ({ ...x, rival: !!x.c.rival })));
        for (const { c, v, why } of picks) {
            const note = why === "bust" ? bustLine(c.rival) : c.rival ? pickLine(c.rival.lines.win) : "";
            // reaction shot: the rival steps out front of the bench and reacts, the camera cuts to them
            const cam = this.reactShots ? g.cam.save() : null;
            if (this.reactShots) {
                const a = this.ath(c);
                const front = this.benchPosition(0).pos;
                const spot = new Vector3(this.benchPosition(this.field.indexOf(c)).pos.x, 0, front.z + 2.4);
                const side = this.reactSide;
                a.teleport(spot, 0);
                a.lookAt(null);
                a.play(why === "bust" ? "sadHands" : (pickLine(["celebrateFlex", "celebrateDance", "celebrateJump"]) as ClipName), { fade: 0.2 });
                a.setExpression(why === "bust" ? "sad" : "joy");
                g.cam.shot({ position: spot.add(new Vector3(2.6 * side, 1.5, 5.6)), target: spot.add(new Vector3(0.75 * side, 1.0, 0)), fov: 0.6 }, true);
            }
            g.hud.cutaway(this.flag(c), this.short(c), this.formatMark(v), note, why === "bust" ? TONE.bad : TONE.great);
            cm.say(why === "bust" ? this.bustCall(cm.name(c)) : t("{name} goes top with {mark}!", { name: cm.call(c), mark: this.formatMark(v) }), why === "bust" ? 2 : 3, 2.2);
            await this.wait(2.3);
            if (cam) {
                this.returnToBench(c);
                g.cam.restore(cam);
            }
        }
    }

    /**
     * Crowd hype is currency: after a foul or a bust, the director offers a second take for two
     * of the five bands. Once per player per event; in a party each player pays from their own
     * stripe and answers on their own keys. Resolves true if the player took it.
     */
    private async _offerRetake(me: Competitor, v: number): Promise<boolean> {
        const g = this.game;
        const hype = g.hype;
        if (this._retaken.has(me.id) || hype.activeFor(me) || hype.valueFor(me) < RETAKE_COST) return false;
        const mine = this.best(me);
        const rivals = this.field.filter((o) => o !== me).map((o) => this.best(o)).filter((x) => isFinite(x));
        const lead = rivals.length ? Math.max(...rivals) : NaN;
        const ctl = g.controls(me);
        const bust = (ctl.bot && BOT_RETAKE) || !isFinite(v) || (isFinite(mine) ? v < mine * 0.9 : isFinite(lead) && v < lead * 0.8);
        if (!bust) return false;
        const cm = g.commentary;
        const party = g.party ? (me.playerIndex ?? 1) : undefined;
        // the marshal's call first: the flag up, and why, before anything is offered
        const view = g.stadium.marshals.shot(this.info.id);
        const back = view ? g.cam.save() : null;
        if (view) {
            g.stadium.marshals.flag(this.info.id, isFinite(v));
            g.cam.shot(view, true);
            g.hud.stamp(isFinite(v) ? t("White flag") : t("Red flag"), { tone: isFinite(v) ? TONE.paper : TONE.bad, sub: [isFinite(v) ? this.withUnit(v) : this.foulWord, this.verdict].filter(Boolean).map(shown).join(" · "), ms: 1700 });
            await this.wait(1.5);
        }
        cm.say(cm.pick(party ? [t("The director is offering Player {n} a second take.", { n: party }), t("Player {n}, two of your bands buys a retake. Worth it?", { n: party })] : [t("The director is offering a second take."), t("That one can be binned. The crowd might pay for another."), t("Two bands buys you a retake. Worth it?")]), 3.4);
        g.hud.hidePrompt();
        let take = false;
        let keep = false;
        // the very first offer waits for an answer, and explains itself
        const first = !ctl.bot && !g.brisk && !g.save.data.hints.includes("retake");
        if (first) {
            g.save.data.hints.push("retake");
            g.save.write();
        }
        const lesson = first ? t("That one can go in the bin. Two bands of crowd buy another go, once per event. Keep them instead and they still count towards SHOWTIME.") : undefined;
        const limit = first ? 30 : RETAKE_TIME;
        const card = new RetakeCard(`${party ? `P${party} · ` : ""}${t(this.info.name)} · ${this.round}/${this.rounds}`, 2, hype.valueFor(me), RETAKE_COST, () => (take = true), () => (keep = true), { player: party, lesson });
        g.hud.custom("retake", card.el);
        g.hud.touch(["a"], t("RETAKE"));
        const t0 = this.time;
        this.offering = true;
        await this.until(() => {
            const age = this.time - t0;
            card.setTime(1 - age / limit);
            if (ctl.bot) {
                take = BOT_RETAKE;
                return age > (BOT_RETAKE ? 1.4 : 0.4);
            }
            // a short grace so a mashing thumb doesn't spend the crowd's goodwill by accident
            if (age > 0.45 && ctl.pressed("action")) take = true;
            if (age > 0.45 && ctl.pressed("right")) keep = true;
            return take || keep || age > limit;
        });
        this.offering = false;
        g.hud.custom("retake", null);
        g.hud.hidePrompt();
        g.hud.touch(null);
        if (back) g.cam.restore(back);
        if (!take) return false;
        this._retaken.add(me.id);
        if (this.isP1(me)) this.bump("retakes");
        hype.spend(RETAKE_COST, me);
        g.audio.bandHit();
        g.audio.whoosh(0.8, 0.4);
        g.hud.stamp(t("Retake"), { tone: TONE.info, sub: party ? t("Player {n}'s crowd paid for another take", { n: party }) : t("The crowd paid for another take"), ms: 1500 });
        g.commentary.say(cm.pick(party ? [t("Second take for Player {n}. Make it count.", { n: party }), t("From the top.")] : [t("Second take. Make it count."), t("The crowd has bought you another go."), t("From the top.")]), 2.4);
        await this.wait(1.4);
        return true;
    }

    /**
     * The director's replay of a human attempt (the recorder was started by the event when the
     * athlete began to move). Skippable; the world is handed back exactly as it was.
     */
    protected async replayAttempt(c: Competitor, v: number, extra: Partial<ReplayRequest> = {}): Promise<void> {
        const g = this.game;
        // with three or four of them, only what they will want to see again: a disaster, or a new leader
        const blooper = this.blooped.get(c);
        this.blooped.delete(c);
        const seen = g.players < 3 || !isFinite(v) || !!blooper || this.standings()[0] === c;
        if (!c.isPlayer || !seen || !g.replay.hasTake) {
            g.replay.cancel();
            return;
        }
        const cm = g.commentary;
        // how replayable was it? a win, a record, or a proper disaster all make the reel
        const rec = g.save.record(this.info.id).value;
        let score = 1 + Math.min(1, g.hype.valueFor(c) * 0.15);
        if (blooper) score += 1.9;
        if (!isFinite(v)) score += 1.6;
        else {
            if (this.standings()[0] === c) score += 1.5;
            if (isFinite(rec) && v > rec) score += 2;
        }
        await g.replay.play({
            focus: this.ath(c),
            reel: { event: this.info.id, score },
            title: `${t(this.info.name)} · ${this.captionName(c)}, ${isFinite(v) ? this.withUnit(v) : t("no mark")}`,
            sub: blooper ? BLOOPERS[blooper].what : cm.pick(isFinite(v) ? this.replayLines.ok : this.replayLines.foul),
            last: g.players > 2 ? 5 : 8,
            only: blooper && loud(BLOOPERS[blooper].name),
            ...this.replayExtra,
            ...extra,
        });
    }

    /**
     * Runs a rival's live attempt. The player can fast-forward it (Space / Enter / tap): the
     * attempt still plays out in full, just at four times the pace, so the result still lands.
     */
    private async _watchRival(run: () => Promise<number>): Promise<number> {
        const g = this.game;
        let ff = false;
        const hook = () => {
            if (ff) return;
            if (g.input.anyAction) {
                ff = true;
                g.fastForward = 4;
                g.hud.prompt(["4×"], tr("Fast forward"));
            }
        };
        g.hud.prompt(["ok"], tr("Fast-forward the rival"));
        g.hud.touch(["a"], t("SKIP"));
        g.frameHooks.add(hook);
        try {
            return await run();
        } finally {
            g.frameHooks.delete(hook);
            g.fastForward = 1;
            g.hud.hidePrompt();
            g.hud.touch(null);
        }
    }

    /**
     * The broadcast result plate for a live attempt (call before the mark is added): the tag says
     * what the mark means - a new game record, the lead, or a personal improvement.
     */
    protected showMark(c: Competitor, v: number): void {
        const at = this.standingAfter(c, v);
        const first = this.round === 1 && !this.field.some((o) => o !== c && isFinite(this.best(o)));
        const tag = {
            record: t("New game record"),
            leads: first ? t("First mark") : t("Takes the lead"),
            extends: t("Extends the lead"),
            improves: c.isPlayer ? t("Personal improvement") : undefined,
            stays: undefined,
            behind: undefined,
        }[at];
        const tone = at === "record" || at === "leads" || at === "extends" ? TONE.great : tag ? TONE.good : TONE.paper;
        this.game.hud.mark(this.formatMark(v), { unit: t(this.unit, { n: "" }).trim(), name: c.name, flag: this.flag(c), tag, tone, ms: 2400 });
    }

    /** What a mark does for someone, before it goes on the board. */
    protected standingAfter(c: Competitor, v: number): Standing {
        const others = Math.max(-Infinity, ...this.field.filter((o) => o !== c).map((o) => this.best(o)).filter((x) => isFinite(x)));
        return standingOf(v, { mine: this.best(c), others, record: this.game.save.record(this.info.id).value });
    }

    /** The booth on a rival's attempt that didn't count, off camera and live. */
    protected bustCall(name: string): string {
        return t("{name} has fouled out of that one.", { name });
    }

    protected foulCalls(name: string): string[] {
        return [t("No mark for {name}.", { name }), t("A foul from {name}. That'll hurt.", { name }), t("Red flag. {name} has fouled.", { name })];
    }

    /** The commentator's call on a live attempt (before it is added to the board). */
    protected _callMark(c: Competitor, v: number): void {
        const cm = this.game.commentary;
        this.game.stadium.marshals.flag(this.info.id, isFinite(v));
        if (!isFinite(v)) {
            cm.say(cm.pick(this.foulCalls(cm.name(c))), 3);
            return;
        }
        const m = this.formatMark(v);
        const at = this.standingAfter(c, v);
        if (at === "extends") cm.say(cm.pick([t("{mark}! {name} pulls further clear.", { mark: m, name: cm.name(c) }), t("Already in front, and now {mark}.", { mark: m })]), 3);
        else if (at === "record" || at === "leads") cm.say(cm.pick([t("{name} goes top with {mark}!", { name: cm.call(c), mark: m }), t("{mark}! That's the best of the day from {name}.", { mark: m, name: cm.name(c) })]), 3);
        else if (at === "improves" && isFinite(this.best(c))) cm.say(t("{mark}, an improvement from {name}.", { mark: m, name: cm.name(c) }), 2);
        else cm.say(cm.pick([t("{mark} for {name}.", { mark: m, name: cm.name(c) }), t("{name} with {mark}.", { name: cm.name(c), mark: m })]), 1);
    }

    /**
     * The closing shot of a field event: the winner steps out in front of the bench and plays to
     * the camera while the rest of the field applauds behind. One staging for every field event,
     * so the camera is never parked inside the group.
     */
    protected async celebrateWinner(clip: ClipName, title: string, side: 1 | -1 = 1): Promise<void> {
        const g = this.game;
        const order = this.standings();
        const winner = order[0];
        const wi = this.field.indexOf(winner);
        const bench = this.benchPosition(wi);
        // the front row of the bench, plus a step towards the camera side
        const front = this.benchPosition(0).pos;
        const spot = new Vector3(bench.pos.x, 0, front.z + 2.4);
        const wa = this.ath(winner);
        wa.teleport(spot, 0);
        wa.lookAt(null);
        wa.play(winner.appearance.party ?? clip, { fade: 0.25 });
        wa.setExpression("joy");
        this.field.forEach((c, i) => {
            if (c === winner) return;
            const a = this.ath(c);
            a.lookAt(wa.position.add(new Vector3(0, 1.2, 0)));
            a.play(i % 2 ? "clap" : "idle", { fade: 0.3, time: chance() });
        });
        // winner on the left third, the applauding field soft behind on the right
        // (side flips the camera to the other flank when the venue has a cage or pit in the way)
        g.cam.shot({ position: spot.add(new Vector3(5 * side, 2.6, 8.5)), target: spot.add(new Vector3(1.2 * side, 1.1, 0)), fov: 0.62 }, true);
        g.cam.shot({ position: spot.add(new Vector3(2.6 * side, 1.5, 5.6)), target: spot.add(new Vector3(0.75 * side, 1.0, 0)), fov: 0.6 });
        g.cam.stiffness = 1.4;
        g.cam.targetStiffness = 2;
        g.audio.cheer(1, 3);
        g.stadium.crowd.cheer(1, 0.5);
        g.stadium.drawScreensList(title, order.map((c) => ({ name: this.short(c), value: this.formatMark(this.best(c)) })));
        g.hud.clearBanners();
        g.hud.hideLeaderboard();
        g.hud.lowerThird("", flagDataUrl(winner.nation, 66, 44), winner.name, isFinite(this.best(winner)) ? t("Champion, {mark}", { mark: this.withUnit(this.best(winner)) }) : t("Nobody has a mark to their name"));
        await this.wait(2.8);
        g.hud.hideLowerThird();
    }

    protected finishField(): void {
        this.finish(
            this.field.map((c) => {
                const list = this.marks.get(c.id) ?? [];
                return { competitor: c, value: this.best(c), note: list.map((v) => this.formatMark(v)).join("  "), tie: this.countback(c) };
            })
        );
    }
}
