import { hands, slip } from "../game/hands";
import { chance } from "../core/chance";
import { cap, type Cue } from "../ui/glyphs";
import { query } from "../debug";
import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import { flagDataUrl } from "../game/nations";
import { trait } from "../game/rivals";
import type { Competitor } from "../game/types";
import { TONE } from "../ui/tone";
import { h } from "../ui/ui";
import { POOL, TOWER, type Pool } from "../world/pool";
import { clamp, difficultyFactor, noise } from "./base";
import { FieldEvent } from "./fieldBase";
import { Hype } from "../game/hype";
import { DiveFlight, GRAVITY, OMEGA_OPEN, OMEGA_TUCK, TUCK_RATE } from "./divingFlight";
import { quiet, t, tr } from "../text/t";

/** Seconds per half twist. */
const TWIST_TIME = 0.3;
/** Seconds for the spring ring to come round once while the diver crouches. */
const RING_TIME = 1.15;
const SWEET_LO = 0.76;
const SWEET_HI = 0.92;
/**
 * Degree of difficulty by somersaults, head first (0.5, 1.5, ... 4.5). The 2½ (the Balanced
 * sheet) is 2.8: three clean rips with the half twist make 270, above what a Legend field scores
 * (its live divers rip the 3½ for 90+ a dive), so a clean Balanced diver can win. At 2.6 its
 * ceiling was 252 and the Risky sheet was the only way to win on Legend. A clean Risky dive with the
 * twist still pays more (297).
 */
const DD_HEAD = [1.4, 1.9, 2.8, 3.1, 3.7];
const DD_TWIST = 0.2;

/**
 * The dive sheet: before each round a diver declares the dive (as in real diving: forward group, tuck).
 * The declaration sets the degree of difficulty and the rotations to turn; a dive that differs
 * from the sheet is marked down by every judge.
 */
interface SheetDive {
    id: "safe" | "balanced" | "risky";
    label: string;
    code: string;
    name: string;
    /** half somersaults to turn (odd: head first) */
    halves: number;
    dd: number;
}
const SHEET: SheetDive[] = [
    { id: "safe", label: tr("Safe"), code: "103C", name: tr("Forward 1½ somersaults"), halves: 3, dd: DD_HEAD[1] },
    { id: "balanced", label: tr("Balanced"), code: "105C", name: tr("Forward 2½ somersaults"), halves: 5, dd: DD_HEAD[2] },
    { id: "risky", label: tr("Risky"), code: "107C", name: tr("Forward 3½ somersaults"), halves: 7, dd: DD_HEAD[3] },
];
/**
 * Test harness: the sheet the automated player goes for (URL flag `?sheet=safe|balanced|risky`,
 * with `?twist=0|1`); by default it plans like an AI diver of its skill (the Risky sheet).
 */
const BOT_SHEET = __PP_DEBUG__ ? query("sheet") : null;
const BOT_TWIST = __PP_DEBUG__ ? query("twist") : null;
/** Seconds the sheet waits before it declares whatever is selected. */
const SHEET_TIME = 9;
/**
 * The field pays for difficulty as a human does: a rival going for the Risky sheet (3½
 * somersaults) is marked down for it (simulated dives), opens less precisely (live dives) and
 * misses it more often. Without it a Legend field turned the 3½ as cleanly as the 2½, and no
 * Balanced sheet could win. The live spread matches the simulated cost: at 0.45 a live Legend rival
 * ripped the 3½ (twist and all, 99 a dive) in about one dive in four and averaged ~82 a dive against
 * the simulated ~77, so whoever the cameras followed outscored the rest of the field.
 */
const RIVAL_RISKY = { cost: 1.5, spread: 0.7, fail: 0.09 } as const;
/** Judges' cap for a dive that is not the one on the sheet, and the deduction for an undeclared (or missing) twist. */
const WRONG_DIVE_CAP = 2;
const TWIST_DEDUCT = 2;

interface Declared {
    dive: SheetDive;
    /** half twists declared (0 or 1) */
    twists: number;
    code: string;
    dd: number;
}

function declare(dive: SheetDive, twists: number): Declared {
    // a forward dive with a half twist moves to the twisting group: 5 1 <half somersaults> 1 D
    const code = twists ? `51${dive.halves}${twists}D` : dive.code;
    return { dive, twists, code, dd: Math.round((dive.dd + DD_TWIST * twists) * 10) / 10 };
}

/** "2½" style somersault count from half somersaults. */
function soms(halves: number): string {
    const whole = Math.floor(halves / 2);
    return halves % 2 ? `${whole || ""}½` : String(whole);
}

/** A degree of difficulty with as many decimals as it needs (2.5, 2.75). */
function ddText(dd: number): string {
    return Math.abs(dd * 10 - Math.round(dd * 10)) > 0.01 ? dd.toFixed(2) : dd.toFixed(1);
}

interface Entry {
    /** Somersaults completed (x.5 = head first). */
    somersaults: number;
    headFirst: boolean;
    /** Radians off vertical at the moment of entry. */
    err: number;
    tuck: number;
    halfTwists: number;
    /** Twist still unfinished (radians). */
    twistLeft: number;
    rip: boolean;
    flat: boolean;
    cannonball: boolean;
}

interface Dive {
    c: Competitor;
    a: Athlete;
    phase: "stand" | "spring" | "air" | "under" | "done";
    t: number;
    ring: number;
    power: number;
    com: Vector3;
    vel: Vector3;
    theta: number;
    tuck: number;
    tuckOn: boolean;
    twist: number;
    twistTarget: number;
    twistSide: number;
    /** Declaration and spring use separate presses. */
    ready: boolean;
    /** Seconds of arms going round left, off the end of the board. */
    flail: number;
    looking: boolean;
    flight: DiveFlight;
    halfTwists: number;
    slowed: boolean;
    entry: Entry | null;
    /** AI / bot: the dive it is going for, and its timing errors. */
    planHalves: number;
    planTwists: number;
    openErr: number;
    springAt: number;
    human: boolean;
    /** Replay clock (take seconds) at take-off and at the water. */
    takeAt: number;
    entryAt: number;
    /** the splash has gone up (it waits for the head or hips to follow the hands in) */
    splashed: boolean;
    apex: boolean;
    /** the dive on the sheet */
    sheet: Declared;
    /** SHOWTIME was on at the take-off: +0.25 DD */
    showtime: boolean;
    /** half somersaults counted so far (for the target chip) */
    counted: number;
}

/** Judges' marks round to the nearest half point. */
function half(v: number): number {
    return Math.round(clamp(v, 0, 10) * 2) / 2;
}

export class Diving extends FieldEvent {
    protected override reactShots = false;
    protected override liveDrill = { title: t("THE OPENING"), coach: t("Spring, hold to tuck, then release when the ring says OPEN. The replay stops at the surface.") };
    private _dive: Dive | null = null;

    protected override unit = tr("{n} pts");

    private get pool(): Pool {
        return this.game.pool!;
    }

    protected setup(): void {
        this.pool.setRopes(false);
        this.game.renderer.addShadowCaster(this.pool.tower);
        this.placeBench();
        for (const c of this.field) this.ath(c).groundY = POOL.deckY;
        this.pool.drawBoard(t("10M PLATFORM"), t("FINAL"));
        this.game.audio.setCrowd(0.35);
    }

    public dispose(): void {
        this.pool.setRopes(true);
        this.game.renderer.removeShadowCaster(this.pool.tower);
        this.game.hud.hideRing();
        this.game.hud.custom("judges", null);
        this.game.hud.custom("divesheet", null);
        this.game.hud.custom("divecount", null);
        for (const c of this.field) {
            const a = this.ath(c);
            a.pivot = null;
            a.tumble = 0;
            a.twist = 0;
            a.groundY = 0;
        }
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(-31.5 + (i % 4) * 1.15, POOL.deckY, -12.6 - Math.floor(i / 4) * 1.25), heading: 0.35 };
    }

    protected override returnToBench(c: Competitor): void {
        const a = this.ath(c);
        const b = this.benchPosition(this.field.indexOf(c));
        a.setVisible(true);
        a.teleport(b.pos, b.heading);
        a.groundY = POOL.deckY;
        a.play("idle", { fade: 0.3 });
    }

    // ------------------------------------------------------------------ scores

    /** A diving total is the sum of every dive (a failed dive scores what it scores). */
    protected override best(c: Competitor): number {
        const list = this.marks.get(c.id) ?? [];
        return list.length ? list.reduce((s, v) => s + (isFinite(v) ? v : 0), 0) : NaN;
    }

    /** One dive against another: their own average, or the middle of the field's. */
    protected override bookLine(c: Competitor): number {
        const own = this.marks.get(c.id) ?? [];
        const all = own.length ? own : this.field.flatMap((o) => this.marks.get(o.id) ?? []);
        const scored = all.map((v) => (isFinite(v) ? v : 0)).sort((a, b) => a - b);
        return scored.length ? Math.round(own.length ? scored.reduce((a, b) => a + b, 0) / scored.length : scored[scored.length >> 1]) : NaN;
    }

    protected override formatMark(v: number): string {
        return isFinite(v) ? v.toFixed(2) : "0.00";
    }

    protected simulate(c: Competitor): number {
        const k = clamp(c.skill + 0.06 * difficultyFactor(this.game), 0, 1.1);
        const nerve = trait(c, "nerve");
        const som = k > 0.78 ? 3 : k > 0.5 ? 2 : 1;
        const twists = k > 0.9 && chance() < 0.5 ? 1 : 0;
        const dd = DD_HEAD[som] + DD_TWIST * twists;
        const risky = som === 3;
        if (chance() < (0.05 + 0.08 * (1 - k)) * (1 - 0.5 * nerve) + (risky ? RIVAL_RISKY.fail : 0)) return this._score([3, 2.5, 3.5, 2, 3], dd).total;
        const q = 5.4 + 3.9 * k - (risky ? RIVAL_RISKY.cost : 0) + noise() * 1.1 * (1 - 0.35 * nerve);
        return this._score(this._judges(q), dd).total;
    }

    private _judges(q: number): number[] {
        return Array.from({ length: 5 }, () => half(q + noise() * 0.55));
    }

    private _score(cards: number[], dd: number): { cards: number[]; low: number; high: number; raw: number; dd: number; total: number } {
        const order = cards.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
        const low = order[0].i;
        const high = order[4].i;
        const raw = cards.reduce((s, v, i) => (i === low || i === high ? s : s + v), 0);
        return { cards, low, high, raw, dd, total: Math.round(raw * dd * 100) / 100 };
    }

    // ------------------------------------------------------------------ script

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(TOWER.edgeX + 12, 6, 13), target: new Vector3(TOWER.x + 2, 6, 0), fov: 0.8 }, true);
        g.hud.badge(this.info, this.goes(t("Final · 3 dives"), t("Final · 1 dive")));
        await this.showIntro();
        await this.runRounds();
        await this.wait(0.6);
        await this._champion();
        this.finishField();
    }

    protected async attempt(c: Competitor, _showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        const human = c.isPlayer;
        const ctl = human ? this.take(c) : null;
        const bot = !!ctl?.bot;
        const skill = human ? 0.95 - 4 * hands.slop : c.skill;
        // what an AI (or the test bot) is going for
        const k = clamp(skill + 0.05 * difficultyFactor(g), 0, 1.1);
        const botSheet = bot ? SHEET.find((x) => x.id === BOT_SHEET) : undefined;
        const planHalves = botSheet ? botSheet.halves : k > 0.82 ? 7 : k > 0.55 ? 5 : 3;
        const planTwists = bot && BOT_TWIST !== null ? (BOT_TWIST === "1" ? 1 : 0) : k > 0.9 && chance() < 0.5 ? 1 : 0;
        const d: Dive = {
            c,
            a,
            phase: "stand",
            t: 0,
            ring: 0,
            power: 0,
            com: new Vector3(),
            vel: new Vector3(),
            theta: 0,
            tuck: 0,
            tuckOn: false,
            twist: 0,
            twistTarget: 0,
            twistSide: 1,
            ready: false,
            flail: 0,
            looking: false,
            flight: new DiveFlight(a.dims.legLength * 1.05, a.dims.shoulderY - a.dims.legLength * 1.05 + a.dims.armLength, POOL.waterY),
            halfTwists: 0,
            slowed: false,
            entry: null,
            planHalves,
            planTwists,
            // (11 rad/s of it, but the picture is slowed for the opening)
            openErr: bot ? slip() * 5 : noise() * (0.08 + 0.45 * (1 - k) + (!human && planHalves === 7 ? RIVAL_RISKY.spread : 0)) * (1 - 0.4 * trait(c, "nerve")),
            springAt: bot ? 0.84 + slip() / RING_TIME : 0.84 + noise() * 0.16 * (1 - k),
            human: human && !bot,
            takeAt: 0,
            entryAt: 0,
            splashed: false,
            apex: false,
            // AI divers (and the test bot) declare the dive they are going for
            sheet: declare(SHEET.find((x) => x.halves === planHalves) ?? SHEET[1], planTwists),
            showtime: false,
            counted: 0,
        };
        this._dive = d;
        a.setVisible(true);
        a.teleport(new Vector3(TOWER.edgeX - 0.32, TOWER.topY, TOWER.z), Math.PI / 2);
        a.groundY = TOWER.topY;
        a.anim.params.amount = a.anim.params.aux = 0;
        a.play("platformStand", { fade: 0 });
        a.setExpression("determined");
        a.lookAt(null);
        g.hud.custom("judges", null);
        if (c.isPlayer) g.replay.begin([a]);
        g.hud.lowerThird("", this.flag(c), c.name, this.attemptNote(c, this.round));
        // looking up at the platform, then in close at the edge
        g.cam.shot({ position: new Vector3(TOWER.edgeX + 5.5, TOWER.topY - 2.4, 9.5), target: new Vector3(TOWER.edgeX - 0.6, TOWER.topY + 0.7, 0), fov: 0.58 }, true);
        g.cam.shot({ position: new Vector3(TOWER.edgeX + 2.4, TOWER.topY + 0.35, 4.6), target: new Vector3(TOWER.edgeX - 0.35, TOWER.topY + 0.85, 0), fov: 0.6 });
        g.cam.stiffness = 0.9;
        g.cam.targetStiffness = 1.2;
        g.audio.setCrowd(0.12);
        if (d.human) {
            await this.wait(0.6);
            g.hud.hideLowerThird();
            d.sheet = await this._declare(c);
            g.hud.custom("divesheet", null);
            ctl!.loosen();
            if (ctl!.held) this.promptFor(c, ["action"], tr("Release to set, then hold to crouch"));
            await this.until(() => !ctl!.held);
            ctl!.loosen();
            d.ready = true;
        } else await this.wait(1.1);
        this._targetChip(d);
        g.hud.hideLowerThird();
        if (d.human) {
            this.promptFor(c, [tr("hold action")], tr("Crouch, let go at the top of the ring"));
            g.hud.touch(["a"], t("SPRING"));
        }
        await this.until(() => d.phase === "done");
        g.hud.hidePrompt();
        g.hud.touch(null);
        g.hud.hideRing();
        g.hud.custom("divecount", null);
        g.audio.setCrowd(0.35);
        // a practice rep ends on the measured entry: no cards
        if (this.practicing) return 0;
        return this._present(d);
    }

    // ------------------------------------------------------------------ the dive sheet

    /**
     * The pre-round dive sheet: Safe, Balanced or Risky (left / right), a half twist on top, action to
     * declare. The twist toggles on the player's own down key (S / ↓ in a party, where W and ↑ are
     * action keys; ↑ or ↓ solo), the pad's d-pad, or the ½ TWIST touch button. Whatever is selected
     * is declared when the time runs out.
     */
    private async _declare(c: Competitor): Promise<Declared> {
        const g = this.game;
        const ctl = this.take(c);
        const twistable = true;
        // W and ↑ declare as well in a party, so the twist is on down there
        const twistKey = g.party ? "down" : "up";
        let pick = 1;
        let twist = 0;
        const t0 = this.time;
        const draw = (): void => g.hud.custom("divesheet", this._sheetEl(c, pick, twist, twistable, 1 - (this.time - t0) / SHEET_TIME, twistKey));
        draw();
        this.promptFor(c, ["left", "right", twistKey, "action"], t("Pick your dive · {key} adds a half twist · {action} declares it", { key: `{${twistKey}}` }));
        g.hud.touch(["l", "r", "u", "a"], t("DECLARE"));
        let last = -1;
        await this.until(() => {
            const age = this.time - t0;
            let moved = false;
            if (ctl.pressed("left") && pick > 0) {
                pick--;
                moved = true;
            }
            if (ctl.pressed("right") && pick < SHEET.length - 1) {
                pick++;
                moved = true;
            }
            // W and ↑ are also a party player's action key: a press that declares does not twist
            if (ctl.pressed("down") || (ctl.pressed("up") && !ctl.pressed("action"))) {
                twist = twist ? 0 : 1;
                moved = true;
            }
            if (moved) g.audio.blip(0.9 + pick * 0.15);
            const tick = Math.floor(age * 4);
            if (moved || tick !== last) {
                last = tick;
                draw();
            }
            return (age > 0.35 && ctl.pressed("action")) || age > SHEET_TIME;
        });
        g.hud.hidePrompt();
        g.hud.touch(null);
        const out = declare(SHEET[pick], twist);
        g.audio.select();
        const cm = g.commentary;
        if (out.dive.id === "risky") cm.say(cm.pick([t("{name} has gone for the {other}. Bold!", { name: cm.name(c), other: quiet(out.dive.name) }), t("The big one on the sheet: {code}, {dd} degree of difficulty.", { code: out.code, dd: ddText(out.dd) })]), 2);
        else if (out.dive.id === "safe") cm.say(t("{name} plays it safe: {code}.", { name: cm.name(c), code: out.code }), 2);
        else cm.say(t("{code} on the sheet for {name}.", { code: out.code, name: cm.name(c) }), 2);
        return out;
    }

    private _sheetEl(c: Competitor, pick: number, twist: number, twistable: boolean, time: number, twistKey: Cue): HTMLElement {
        const cols = SHEET.map((dv, i) => {
            const decl = declare(dv, twist);
            const pips = Array.from({ length: Math.ceil(dv.halves / 2) }, (_, k) => h("i", { class: `ds-pip${k * 2 + 1 === dv.halves ? " half" : ""}` }));
            return h(
                "div",
                { class: `ds-dive ${dv.id}${i === pick ? " on" : ""}` },
                h("small", {}, dv.label),
                h("b", { class: "ds-code" }, decl.code),
                h("span", { class: "ds-name" }, twist ? t("{dive}, half twist", { dive: dv.name }) : dv.name),
                h("span", { class: "ds-pips" }, ...pips),
                h("span", { class: "ds-dd" }, t("DD"), " ", h("em", {}, ddText(decl.dd)))
            );
        });
        return h(
            "div",
            { class: "dive-sheet" },
            h("div", { class: "ds-head" }, h("span", {}, t("Dive sheet")), h("span", {}, t("{name} · Round {n} of {of}", { name: this.short(c), n: this.round, of: this.rounds }))),
            h("div", { class: "ds-cols" }, ...cols),
            twistable ? h("div", { class: `ds-twist${twist ? " on" : ""}` }, h("span", { class: "box" }), cap(twistKey, this.game.controls(c).channel), t("Add a half twist, +0.2 DD")) : null,
            h("div", { class: "ds-rule" }, t("Turn what you declare. A different dive is marked down.")),
            h("div", { class: "ds-time" }, h("i", { style: { width: `${Math.max(0, Math.min(1, time)) * 100}%` } }))
        );
    }

    /** The declared dive and the somersaults turned so far, on a chip by the scorebug. */
    private _targetChip(d: Dive): void {
        const have = d.counted;
        const want = d.sheet.dive.halves;
        this.game.hud.custom(
            "divecount",
            h(
                "div",
                { class: `dive-count${have === want ? " done" : ""}${have > want ? " over" : ""}${d.showtime ? " showtime" : ""}` },
                h("span", { class: "dc-code" }, d.sheet.code),
                h("span", { class: "dc-dd" }, t("DD {dd}", { dd: ddText(d.sheet.dd + (d.showtime ? Hype.DD : 0)) })),
                h("b", {}, `${soms(have) || "0"} / ${soms(want)}`)
            )
        );
    }

    // ------------------------------------------------------------------ simulation

    protected tick(dt: number): void {
        const d = this._dive;
        if (!d || d.phase === "done") return;
        const g = this.game;
        const ctl = d.c.isPlayer ? g.controls(d.c) : null;
        d.t += dt;
        if (d.phase === "stand") {
            const go = d.human ? d.ready && ctl!.held : d.t > 0.9;
            if (go) {
                d.phase = "spring";
                d.t = 0;
                d.a.play("platformSpring", { fade: 0.12 });
            }
            return;
        }
        if (d.phase === "spring") {
            d.ring = Math.min(1, d.t / RING_TIME);
            const seen = d.human && !ctl!.bot ? d.ring - g.lag / RING_TIME : d.ring;
            d.a.anim.params.amount = Math.min(1, d.ring * 1.25);
            d.a.effort = 0.25 + 0.65 * d.ring;
            const w = (g.hype.window - 1) * 0.06;
            const inWin = seen >= SWEET_LO - w && seen <= SWEET_HI + w;
            if (d.human) g.hud.ring(d.ring, SWEET_LO - w, SWEET_HI + w, t("SPRING"), inWin);
            const release = d.human ? !ctl!.held : d.ring >= d.springAt;
            if (release || d.ring >= 1) {
                // sat in it until the board gave up: off the end, with nothing under the legs
                const off = d.human && !ctl!.bot && !this.practicing && !release;
                d.power = off ? 0.12 : inWin ? 1 : clamp(1 - Math.abs(seen - (SWEET_LO + SWEET_HI) / 2) * 2.4, 0.25, 0.92);
                this._takeOff(d, inWin && !off, off);
            }
            return;
        }
        if (d.phase === "air") {
            this._fly(d, dt, ctl);
            return;
        }
        if (d.phase === "under") {
            // the hands (or feet) are in: the body follows at full speed until the head or hips
            // reach the surface and the water goes up; then it slows under the surface, and is gone
            if (!d.splashed) {
                d.com.addInPlace(d.vel.scale(dt));
                d.a.pivot = d.com;
                if (Math.min(d.a.worldPos("head").y, d.com.y) <= POOL.waterY) this._splashNow(d);
                return;
            }
            d.vel.scaleInPlace(Math.exp(-dt * 6));
            d.com.addInPlace(d.vel.scale(dt));
            d.a.pivot = d.com;
            if (d.t > 0.35) d.a.setVisible(false);
            if (d.t > 0.8) d.phase = "done";
        }
    }

    private _takeOff(d: Dive, perfect: boolean, off = false): void {
        const g = this.game;
        const a = d.a;
        // SHOWTIME at the take-off is worth a quarter of a degree of difficulty
        d.showtime = d.c.isPlayer && g.hype.active;
        if (d.showtime) this._targetChip(d);
        d.phase = "air";
        this.sofa?.lock();
        d.t = 0;
        d.a.groundY = null;
        a.pivotHeight = a.dims.legLength * 1.05;
        d.com.set(TOWER.edgeX - 0.2, TOWER.topY + a.pivotHeight, TOWER.z);
        d.vel.set(1.15 + 0.45 * d.power, 2.6 + 2.6 * d.power, 0);
        d.theta = 0.12;
        a.pivot = d.com;
        a.tumble = d.theta;
        a.anim.params.amount = 0;
        a.play("diveAir", { fade: 0.14 });
        a.setExpression("grit", 0.22, "determined");
        a.squash(0.06);
        g.hud.hideRing();
        if (!d.human) {
            // a diver who misjudged the spring settles for a dive it can still finish
            const tl = this._timeLeft(d);
            const reach = d.theta + OMEGA_OPEN * tl + (OMEGA_TUCK - OMEGA_OPEN) * Math.max(0, tl - 0.42);
            while (d.planHalves > 1 && d.planHalves * Math.PI > reach) d.planHalves -= 2;
        }
        g.audio.whoosh(1.1, 0.4);
        if (d.c.isPlayer) {
            d.takeAt = g.replay.time;
            if (off) {
                a.anim.overlay("flail", "windmill", { mask: "upper", fade: 0.06 });
                a.setExpression("shock", 1, "determined");
                d.flail = 0.75;
                this.mishap("walkedOff", d.c, { cam: "lead", slow: 0.4, hold: 1.4 });
            } else g.replay.mark(perfect ? t("BIG SPRING") : d.power > 0.6 ? t("TAKE-OFF") : t("LOST THE SPRING"), { cam: "close", slow: 0.4, hold: 1.0, core: 0.5 });
            this.stats.bestSpring = Math.max(this.stats.bestSpring ?? 0, d.power);
            if (perfect) {
                g.hud.popup(t("Big spring!"), 50, 72, TONE.great);
                g.hype.add(0.35);
                g.audio.perfect();
            }
            if (d.human) {
                this.promptFor(d.c, [tr("hold action")], d.sheet.twists
                    ? tr("Twist with {left} or {right} while straight · Tuck, release on OPEN")
                    : tr("Hold to tuck · Release on OPEN to finish straight"));
                g.hud.touch(["l", "r", "a"], t("TUCK"));
            }
        }
        // side-on, wide enough for the whole fall, easing down with the diver
        g.cam.follow(
            () => {
                const high = clamp(d.com.y / 9, 0, 1);
                // Lead a fast descent by the follow spring's travel. In slow motion
                // the camera still ticks in real time so the lead shrinks with it.
                const lead = d.vel.y * g.timeScale;
                const entry = 1 - clamp((d.com.y - 1.1) / 2.8, 0, 1);
                return {
                    position: new Vector3(d.com.x + 0.65 + 1.5 * high, Math.max(0.7, d.com.y + 0.11 * lead - 0.9 * high), 4.9 + 0.95 * high),
                    target: new Vector3(d.com.x + 0.32, Math.max(0.48, d.com.y + 0.1 * lead - 0.19), TOWER.z),
                    fov: 0.57 + 0.095 * (1 - high) - 0.1 * entry,
                };
            },
            false,
            9,
            11
        );
    }

    /** Read where the diver would finish if the player opened now. The cue never
     * changes the entry angle. The judges still see the actual contact frame. */
    private _openingCue(d: Dive): void {
        const g = this.game;
        const error = d.flight.opening(d) - d.sheet.dive.halves * Math.PI;
        const center = 0.7;
        const meter = (rad: number) => clamp(center + rad * 0.19, 0.02, 0.97);
        const good = Math.abs(error) < 0.31;
        const label = good ? (d.tuckOn ? t("OPEN!") : t("SET")) : error < 0 ? t("TUCK") : t("LATE");
        g.hud.ring(meter(error), meter(-0.31), meter(0.31), label, good, "", 73);
        if (!d.looking && d.tuckOn && error > -2.5) {
            d.looking = true;
            g.slowMo(0.27, 0.69);
        }
        // The last few degrees pass quickly. A single anticipated cue sits on
        // the leading edge of the window instead of trailing one display frame.
        if (d.tuckOn && error < 0.31) {
            const ahead = Math.max(0, (-0.31 - error) / (OMEGA_TUCK - OMEGA_OPEN));
            g.beat(`open:${d.c.id}:${this.round}:${d.takeAt}`, ahead, (at) => g.audio.open(at));
        }
    }

    /** Remaining time until the diver reaches the water, from the current state. */
    private _timeLeft(d: Dive): number {
        const y = d.com.y - 1.0;
        return (d.vel.y + Math.sqrt(Math.max(0, d.vel.y * d.vel.y + 2 * GRAVITY * y))) / GRAVITY;
    }

    private _fly(d: Dive, dt: number, ctl: ReturnType<typeof this.game.controls> | null): void {
        const g = this.game;
        const a = d.a;
        // ---- decide: tuck or open, twist
        if (d.human) {
            d.tuckOn = d.t > 0.06 && ctl!.held;
            if (d.tuck < 0.3 && (ctl!.pressed("left") || ctl!.pressed("right")) && Math.abs(d.twistTarget - d.twist) < 0.05) {
                d.twistTarget += Math.PI;
                d.twistSide = ctl!.pressed("left") ? 1 : -1;
                d.halfTwists++;
                g.audio.swish(1.3);
                g.replay.mark(d.halfTwists > 1 ? t("TWISTING") : t("HALF TWIST"), { cam: "tele", slow: 0.5, hold: 0.6, core: 0.5 });
            }
        } else {
            // the AI tucks straight away and opens when the rest of the fall, stretched out,
            // brings it round to the dive it planned
            const tl = this._timeLeft(d);
            const coast = OMEGA_OPEN * Math.max(0, tl - 0.05) + ((OMEGA_TUCK - OMEGA_OPEN) * d.tuck) / TUCK_RATE;
            const target = d.planHalves * Math.PI + d.openErr;
            if (ctl?.bot) {
                // the test bot dives like a practised human: it opens on the frame that brings the
                // body round nearest to vertical at the water (it plays the rest of the fall forward)
                const now = d.flight.opening(d);
                d.tuckOn = d.t > 0.1 && tl > 0.3 && now < target && d.flight.opening(d, dt) - target < target - now;
            } else if (d.t > 0.1 && d.theta + coast < target && tl > 0.3) d.tuckOn = true;
            else if (d.tuckOn) d.tuckOn = false;
            // the sheet counts half twists: turn exactly the ones declared (an extra is marked down)
            if (!d.tuckOn && d.tuck < 0.2 && d.halfTwists < d.planTwists && tl > 0.5 && Math.abs(d.twistTarget - d.twist) < 0.05) {
                d.twistTarget += Math.PI;
                d.halfTwists++;
            }
        }
        if (d.flail > 0 && (d.flail -= dt) <= 0) a.anim.overlay("flail", null, { fade: 0.15 });
        const h = d.flight.step(d, dt, d.tuckOn);
        d.com.x += d.vel.x * h;
        if (d.twist < d.twistTarget) {
            const turn = Math.min(d.twistTarget - d.twist, (Math.PI / TWIST_TIME) * h);
            d.twist += turn;
            a.twist += turn * d.twistSide;
        }
        a.tumble = d.theta;
        a.pivot = d.com;
        a.anim.params.amount = d.tuck;
        a.anim.params.aux = d.twistSide * Math.abs(Math.sin(d.twist));
        if (d.human) this._openingCue(d);
        // the target chip counts each half somersault as it comes round past the vertical
        const counted = Math.max(0, Math.floor((d.theta + Math.PI * 0.5) / Math.PI));
        if (counted !== d.counted) {
            d.counted = counted;
            this._targetChip(d);
            if (d.c.isPlayer && counted === d.sheet.dive.halves) g.audio.blip(1.5);
        }
        a.effort = d.tuck;
        if (d.human) g.hud.litKey("action", d.tuckOn, ctl!.channel);

        if (!d.apex && d.vel.y < 0 && d.c.isPlayer) {
            d.apex = true;
            g.replay.mark("", { cam: "tele", slow: 0.55, hold: 0.8, core: 0.5 });
        }
        // ---- the lowest point of the body, from its pose and angle: the entry is judged as it
        // breaks the surface
        const lowest = d.flight.clearance(d.com.y, d.theta, d.tuck);
        if (!d.slowed && lowest < 2.4 && d.vel.y < 0) {
            d.slowed = true;
            g.slowMo(0.35, 0.7);
        }
        if (lowest <= 0) this._enter(d);
    }

    private _enter(d: Dive): void {
        const g = this.game;
        const a = d.a;
        if (d.human) g.hud.hideRing();
        const halves = Math.max(0, Math.round(d.theta / Math.PI));
        const headFirst = halves % 2 === 1;
        let err = Math.abs(d.theta - halves * Math.PI);
        const twistLeft = Math.max(0, d.twistTarget - d.twist);
        err += twistLeft * 0.35;
        const cannonball = d.tuck > 0.45;
        const flat = !cannonball && err > 1.0;
        const rip = !cannonball && err < 0.1 && d.tuck < 0.15 && twistLeft < 0.1;
        d.entry = { somersaults: halves / 2, headFirst, err, tuck: d.tuck, halfTwists: d.halfTwists - (twistLeft > 1.2 ? 1 : 0), twistLeft, rip, flat, cannonball };
        d.phase = "under";
        d.t = 0;
        if (d.c.isPlayer) {
            d.entryAt = g.replay.time;
            // the deciding frame: the body against the vertical as the hands go in
            const off = d.theta - halves * Math.PI;
            const deg = Math.round((Math.abs(off) * 180) / Math.PI);
            const what = cannonball
                ? t("Still tucked at the water: open sooner")
                : twistLeft > 0.1
                  ? t("The twist wasn't finished: start it earlier")
                  : deg <= 3
                    ? t("Straight down the line")
                    : off > 0
                      ? t("Past the vertical: opened late")
                      : t("Short of the vertical: opened early");
            this.decider(d.c, t("{n}° from vertical", { n: deg }), what, rip ? TONE.great : err < 0.35 ? TONE.good : flat || cannonball ? TONE.bad : TONE.warn, 0.6);
        }
        if (flat) {
            a.play("diveFlop", { fade: 0.05 });
            a.setExpression("wince");
        }
        // a flat body or a cannonball hits the water all at once; a straight one pierces it first
        if (flat || cannonball) this._splashNow(d);
        else {
            d.splashed = false;
            const hand = a.worldPos("handL");
            const foot = a.worldPos("footL");
            const tip = hand.y < foot.y ? hand : foot;
            g.fx.rings(new Vector3(tip.x, POOL.waterY, d.com.z), 0.18, 1, 0.35);
        }
        // a low shot on the water for the entry
        g.cam.shot({ position: new Vector3(d.com.x + 2.6, 1.15, 6.2), target: new Vector3(d.com.x, 0.45, 0), fov: 0.6 });
        g.cam.stiffness = 3;
        g.cam.targetStiffness = 4;
        // practice stops as the hands go in: the deciding frame stays up while you choose
        if (this.practicing && d.c.isPlayer) {
            this.repClean = !flat && !cannonball && err < 0.35 && halves === d.sheet.dive.halves && d.entry.halfTwists === d.sheet.twists;
            d.phase = "done";
        }
    }

    /** The water goes up: the splash where the body went in, and the broadcast's entry call. */
    private _splashNow(d: Dive): void {
        const g = this.game;
        const e = d.entry!;
        d.splashed = true;
        d.vel.set(d.vel.x * 0.3, d.vel.y * 0.5, 0);
        const at = new Vector3(d.com.x, POOL.waterY + 0.05, d.com.z);
        g.buzz("splash", d.c, e.flat ? 1.4 : clamp(0.4 + e.err, 0.4, 1));
        const splash = (): void => this._splash(at, e.rip, e.cannonball, e.flat, e.err);
        splash();
        if (e.flat || e.cannonball) g.impact(e.flat ? "heavy" : "medium", { stop: true });
        if (d.c.isPlayer) {
            const offSheet = !e.cannonball && !e.flat && e.somersaults * 2 !== d.sheet.dive.halves;
            const oops = this.practicing ? null : offSheet ? "offSheet" : e.flat ? "smack" : e.cannonball ? "cannonball" : null;
            if (oops) this.mishap(oops, d.c, { slow: 0.22, fx: splash });
            else g.replay.mark(e.rip ? t("RIP ENTRY") : e.err < 0.35 ? t("CLEAN ENTRY") : t("ENTRY"), { cam: "close", slow: 0.22, hold: 1.3, core: 0.9, fx: splash });
        }
    }

    /** The water's reaction to an entry: a rip barely moves it, a smack throws it. Also re-played by the broadcast replay. */
    private _splash(at: Vector3, rip: boolean, cannonball: boolean, flat: boolean, err: number): void {
        const g = this.game;
        if (rip) {
            g.fx.burst("splash", at, 14, 0.12, 0.55);
            g.fx.rings(new Vector3(at.x, 0, at.z), 0.7, 1, 0.8);
            g.audio.splash(0.25);
        } else if (cannonball || flat) {
            g.fx.burst("splash", at, 170, 0.6, 1.7);
            g.fx.burst("spray", at, 60, 0.5, 1.2);
            g.fx.rings(new Vector3(at.x, 0, at.z), 2.4, 3, 1.3);
            g.audio.splash(1);
            if (flat) g.audio.thud(0.9);
        } else {
            const n = Math.round(30 + 110 * clamp(err / 0.8, 0, 1));
            g.fx.burst("splash", at, n, 0.2 + 0.35 * clamp(err / 0.8, 0, 1), 0.9 + 0.6 * clamp(err / 0.8, 0, 1));
            g.fx.rings(new Vector3(at.x, 0, at.z), 1 + 1.2 * clamp(err / 0.8, 0, 1), 2, 1.1);
            g.audio.splash(0.45 + 0.4 * clamp(err / 0.8, 0, 1));
        }
    }

    protected override replayLines = {
        ok: [t("From the top: spring, spin, and the water. Here it is again."), t("The judges got one look. You get a slow one."), t("Watch the hands as it comes round. Lovely, or close to it."), t("Ten metres is a long way to be wrong. Or right. Replay.")],
        foul: [t("That's one for the highlight reel. Not that highlight reel."), t("Let's look at exactly where the plan came apart."), t("The water won that one. Here's how.")],
    };

    protected override async replayAttempt(c: Competitor, v: number): Promise<void> {
        const d = this._dive;
        // from just before the spring to a beat after the water closes over the diver
        await super.replayAttempt(c, v, d && d.entryAt > 0 ? { from: Math.max(0, d.takeAt - 1.0), to: d.entryAt + 1.0, dist: 9, base: "tele", air: true } : {});
    }

    // ------------------------------------------------------------------ results

    private async _present(d: Dive): Promise<number> {
        const g = this.game;
        const e = d.entry!;
        const c = d.c;
        const a = d.a;
        // the sheet sets the degree of difficulty (SHOWTIME adds a quarter); the judges mark what was turned
        const sheet = d.sheet;
        const dd = Math.round((sheet.dd + (d.showtime ? Hype.DD : 0)) * 100) / 100;
        const turned = Math.round(e.somersaults * 2);
        const wrongDive = !e.cannonball && !e.flat && turned !== sheet.dive.halves;
        const wrongTwist = !wrongDive && !e.cannonball && !e.flat && e.halfTwists !== sheet.twists;
        let q = 10 * Math.pow(clamp(1 - e.err / 1.1, 0, 1), 1.1);
        q += (d.power - 0.7) * 1.4;
        if (e.cannonball) q = 1.5 + d.power;
        if (e.flat) q = Math.min(q, 1.5);
        if (e.rip) q = Math.max(q, 9.4);
        if (wrongDive) q = Math.min(q, WRONG_DIVE_CAP);
        else if (wrongTwist) q -= TWIST_DEDUCT;
        const s = this._score(this._judges(clamp(q, 0, 10)), dd);
        // ---- the verdict, while the water settles
        const somName = this._diveName(e);
        const cm = g.commentary;
        if (wrongDive) {
            g.hud.stamp(t("Off the sheet"), { tone: TONE.bad, sub: t("Declared {code}, turned {n}", { code: sheet.code, n: soms(turned) || "0" }), size: "lg" });
            g.audio.aww();
            if (!c.isPlayer) cm.say(cm.pick([t("That's not the dive on the sheet! The judges mark {name} right down.", { name: cm.name(c) }), t("{code} was declared. That was something else. Oh dear.", { code: sheet.code })]), 3);
            if (c.isPlayer) {
                g.hype.add(-0.3);
                this.bump("offSheet");
            }
        } else if (wrongTwist) {
            g.hud.stamp(e.halfTwists > sheet.twists ? t("Undeclared twist") : t("Missed the twist"), { tone: TONE.bad, sub: t("Two off every card"), size: "md" });
            g.audio.aww();
        } else if (e.rip) {
            g.hud.stamp(t("Rip entry"), { tone: TONE.great, sub: t("Not a drop"), size: "xl" });
            g.audio.cheer(1.2, 3);
            this.pool.crowd.cheer(1.2, 0.5);
            if (c.isPlayer) {
                this.bump("rips");
                g.hype.add(0.9);
                g.impact("medium", { flash: true });
            }
        } else if (e.cannonball) {
            g.hud.stamp(t("Cannonball"), { tone: TONE.bad, sub: t("Still tucked"), size: "lg" });
            g.audio.aww();
            if (c.isPlayer) g.hype.add(-0.3);
        } else if (e.flat) {
            g.hud.stamp(t("Smack"), { tone: TONE.bad, sub: t("That stung"), size: "xl" });
            g.audio.aww();
            if (c.isPlayer) g.hype.add(-0.4);
        } else if (q >= 8) {
            g.hud.stamp(t("Clean"), { tone: TONE.good, sub: somName, size: "md" });
            g.audio.cheer(0.8, 2.2);
            this.pool.crowd.cheer(0.8, 0.4);
            if (c.isPlayer) g.hype.add(0.45);
        } else {
            g.hud.stamp(e.err > 0.5 ? t("Over the top") : t("A little splash"), { tone: TONE.paper, sub: somName, size: "md" });
        }
        if (c.isPlayer) {
            this.stats.bestSomersaults = Math.max(this.stats.bestSomersaults ?? 0, e.flat || e.cannonball || wrongDive ? 0 : e.somersaults);
            if (!wrongDive && !wrongTwist && sheet.dive.id === "risky" && q >= 7) this.bump("riskyHit");
            if (e.flat) this.bump("flops");
        }
        await this.wait(0.9);
        // ---- surface, treading water, while the judges hold up their cards
        a.setVisible(true);
        a.pivot = null;
        a.tumble = 0;
        a.twist = 0;
        a.teleport(new Vector3(d.com.x + 0.4, POOL.waterY - a.dims.height * 0.7, TOWER.z), 0.5);
        a.groundY = null;
        a.effort = 0.3;
        a.play("tread", { fade: 0 });
        a.setExpression(e.rip || q >= 8.5 ? "joy" : q >= 6 ? "happy" : e.flat ? "wince" : "sad");
        g.fx.burst("splash", new Vector3(d.com.x + 0.4, 0.05, TOWER.z), 16, 0.2, 0.5);
        g.cam.shot({ position: new Vector3(d.com.x + 4.4, 1.5, 6.8), target: new Vector3(d.com.x + 0.7, -0.35, 0), fov: 0.6 }, true);
        g.cam.stiffness = 0.6;
        this._showJudges(c, `${sheet.code} · ${somName}`, s);
        g.audio.blip(1.2);
        await this.wait(3.2);
        g.hud.custom("judges", null);
        return s.total;
    }

    private _diveName(e: Entry): string {
        const n = e.somersaults;
        const whole = Math.floor(n);
        const turns = [[t("Plain jump"), t("Forward dive")], [t("One somersault"), t("One and a half somersaults")], [t("Two somersaults"), t("Two and a half somersaults")], [t("Three somersaults"), t("Three and a half somersaults")], [t("Four somersaults"), t("Four and a half somersaults")]];
        const name = [t(turns[Math.min(4, whole)][n % 1 ? 1 : 0])];
        if (!e.headFirst && n > 0) name.push(t("feet first"));
        if (e.halfTwists > 0) name.push(e.halfTwists === 1 ? t("half twist") : e.halfTwists === 2 ? t("full twist") : t("{n} twists", { n: e.halfTwists / 2 }));
        return name.join(t(", "));
    }

    private _showJudges(c: Competitor, name: string, s: ReturnType<Diving["_score"]>): void {
        const cards = s.cards.map((v, i) =>
            h("div", { class: `jd-card${i === s.low || i === s.high ? " out" : ""}`, style: { animationDelay: `${0.12 * i}s` } }, h("small", {}, `J${i + 1}`), h("b", {}, v.toFixed(1)))
        );
        const tone = s.total >= 80 ? TONE.great : s.total >= 55 ? TONE.good : TONE.paper;
        const panel = h(
            "div",
            { class: "judges" },
            h("div", { class: "jd-title" }, `${this.short(c)}  ·  ${name}`),
            h("div", { class: "jd-cards" }, ...cards),
            h("div", { class: "jd-total" }, h("span", {}, `${s.raw.toFixed(1)} × ${ddText(s.dd)}`), h("b", {}, s.total.toFixed(2)))
        );
        panel.style.setProperty("--tone", tone);
        this.game.hud.custom("judges", panel);
    }

    protected override _callMark(c: Competitor, v: number): void {
        const cm = this.game.commentary;
        const before = this.best(c);
        const total = (isFinite(before) ? before : 0) + v;
        const at = this.standingAfter(c, total);
        const m = v.toFixed(2);
        if (v >= 85) cm.say(cm.pick([t("{mark}! That's a stunning dive from {name}.", { mark: m, name: cm.name(c) }), t("The judges love it. {mark} for {name}!", { mark: m, name: cm.name(c) })]), 3);
        else if (v < 25) cm.say(cm.pick([t("Oh dear. {mark} for {name}.", { mark: m, name: cm.name(c) }), t("{name} will want that one back.", { name: cm.name(c) })]), 2);
        else if (at === "record" || at === "leads") cm.say(t("{mark}, and {name} goes top on {n}.", { mark: m, name: cm.call(c), n: total.toFixed(2) }), 2);
        else if (at === "extends") cm.say(t("{mark}, and {name} stays top on {n}.", { mark: m, name: cm.call(c), n: total.toFixed(2) }), 2);
        else cm.say(cm.pick([t("{mark} for {name}.", { mark: m, name: cm.name(c) }), t("{name} scores {mark}.", { name: cm.name(c), mark: m })]), 1);
    }

    /** The champion on the deck at the foot of the tower, the field applauding behind. */
    private async _champion(): Promise<void> {
        const g = this.game;
        const order = this.standings();
        const winner = order[0];
        const spot = new Vector3(-26.2, POOL.deckY, -11.6);
        const wa = this.ath(winner);
        wa.setVisible(true);
        wa.teleport(spot, 0.2);
        wa.groundY = POOL.deckY;
        wa.play(winner.appearance.party ?? "celebrateAirplane", { fade: 0.25 });
        wa.setExpression("joy");
        this.field.forEach((c, i) => {
            if (c === winner) return;
            const a = this.ath(c);
            a.lookAt(wa.position.add(new Vector3(0, 1.2, 0)));
            a.play(i % 2 ? "clap" : "idle", { fade: 0.3, time: chance() });
        });
        g.cam.shot({ position: spot.add(new Vector3(4.5, 2.4, 7.5)), target: spot.add(new Vector3(-1, 1.6, 0)), fov: 0.62 }, true);
        g.cam.shot({ position: spot.add(new Vector3(2.4, 1.4, 5.2)), target: spot.add(new Vector3(-0.7, 1.0, 0)), fov: 0.6 });
        g.cam.stiffness = 1.4;
        g.cam.targetStiffness = 2;
        g.audio.cheer(1, 3);
        this.pool.crowd.cheer(1, 0.5);
        this.pool.drawBoard(t("10M PLATFORM"), t("RESULT"), order.map((c) => ({ name: this.short(c), value: this.formatMark(this.best(c)) })));
        g.hud.clearBanners();
        g.hud.hideLeaderboard();
        g.hud.lowerThird("", flagDataUrl(winner.nation, 66, 44), winner.name, t("Champion, {mark} pts", { mark: this.formatMark(this.best(winner)) }));
        await this.wait(2.8);
        g.hud.hideLowerThird();
    }
}
