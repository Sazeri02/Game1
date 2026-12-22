import { hands, slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { CreateBox, Mesh, Vector3 } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import type { Athlete } from "../characters/athlete";
import { flagDataUrl } from "../game/nations";
import type { Competitor } from "../game/types";
import type { ReplayCam } from "../game/replay";
import { hex } from "../world/geo";
import { EVENTS_LAYOUT } from "../world/layout";
import { VAULT, type VaultStand } from "../world/vaultStand";
import { VaultPole, bowOf } from "../world/vaultPole";
import { PALETTE } from "../engine/look";
import { clamp, difficultyFactor, lerp, noise, runStrideLength } from "./base";
import { FieldRunup, type PlantQuality } from "./runup";
import { FieldEvent } from "./fieldBase";
import { TONE } from "../ui/tone";
import { BarCard, VaultStrip, type HeightFlag } from "../ui/vault";
import { trait } from "../game/rivals";
import { strikeToe } from "../anim/locomotion";

/**
 * Pole vault. Three attempts, and before each you name your own height: it has to beat the best you
 * have cleared, and if it stays up it is your mark. So every round is a bet on yourself.
 *
 * The vault is run up on the beat like every other runway, planted on a mark, and then ridden: one
 * tap when the pole is bent double (swing up), one as it snaps straight (fly). What each of those
 * was worth is added up in centimetres, and the bar only asks whether the sum was enough.
 */

/** Run-up length (m) to the take-off mark, and the human's top speed with the pole (m/s). */
const RUNUP = 26;
const RUNUP_TOP = 10.8;
/** Heights you may ask for (m), and the step between them. */
const LOW = 4.6;
const HIGH = 6.6;
const STEP = 0.05;
const PRACTICE_BAR = 5;
/** Seconds to name a height. */
const PICK_TIME = 12;
/** From the plant to the pole standing straight (s), and the two moments on that clock (0..1). */
const RIDE = 1.2;
const INVERT = 0.42;
const FLY = 0.93;
/** The strip runs on a little past the top, where the pole starts to tip over. */
const LAST = 1.1;
/** Half-windows around both moments (s of pole time). */
const WIN = { perfect: 0.034, good: 0.082, outer: 0.24 } as const;
/** How far the hips clear the bar by when the height is exactly enough (m). */
const BELLY = 0.17;
/** A clearance under this only just stays up (m). */
const BRUSH = 0.04;

const snap = (v: number) => Math.round(v / STEP) * STEP;

/** Piecewise-linear lookup in a list of [at, value]. */
function along(keys: readonly (readonly [number, number])[], t: number): number {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
        const [t1, v1] = keys[i];
        if (t > t1) continue;
        const [t0, v0] = keys[i - 1];
        return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
    return keys[keys.length - 1][1];
}
const ease = (x: number) => {
    const k = clamp(x, 0, 1);
    return k * k * (3 - 2 * k);
};

/** The body's rotation about its side axis on the pole, against how far the swing has got. */
const SWING_TURN = [[0, 0.04], [0.12, -0.12], [0.3, -0.42], [0.5, -1.35], [0.68, -2.25], [0.85, -2.92], [1, -Math.PI]] as const;
/** Hands to hips on the pole, as a fraction of a full hang. */
const SWING_REACH = [[0, 0.97], [0.3, 0.95], [0.55, 0.8], [0.75, 0.84], [1, 0.97]] as const;
/** ...and over the bar: upside down, folded across it, and down onto the back. */
const OVER_TURN = [[0, -Math.PI], [0.18, -2.75], [0.45, -1.66], [0.66, -0.72], [0.86, 0.42], [1, 1.45]] as const;

type Grade = PlantQuality | "missed";

interface Vaulter {
    c: Competitor;
    a: Athlete;
    phase: "wait" | "run" | "plant" | "ride" | "back" | "fly" | "land" | "balk" | "done";
    t: number;
    /** The height asked for. */
    bar: number;
    x: number;
    speed: number;
    runup: FieldRunup | null;
    /** Hips above the ground standing, and hips to hands at full stretch (m). */
    hip: number;
    stretch: number;
    toe: number;
    /** Pole length, and the hips' take-off spot for it (the tape is where the toe goes). */
    pole: number;
    spot: number;
    /** 0 carried at the hip .. 1 overhead, ready to plant */
    lift: number;
    /** On the pole: the clock (0 plant .. 1 straight), where it started from, how hard it bends. */
    s: number;
    turn0: number;
    chord0: number;
    bend: number;
    /** When the action button was hit on that clock (NaN: not yet), and how good it was. */
    invertAt: number;
    invert: Grade;
    flyAt: number;
    fly: Grade;
    swing: number;
    swing0: number;
    hips: Vector3;
    /** The flight off the top. */
    from: Vector3;
    peakT: number;
    peak: number;
    pull: number;
    crossed: boolean;
    touched: boolean;
    /** What it all adds up to: the height that would have been cleared (m). */
    worth: number;
    /** The bar came down with them; how fast the pole is coming back the way it went (rad/s), and how fast they bounced off the bed (m/s). */
    tookBar: boolean;
    back: number;
    bounce: number;
    /** What each part cost against a clean one (m), for the coach. */
    cost: { what: string; m: number }[];
    /** rivals: top speed, height in the legs today, timing slop */
    vmax: number;
    power: number;
    slop: [number, number];
    /** test bot: the foot strike it steers onto the tape */
    botBeat: number;
    botSet: boolean;
    lastFoot: number;
    cleared: boolean;
}

export class PoleVault extends FieldEvent {
    private _vault: Vaulter | null = null;
    /** True while a player is naming a height (the test harness waits on it). */
    public naming = false;
    /** The heights the test bot asks for. */
    public botPlan = [5.6, 5.9, 6.1];
    private _runup: FieldRunup | null = null;
    private readonly _pole: VaultPole;
    private readonly _tape: Mesh;
    private readonly _stand: VaultStand;
    private _strip: VaultStrip | null = null;
    /** The pole once nobody is holding it: its two ends, falling. */
    private _loose: { foot: Vector3; top: Vector3; w: number; pinned: boolean; down: boolean } | null = null;
    private readonly _asked = new Map<string, number>();
    private _view: Vector3 | null = null;
    protected override liveDrill = { title: "PLANT, INVERT, FLY", coach: "The whole vault, with a friendly bar. We stop over the top and measure the gap." };
    protected override foulWord = "Missed";
    protected override replayLines = {
        ok: ["Watch the pole load up. All that energy has to go somewhere.", "Upside down and enjoying it. One more time.", "Over the top, and look at the hips clear it.", "Nothing underneath but air. Here it is again."],
        foul: ["The bar disagreed. Let's see where the height went.", "So close to flying. Here's what it cost.", "Down it comes. In slow motion, it's almost graceful.", "The pole did its half."],
    };

    constructor(...args: ConstructorParameters<typeof FieldEvent>) {
        super(...args);
        const scene = this.game.scene;
        this._stand = this.game.stadium.vault;
        this._pole = new VaultPole(scene);
        for (const p of this._pole.parts) this.game.renderer.addShadowCaster(p);
        // the take-off mark: butter tape across the runway, moved for every height
        this._tape = CreateBox("vaultTape", { width: 0.09, height: 0.012, depth: 1.18 }, scene);
        this._tape.material = toonMaterial(scene, "vaultTapeMat", { color: hex(PALETTE.butter) });
        this._tape.receiveShadows = true;
        this._tape.setEnabled(false);
    }

    protected setup(): void {
        this.placeBench();
        this._stand.raise(5, true);
        for (const s of this.game.stadium.screens) this.game.stadium.drawScreen(s, "POLE VAULT", "FINAL", this.info.color);
        this.game.stadium.crowd.excitement = 0.3;
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(EVENTS_LAYOUT.poleVault.boxX - 17 + (i % 4) * 1.1, 0, VAULT.z - 2.6 - Math.floor(i / 4) * 1.15), heading: 0.3 };
    }

    protected override returnToBench(c: Competitor): void {
        super.returnToBench(c);
        const a = this.ath(c);
        a.groundY = 0;
        a.hold = null;
    }

    public dispose(): void {
        for (const p of this._pole.parts) this.game.renderer.removeShadowCaster(p);
        this._pole.dispose();
        this._tape.dispose();
        this._runup?.dispose();
        this._stand.reset();
        for (const c of this.field) {
            const a = this.ath(c);
            a.hold = null;
            a.pivot = null;
            a.tumble = 0;
            a.twist = 0;
            a.groundY = 0;
            a.anim.overlay("carry", null, { fade: 0 });
        }
        this.disposeField();
        this.game.hud.speedlines(0);
    }

    // ------------------------------------------------------------------ heights

    /** Equal heights go to whoever knocked fewer bars down getting there. */
    protected override countback(c: Competitor): number {
        return (this.marks.get(c.id) ?? []).filter((v) => !isFinite(v)).length;
    }

    protected override bustCall(name: string): string {
        return `The bar comes down for ${name}.`;
    }

    protected override foulCalls(name: string): string[] {
        return [`Down it comes! No height there for ${name}.`, `${name} takes the bar with them.`, `That's a miss for ${name}.`];
    }

    /** What a rival has in the legs on an ordinary day (m). */
    private _potential(c: Competitor): number {
        return 5.24 + 0.8 * c.skill + 0.11 * difficultyFactor(this.game);
    }

    private _lead(but?: Competitor): number {
        const all = this.field.filter((o) => o !== but).map((o) => this.best(o)).filter((x) => isFinite(x));
        return all.length ? Math.max(...all) : NaN;
    }

    /** A rival names a height: something safe first, then up, and in the last round whatever wins it. */
    private _rivalBar(c: Competitor): number {
        const p = this._potential(c);
        const best = this.best(c);
        const lead = this._lead(c);
        let bar: number;
        if (!isFinite(best)) bar = p - (this.round === 1 ? 0.24 : 0.2);
        else bar = Math.max(best + STEP, p - (this.round === 2 ? 0.08 : 0.02));
        // the last round is for winning: up to a decimetre more than they usually have
        if (this.round === this.rounds && isFinite(lead) && lead >= (isFinite(best) ? best : 0) && lead + STEP < p + 0.11) bar = Math.max(bar, lead + STEP);
        return clamp(snap(bar + noise() * 0.03), isFinite(best) ? best + STEP : LOW, HIGH);
    }

    /** What a rival gets out of one attempt (m). */
    private _rivalWorth(c: Competitor): number {
        const nerve = trait(c, "nerve");
        const slip = chance() < (0.07 + 0.08 * (1 - c.skill)) * (1 - 0.5 * nerve) ? 0.22 + chance() * 0.3 : 0;
        return this._potential(c) + noise() * 0.17 * (1 - 0.35 * nerve) - slip;
    }

    protected override sofaAsks = false;

    protected simulate(c: Competitor): number {
        const bar = this._rivalBar(c);
        this._asked.set(c.id, bar);
        return this._rivalWorth(c) >= bar ? bar : NaN;
    }

    /** The heights worth knowing about when you name yours. */
    private _flags(c: Competitor): HeightFlag[] {
        const flags: HeightFlag[] = [];
        const rec = this.game.save.record(this.info.id).value;
        const lead = this._lead(c);
        const mine = this.best(c);
        const pb = this.game.party ? undefined : this.game.save.data.personalBests[this.info.id];
        if (isFinite(rec)) flags.push({ label: `Record ${rec.toFixed(2)}`, at: rec, tone: PALETTE.butter });
        if (isFinite(lead)) flags.push({ label: `Leader ${lead.toFixed(2)}`, at: lead, tone: "#ff8a6e" });
        if (isFinite(mine)) flags.push({ label: `Cleared ${mine.toFixed(2)}`, at: mine, tone: "#49c2b4" });
        else if (pb !== undefined && isFinite(pb)) flags.push({ label: `Your best ${pb.toFixed(2)}`, at: pb, tone: "#49c2b4" });
        return flags;
    }

    private _stake(c: Competitor, v: number): [string, string] {
        const rec = this.game.save.record(this.info.id).value;
        const lead = this._lead(c);
        const mine = this.best(c);
        // the save's record only moves when the event ends: someone may have gone past it already
        if (isFinite(rec) && v > Math.max(rec, isFinite(lead) ? lead : 0, isFinite(mine) ? mine : 0) + 1e-6) return ["A new game record", TONE.great];
        if (isFinite(mine) && (!isFinite(lead) || mine > lead + 1e-6)) return ["Extends your lead", TONE.good];
        if (isFinite(lead) && v > lead + 1e-6) return ["Takes the lead", TONE.great];
        if (isFinite(lead) && v > lead - 1e-6) return ["Level with the leader", TONE.info];
        return isFinite(mine) ? ["An improvement", TONE.good] : ["Gets you on the board", TONE.paper];
    }

    /** The human names a height; the bar outside goes where they point. */
    private async _name(c: Competitor): Promise<number> {
        const g = this.game;
        const mine = this.best(c);
        const min = isFinite(mine) ? snap(mine + STEP) : LOW;
        const pb = g.save.pbs(c.playerIndex ?? 1)[this.info.id];
        const lead = this._lead(c);
        const tried = this._asked.get(c.id);
        // a sensible place to start pointing: near your usual, or the height you just missed
        let v = isFinite(mine) ? mine + 0.2 : (tried ?? (pb !== undefined && isFinite(pb) ? pb - 0.3 : 5.3));
        if (this.round === this.rounds && isFinite(lead) && lead >= (isFinite(mine) ? mine : 0) && lead + STEP - v < 0.35) v = Math.max(v, lead + STEP);
        v = clamp(snap(v), min, HIGH);
        const ctl = this.take(c);
        let set = false;
        const move = (d: number) => {
            const to = clamp(snap(v + d * STEP), min, HIGH);
            if (Math.abs(to - v) < 1e-6) return;
            v = to;
            g.audio.blip(0.7 + (v - LOW) * 0.45);
            show();
        };
        const party = g.party ? (c.playerIndex ?? 1) : undefined;
        const card = new BarCard(`${party ? `P${party} · ` : ""}Name your height`, `Attempt ${this.round} of ${this.rounds}`, LOW, HIGH, this._flags(c), { less: () => move(-1), more: () => move(1), set: () => (set = true) }, party ? { player: party } : {});
        const show = () => {
            card.set(v, ...this._stake(c, v), min, HIGH);
            this._stand.raise(v);
        };
        show();
        g.cam.shot({ position: new Vector3(VAULT.barX - 9.6, 1.5, VAULT.z + 7.2), target: new Vector3(VAULT.barX - 0.7, 3.15, VAULT.z), fov: 0.82 }, true);
        g.hud.clearBanners();
        g.hud.custom("bar", card.el);
        this.naming = true;
        g.hud.hidePrompt();
        g.hud.touch(["l", "r", "a"], "SET");
        const cm = g.commentary;
        cm.say(cm.pick(["How high? It's their call.", "Name the height, then go and get it.", "A little chat with the officials. How brave are we feeling?"]), 2, 2.4, "babs");
        const t0 = this.time;
        let held = 0;
        const plan = (this.botPlan[this.round - 1] ?? 6.1) - 9 * hands.slop;
        await this.until(() => {
            const age = this.time - t0;
            card.setTime(1 - age / PICK_TIME);
            if (ctl.bot) {
                const to = clamp(snap(plan), min, HIGH);
                if (Math.abs(to - v) > 1e-6 && age > 0.5) move(Math.sign(to - v));
                return age > 1.6 && Math.abs(to - v) < 1e-6;
            }
            const dir = ctl.down("right") ? 1 : ctl.down("left") ? -1 : 0;
            if (ctl.pressed("right")) move(1);
            else if (ctl.pressed("left")) move(-1);
            // held: it walks
            held = dir ? held + g.realDt : 0;
            if (held > 0.34) {
                held -= 0.085;
                move(dir);
            }
            if (age > 0.35 && (ctl.pressed("action") || (!g.party && g.input.pressed("confirm")))) set = true;
            return set || age > PICK_TIME;
        });
        this.naming = false;
        g.hud.custom("bar", null);
        g.hud.touch(null);
        g.audio.select();
        this._stand.raise(v);
        return v;
    }

    // ------------------------------------------------------------------ the attempt

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(VAULT.boxX - 7, 3.6, VAULT.z + 11), target: new Vector3(VAULT.barX - 1, 2.9, VAULT.z), fov: 0.85 }, true);
        g.hud.badge(this.info, this.goes("Final, three attempts", "Final, one attempt"));
        await this.showIntro();
        await this.runRounds();
        g.hud.hidePrompt();
        this._pole.setEnabled(false);
        this._tape.setEnabled(false);
        await this.wait(0.8);
        await this.celebrateWinner("celebrateJump", "POLE VAULT RESULTS");
        this.finishField();
    }

    protected async attempt(c: Competitor, showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        this._vault = null;
        this._loose = null;
        this._pole.setEnabled(false);
        a.pivot = null;
        a.groundY = 0;
        g.input.resetMash();
        g.input.consumeMash();
        this._runup?.dispose();
        this._runup = null;

        const human = c.isPlayer;
        const bar = this.practicing ? PRACTICE_BAR : human ? await this._name(c) : this._rivalBar(c);
        this._asked.set(c.id, bar);
        this._stand.raise(bar);
        // the height is named: now the sofa can say what it thinks of it
        if (!this.practicing) this.sofa?.ask(c, { title: `${human ? `Player ${c.playerIndex}` : this.short(c)} · ${bar.toFixed(2)} m`, low: "Knocks it", high: "Clears it" }, () => true, human);

        // a higher bar wants a longer pole and a higher grip, and the mark goes back with it
        const hip = a.dims.legLength * 1.05;
        const stretch = a.dims.shoulderY + a.dims.armLength - hip;
        const pole = clamp(bar - 1.06, 3.55, 5.1);
        const reach = hip + stretch;
        const spot = VAULT.boxX - Math.sqrt(pole * pole - reach * reach) - 0.05;
        const toe = strikeToe(a.dims.legLength);
        const startX = spot - RUNUP;
        a.teleport(new Vector3(startX, 0, VAULT.z), Math.PI / 2);
        a.play("ready", { fade: 0 });
        a.anim.overlay("carry", "vaultCarry", { mask: "upper", fade: 0 });
        a.setExpression("determined");
        this._tape.position.set(spot + toe, 0.02, VAULT.z);
        this._tape.setEnabled(true);
        this._pole.setEnabled(true);

        const v: Vaulter = {
            c, a, phase: "wait", t: 0, bar, x: startX, speed: 0, runup: null, hip, stretch, toe, pole, spot, lift: 0,
            s: 0, turn0: 0, chord0: 1, bend: 0.28, invertAt: NaN, invert: "missed", flyAt: NaN, fly: "missed", swing: 0, swing0: 0,
            hips: new Vector3(startX, hip, VAULT.z), from: new Vector3(), peakT: 0.4, peak: 0, pull: 9.81, crossed: false, touched: false, tookBar: false, back: 0, bounce: 0,
            worth: 0, cost: [], vmax: 9.0 + 0.95 * c.skill, power: human ? 0 : this._rivalWorth(c), slop: [noise() * 0.05, noise() * 0.04], botBeat: 0, botSet: false, lastFoot: 0, cleared: false,
        };
        this._vault = v;
        this._carry(v);
        const note = this.attemptNote(c, this.round);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.practicing ? note : `${bar.toFixed(2)} m · ${note}`);
        this._view = null;
        g.cam.follow((dt) => this._shot(v, dt), true, 5, 7);
        this.replayExtra = { frame: this._replayFrame(v), last: 7.2, tail: 0.9 };
        if (human) {
            const ru = (this._runup = v.runup = new FieldRunup(g, a, RUNUP_TOP, this.take(c)));
            ru.onMicro = (n, grade) => {
                const ok = grade === "perfect" || grade === "good";
                g.hud.popup(ok ? `Step ${n}` : grade === "early" ? "Short step" : "Long step", 50, 66, ok ? TONE.good : TONE.warn);
                g.audio.blip(0.9 + n * 0.15);
            };
            this.promptFor(c, ["left", "right"], "Tap on the beat down the runway");
            g.hud.touch(["l", "r", "a"], "PLANT");
            await this.until(() => ru.wantsStart());
            ru.begin();
            g.replay.begin([a], [...this._pole.parts, this._stand.bar, this._stand.pegs]);
        } else {
            await this.wait(showcase ? 1.4 : 1);
        }
        g.hud.hideLowerThird();
        v.phase = "run";
        v.t = 0;
        await this.until(() => v.phase === "done");
        g.hud.hidePrompt();
        g.hud.touch(null);
        g.hud.custom("vault", null);
        this._strip = null;
        this._runup?.dispose();
        this._runup = null;
        a.anim.overlay("carry", null, { fade: 0.1 });
        return v.cleared ? v.bar : NaN;
    }

    // ------------------------------------------------------------------ cameras

    private _shot(v: Vaulter, dt: number): { position: Vector3; target: Vector3; fov: number } {
        const z = VAULT.z;
        const h = v.hips;
        const want = { position: new Vector3(), target: new Vector3(), fov: 0.75 };
        if (v.phase === "fly") {
            // up at the bar, from the runway side: the near upright stays out of the way
            const up = clamp(v.t / Math.max(0.1, v.peakT), 0, 1);
            const y = v.crossed ? lerp(v.bar, h.y, 0.75) : lerp(h.y, v.bar, 0.55);
            want.position.set(VAULT.barX - 4.2 + 0.7 * up, Math.max(1.9, y * 0.72 + 0.4), z + 7.6 - 1.2 * up);
            want.target.set(lerp(h.x, VAULT.barX, 0.5), y, z);
            want.fov = 0.62;
        } else if (v.phase === "land" || v.phase === "done") {
            // from beyond the upright, looking back across the bed
            want.position.set(h.x + 2.4, 2.35, z + 6.4);
            want.target.set(h.x - 0.75, 2.05, z);
            want.fov = 0.6;
        } else if (v.phase === "back") {
            // the whole of it in one picture, from the top of the swing to the runway
            want.position.set(VAULT.boxX - 1.4, 2.1, z + 8.8);
            want.target.set(VAULT.boxX - 1.7, 0.45 + 0.62 * h.y, z);
            want.fov = 0.72;
        } else if (v.phase === "balk" && v.bounce) {
            const s = this._matShot(v.x);
            want.position.copyFrom(s.position);
            want.target.copyFrom(s.target);
            want.fov = s.fov;
        } else if (v.phase === "ride") {
            const k = clamp(v.s, 0, 1);
            want.position.set(VAULT.boxX - 5.2 + 0.9 * k, 1.5 + 1.7 * k, z + 8.2 - 0.6 * k);
            want.target.set(lerp(h.x, VAULT.barX, 0.36), 2 + 2.35 * k, z);
            want.fov = 0.76;
        } else {
            const near = ease(1 - (v.spot - v.x) / 9);
            const drive = clamp(v.speed / 10, 0, 1);
            want.position.set(v.x + 2.2 + 2.1 * drive - 1.6 * near, 1.35 + 0.35 * drive + 0.2 * near, z + 5.4 + 1.3 * drive + 1.9 * near);
            want.target.set(v.x + 1.15 + 1.15 * drive + 0.7 * near, 1.3 + 0.15 * drive + 0.6 * near, z);
            want.fov = 0.72 + 0.06 * near;
        }
        // one running shot: the stages lean into each other instead of cutting
        if (!this._view) this._view = want.target.clone();
        else Vector3.LerpToRef(this._view, want.target, 1 - Math.exp(-dt * 9), this._view);
        return want;
    }

    /** From behind the runner's shoulder, with the front of the bed filling the far side. */
    private _matShot(x: number): { position: Vector3; target: Vector3; fov: number } {
        return { position: new Vector3(x - 3.2, 1.9, VAULT.z + 3.3), target: new Vector3(x + 0.35, 1.05, VAULT.z), fov: 0.66 };
    }

    /** The replay's own angles: beside the pole, under the bar, and from behind the bed. */
    private _replayFrame(v: Vaulter): (mode: ReplayCam) => { position: Vector3; target: Vector3; fov: number } | null {
        const root = v.a.root;
        const hip = v.hip;
        return (mode) => {
            const p = root.position.add(new Vector3(0, hip, 0).applyRotationQuaternion(root.rotationQuaternion!));
            if (p.x < VAULT.boxX - 6.4) return null;
            if (v.bounce) return this._matShot(p.x);
            if (v.back) return { position: new Vector3(VAULT.boxX - 1.4, 2.1, VAULT.z + 8.8), target: new Vector3(VAULT.boxX - 1.7, 0.45 + 0.62 * p.y, VAULT.z), fov: 0.72 };
            if (mode === "lead") return { position: new Vector3(VAULT.barX + 8.6, 4.4, VAULT.z + 3.4), target: new Vector3(lerp(p.x, VAULT.barX, 0.5), clamp(p.y, 2.2, 7.5) - 0.3, VAULT.z), fov: 0.6 };
            if (mode === "close") return { position: new Vector3(p.x - 2.3, Math.max(0.9, p.y - 0.5), VAULT.z + 5.4), target: new Vector3(p.x + 0.35, p.y + 0.05, VAULT.z), fov: 0.62 };
            const k = clamp((p.y - 1) / 4.5, 0, 1);
            return { position: new Vector3(VAULT.boxX - 5.2, 1.5 + 1.8 * k, VAULT.z + 10.5), target: new Vector3(lerp(p.x, VAULT.barX, 0.45), 2 + 2.5 * k, VAULT.z), fov: 0.72 };
        };
    }

    // ------------------------------------------------------------------ simulation

    protected tick(dt: number): void {
        const v = this._vault;
        this._stand.update(dt);
        if (this._loose) this._drop(dt);
        if (!v) return;
        v.t += dt;
        switch (v.phase) {
            case "wait":
                this._carry(v);
                break;
            case "run":
                this._run(v, dt);
                break;
            case "plant": {
                // in the air with the pole up, until its tip finds the back of the box
                v.x += v.speed * dt;
                v.lift = Math.min(1, v.lift + dt * 9);
                v.a.position.x = v.x;
                v.a.position.y = 0.1 * ease(v.t / 0.12);
                this._carry(v);
                if (v.x >= v.spot) this._catch(v);
                break;
            }
            case "ride":
                this._ride(v, dt);
                break;
            case "fly":
                this._over(v, dt);
                break;
            case "land":
                this._bed(v);
                break;
            case "back":
                this._backDown(v, dt);
                break;
            case "balk": {
                if (v.bounce) {
                    // into the front of the bed at a sprint: it gives, and gives back
                    if (v.bounce > 0) {
                        v.x += v.bounce * dt;
                        if (v.x >= VAULT.bedFrom - 0.2) this._meetMat(v);
                    } else {
                        v.x += v.bounce * dt;
                        v.bounce *= Math.exp(-dt * 4.2);
                    }
                } else {
                    v.speed *= Math.exp(-dt * 3.2);
                    v.x = Math.min(VAULT.boxX - 0.2, v.x + v.speed * dt);
                }
                v.a.position.x = v.x;
                if (v.t > (v.bounce ? 3 : 2.2)) v.phase = "done";
                break;
            }
        }
    }

    /** The pole in the hands on the run: high at first, lowered to the box, then punched overhead. */
    private _carry(v: Vaulter): void {
        const a = v.a;
        const left = v.spot - v.x;
        if (v.phase !== "plant") v.lift = ease((2.7 - left) / 2.6);
        const up = v.lift;
        const bob = v.phase === "run" ? 0.018 * Math.sin(a.anim.params.phase * Math.PI * 4) : 0;
        const y = a.position.y;
        const top = new Vector3(a.position.x + lerp(-0.13, 0.05, up), y + lerp(v.hip + 0.05, v.hip + v.stretch * 0.97, up) + bob, VAULT.z + lerp(0.24, 0.03, up));
        // from almost upright on the first strides to level by the last few
        const rise = lerp(0.06, 1.02, ease((left - 3.5) / 17));
        const aim = new Vector3(VAULT.boxX - top.x, 0.03 - top.y, VAULT.z - top.z).normalize();
        const dir = new Vector3(Math.cos(rise), Math.sin(rise), 0);
        Vector3.LerpToRef(dir, aim, ease((5 - left) / 4.4), dir);
        dir.normalize();
        const foot = top.add(dir.scale(v.pole));
        foot.y = Math.max(0.03, foot.y);
        const back = top.subtract(dir.scale(0.1));
        this._pole.shape(foot, back);
        a.hold = { R: top, L: top.add(dir.scale(0.31)), weight: 1 };
        v.hips.set(a.position.x, y + v.hip, VAULT.z);
    }

    private _run(v: Vaulter, dt: number): void {
        const g = this.game;
        const a = v.a;
        const isP = v.c.isPlayer;
        const left = v.spot - v.x;
        if (isP) {
            v.speed = v.runup!.update(dt);
            g.hud.speedlines((v.speed - 8.4) / 3);
            this._markFinder(v, left, dt);
            const ctl = g.controls(v.c);
            if (left < 9) this.promptFor(v.c, ["action"], left > 0.3 ? `Plant on the beat at the tape, ${left.toFixed(1)} m` : "PLANT!");
            if (!ctl.bot && ctl.pressed("action")) return this._plant(v, left);
            if (ctl.bot && this._botPlants(v, dt, left)) return this._plant(v, left);
            if (left < -1.15) return this._balk(v, "ran through without planting");
        } else {
            v.speed = v.vmax * (1 - Math.exp(-v.t / 1.05));
            const len = runStrideLength(v.speed);
            a.anim.params.strideDistance = len;
            a.anim.params.drive = 0;
            a.anim.params.wobble = 0;
            a.anim.params.phase += (v.speed * dt) / len;
            a.play("run", { fade: 0.2 });
            const foot = Math.floor(a.anim.params.phase * 2);
            if (foot !== v.lastFoot) {
                v.lastFoot = foot;
                g.audio.step(0.5);
            }
            if (left <= v.speed * dt) {
                v.x = v.spot;
                return this._plant(v, 0);
            }
        }
        v.x += v.speed * dt;
        a.position.x = v.x;
        a.anim.params.speed = clamp(v.speed / 10.5, 0, 1);
        this._carry(v);
    }

    /** Inside the last three strides the ribbon shows where the take-off foot will land against the tape. */
    private _markFinder(v: Vaulter, left: number, dt: number): void {
        const ru = v.runup!;
        const st = ru.stride;
        const stride = v.speed / Math.max(0.1, st.cadence);
        if (!ru.micro && left > -0.2 && left < stride * 3.5 && st.speed > 4) {
            ru.micro = true;
            ru.ribbon.gauge("board", "Tape", [
                [0.565, 0.655, "ok"],
                [0.655, 0.745, "sweet"],
                [0.745, 0.835, "ok"],
                [0.95, 1, "danger"],
            ]);
        }
        if (!ru.micro) return;
        let best = Infinity;
        for (let k = 0; k < 5; k++) {
            const off = left - v.speed * (dt + (st.nextBeat() + k - st.steps) / st.cadence);
            if (Math.abs(off) < Math.abs(best)) best = off;
        }
        ru.ribbon.setGauge("board", 0.7 - best * 0.3, Math.abs(best) < 0.15 ? "sweet" : best < -0.8 ? "danger" : "");
    }

    /** Test bot: steers a foot strike onto the tape with small shifts of the last taps, as in the long jump. */
    private _botPlants(v: Vaulter, dt: number, left: number): boolean {
        const st = v.runup!.stride;
        if (v.runup!.micro && !v.botSet) {
            let k = 0;
            let miss = Infinity;
            let off = 0;
            for (let i = 0; i < 5; i++) {
                const o = left - (v.speed * (st.nextBeat() + i - st.steps)) / st.cadence;
                if (Math.abs(o) < miss) {
                    miss = Math.abs(o);
                    k = i;
                    off = o;
                }
            }
            v.botBeat = st.nextBeat() + k;
            st.botAim = k > 0 ? clamp(off / v.speed / (0.9 * k), -0.06, 0.06) : 0;
            st.focus = true;
            // the next strike is the one: committed (its own tap would otherwise move the target on)
            v.botSet = k === 0;
        }
        return (v.botBeat > 0 && st.steps >= v.botBeat - (st.cadence * dt) / 2 + slipAt(`plant:${this.round}`, 0.7) * st.cadence) || left < -0.5;
    }

    private _plant(v: Vaulter, left: number): void {
        const g = this.game;
        const isP = v.c.isPlayer;
        const a = v.a;
        if (left > 2.4) return this._balk(v, `planted ${left.toFixed(1)} m short of the tape`);
        const beat = v.runup?.judge();
        v.runup?.ribbon.hideGauge("board");
        v.runup?.dispose();
        const spd = v.speed;
        if (isP) {
            const off = Math.abs(left);
            const under = left < 0;
            const w = g.hype.window;
            const q = beat!.quality;
            const run = (spd - 9.4) * 0.42;
            const plant = q === "perfect" ? 0.1 : q === "good" ? 0 : -0.2;
            const mark = off <= 0.15 * w ? 0.06 : off <= 0.45 * w ? 0 : -Math.min(0.75, (off - 0.45 * w) * 0.62);
            v.worth = 5.86 + run + plant + mark;
            v.cost.push({ what: spd < 8.6 ? "a slow run-up" : "speed on the runway", m: Math.max(0, -run) }, { what: "a flat-footed plant", m: Math.max(0, -plant) }, { what: under ? "planting too late, under the bar" : "planting too early, short of the tape", m: Math.max(0, -mark) });
            const line = { perfect: "On the beat!", good: "Solid plant", off: "Flat-footed" }[q];
            const spot = off <= 0.15 * w ? "ON THE TAPE" : `${Math.round(off * 100)} cm ${under ? "past" : "short"}`;
            g.hud.popup(`${line} ${spot}`, 50, 66, q === "off" || mark < 0 ? TONE.warn : q === "perfect" ? TONE.great : TONE.good);
            if (q === "perfect") {
                g.audio.perfect();
                this.credit(v.c, 0.5);
            }
            if (off <= 0.15 * w) this.credit(v.c, 0.5, "perfectPlants");
            this.verdict = "";
            g.impact("medium");
            g.replay.mark(q === "perfect" ? "ON THE BEAT" : q === "off" ? "FLAT-FOOTED" : "PLANT", { cam: "tele", slow: 0.4 });
            this._strip = new VaultStrip([
                { label: "Invert", at: INVERT / LAST, good: (WIN.good * w) / RIDE / LAST, perfect: (WIN.perfect * w) / RIDE / LAST },
                { label: "Fly", at: FLY / LAST, good: (WIN.good * w) / RIDE / LAST, perfect: (WIN.perfect * w) / RIDE / LAST },
            ]);
            g.hud.custom("vault", this._strip.el);
            this.promptFor(v.c, ["action"], "Pole bent double: swing up!");
            g.hud.touch(["a"], "INVERT");
            g.hud.speedlines(0);
        } else v.worth = v.power;
        a.anim.params.side = 1;
        a.anim.params.amount = 0;
        a.play("vaultSwing", { fade: 0.13 });
        a.anim.overlay("carry", null, { fade: 0.08 });
        g.buzz("plant", v.c);
        g.audio.thud(0.55);
        g.audio.whoosh(0.7, 0.35);
        g.fx.burst("dust", new Vector3(v.x + v.toe, 0.05, VAULT.z), 5, 0.15, 0.7);
        v.phase = "plant";
        v.t = 0;
        if (v.x >= v.spot) this._catch(v);
    }

    /** The tip is in the box: from here the pole has the athlete. */
    private _catch(v: Vaulter): void {
        const g = this.game;
        const hand = this._pole.point(1);
        const dx = VAULT.boxX - hand.x;
        const dy = hand.y - 0.03;
        v.turn0 = Math.atan2(dy, dx);
        v.chord0 = clamp(Math.hypot(dx, dy) / (v.pole + 0.1), 0.72, 1);
        v.bend = clamp(0.17 + 0.013 * v.speed, 0.2, 0.31);
        v.phase = "ride";
        v.s = 0;
        v.t = 0;
        g.audio.poleBend(RIDE * INVERT);
        if (v.c.isPlayer) g.setTimeScale(0.52);
        this._hang(v);
    }

    /** Where the pole and the body are on the ride, from the clock alone. */
    private _hang(v: Vaulter): void {
        const a = v.a;
        const s = v.s;
        const len = v.pole + 0.1;
        const load = s < INVERT ? Math.sin((Math.PI / 2) * (s / INVERT)) : Math.max(0, Math.cos((Math.PI / 2) * ((s - INVERT) / (0.98 - INVERT))));
        const chord = len * (1 - v.bend * load + (v.chord0 - 1) * (1 - ease(s / 0.3)));
        // a vault with nothing in it never gets the pole to vertical
        const full = Math.PI / 2 - clamp((v.bar - v.worth - 0.5) * 0.35, 0, 0.3);
        const go = Math.min(s, 1);
        const turn = v.turn0 + (full - v.turn0) * (0.55 * go + 0.45 * go * go * (3 - 2 * go)) + Math.max(0, s - 1) * 0.6;
        const top = new Vector3(VAULT.boxX - Math.cos(turn) * chord, 0.03 + Math.sin(turn) * chord, VAULT.z);
        // it bows forward and away from the grandstand, clear of the body
        const bow = bowOf(len, chord);
        this._pole.shape(new Vector3(VAULT.boxX, 0.03, VAULT.z), top, new Vector3(Math.sin(turn) * 0.84 * bow, Math.cos(turn) * 0.84 * bow, -0.54 * bow));
        const hand = this._pole.point(1 - 0.1 / len);
        const under = this._pole.point(1 - 0.37 / len);
        const lean = along(SWING_TURN, v.swing);
        const r = v.stretch * along(SWING_REACH, v.swing);
        v.hips.set(hand.x - Math.sin(lean) * r, hand.y - Math.cos(lean) * r, VAULT.z + 0.07);
        a.pivot = v.hips;
        a.pivotHeight = v.hip;
        a.tumble = lean;
        a.twist = Math.PI * 0.35 * ease((s - 0.86) / 0.2);
        a.anim.params.amount = v.swing;
        a.hold = { R: hand, L: under, weight: 1 };
    }

    private _ride(v: Vaulter, dt: number): void {
        const g = this.game;
        const isP = v.c.isPlayer;
        const ctl = isP ? g.controls(v.c) : null;
        const w = isP ? g.hype.window : 1;
        const late = ctl && !ctl.bot ? g.lag : 0;
        v.s += dt / RIDE;
        const s = v.s;
        const pressed = ctl
            ? ctl.bot
                ? isNaN(v.invertAt) ? s >= INVERT - 0.005 + slipAt(`swing:${this.round}`) / RIDE : isNaN(v.flyAt) && s >= FLY - 0.005 + slipAt(`fly:${this.round}`) / RIDE
                : ctl.pressed("action")
            : isNaN(v.invertAt) ? s >= INVERT + v.slop[0] : isNaN(v.flyAt) && s >= FLY + v.slop[1];
        if (isNaN(v.invertAt)) {
            // the press that planted the pole has to be let go before it counts again
            if (pressed && s > 0.09) this._doInvert(v, (s - INVERT) * RIDE - late, w);
            else if ((s - INVERT) * RIDE > WIN.outer * Math.max(1, w * 0.8) + late) this._doInvert(v, NaN, w);
            v.swing = 0.3 * ease(s / (INVERT + 0.08));
            v.swing0 = v.swing;
        } else {
            if (isNaN(v.flyAt)) {
                if (pressed && s > v.invertAt + 0.1) this._doFly(v, (s - FLY) * RIDE - late, w);
                else if (s >= LAST) this._doFly(v, NaN, w);
            }
            const k = clamp((s - v.invertAt) / Math.max(0.2, 0.95 - v.invertAt), 0, 1);
            // without the swing the legs never get above the hands
            const to = v.invert === "missed" ? 0.56 : 1;
            v.swing = v.swing0 + (to - v.swing0) * (0.35 * k + 0.65 * ease(k));
        }
        this._strip?.update(s / LAST, isNaN(v.invertAt) ? 0 : 1);
        this._hang(v);
        // neither swung nor let go: a passenger. It runs out of go before the top, and comes home
        if (v.c.isPlayer && !this.practicing && v.invert === "missed" && !isNaN(v.invertAt) && isNaN(v.flyAt) && s >= 0.9) return this._comeBack(v);
        // off the top: when they let go, but never before the pole has done its work
        if (!isNaN(v.flyAt) && s >= Math.max(v.flyAt, 0.84)) this._letGo(v);
    }

    /** Stalled short of the top with somebody still on it. */
    private _comeBack(v: Vaulter): void {
        const g = this.game;
        v.phase = "back";
        this.sofa?.lock();
        v.t = 0;
        v.back = 0;
        v.cleared = false;
        g.hud.hidePrompt();
        g.hud.custom("vault", null);
        this._strip = null;
        g.setTimeScale(1);
        v.a.play("cling", { fade: 0.2 });
        v.a.setExpression("shock");
        this.verdict = "never let go of the pole";
        this.credit(v.c, -0.4, "fouls");
        this.mishap("sender", v.c, { cam: "tele", slow: 0.6, hold: 2.6, core: 1.6 });
    }

    /** The pole tips back towards the runway with them wrapped round it, faster and faster. */
    private _backDown(v: Vaulter, dt: number): void {
        const g = this.game;
        const a = v.a;
        const len = v.pole + 0.1;
        const foot = new Vector3(VAULT.boxX, 0.03, VAULT.z);
        const hand = this._pole.point(1);
        let turn = Math.atan2(hand.y - foot.y, foot.x - hand.x);
        // a long look over the top first, and then it goes
        v.back += (v.t < 0.35 ? 0.4 : 2.4 * Math.cos(turn) + 0.7) * dt;
        turn = Math.max(0.16, turn - v.back * dt);
        const top = new Vector3(foot.x - Math.cos(turn) * len, foot.y + Math.sin(turn) * len, VAULT.z);
        this._pole.shape(foot, top);
        const at = this._pole.point(1 - 0.75 / len);
        v.hips.set(at.x, at.y, VAULT.z + 0.16);
        a.hold = null;
        a.pivot = v.hips;
        a.pivotHeight = v.hip;
        a.twist = 0;
        a.tumble = -(Math.PI / 2 - turn);
        if (v.hips.y > 0.62) return;
        // down on the runway, about where it all began
        v.phase = "balk";
        v.t = 0;
        v.speed = 0;
        v.x = v.hips.x;
        a.pivot = null;
        a.tumble = 0;
        a.position.set(v.x, 0, VAULT.z);
        a.play("sitDown", { fade: 0.08, restart: true });
        a.setExpression("wince", 2.6);
        this._loose = { foot, top, w: 0, pinned: false, down: false };
        g.audio.comic("splat");
        g.audio.aww();
        g.buzz("land", v.c);
        g.impact("medium", { stop: false });
        g.fx.burst("dust", new Vector3(v.x, 0.05, VAULT.z), 10, 0.3);
        g.replay.mark("HOME AGAIN", { more: true, cam: "close", slow: 0.4, fx: () => g.audio.comic("splat") });
        g.hud.stamp("No vault", { tone: TONE.bad, sub: this.verdict, ms: 1800 });
    }

    /** Flat out into the front of a very large cushion. */
    private _meetMat(v: Vaulter): void {
        const g = this.game;
        const a = v.a;
        v.bounce = -3.6;
        v.x = VAULT.bedFrom - 0.2;
        v.t = 0;
        a.squash(-0.5);
        a.play("sitDown", { fade: 0.12, restart: true });
        a.setExpression("shock", 1.2, "wince");
        g.audio.thud(0.8);
        g.buzz("land", v.c);
        g.impact("medium", { stop: false });
        g.fx.burst("dust", new Vector3(v.x + 0.3, 0.7, VAULT.z), 12, 0.35);
        this.mishap("metMat", v.c, { cam: "tele", slow: 0.36, hold: 1.8, core: 1.1 });
    }

    private _grade(err: number, w: number): Grade {
        if (isNaN(err)) return "missed";
        const e = Math.abs(err);
        return e <= WIN.perfect * w ? "perfect" : e <= WIN.good * w ? "good" : "off";
    }

    private _doInvert(v: Vaulter, err: number, w: number): void {
        const g = this.game;
        const q = (v.invert = this._grade(err, w));
        v.invertAt = v.s;
        const e = Math.abs(err);
        const gain = q === "perfect" ? 0.14 : q === "good" ? 0 : q === "off" ? -Math.min(0.36, 0.1 + 1.1 * (e - WIN.good * w)) : -0.75;
        if (!v.c.isPlayer) {
            g.audio.whoosh(1.1, 0.25);
            return;
        }
        v.worth += gain;
        v.cost.push({ what: q === "missed" ? "never getting upside down" : err < 0 ? "swinging up too early" : "swinging up too late", m: Math.max(0, -gain) });
        if (!isNaN(err)) this._strip?.hit(v.s / LAST, q === "missed" ? "off" : q);
        g.hud.popup(q === "perfect" ? "INVERTED!" : q === "good" ? "Up you go" : q === "missed" ? "Left hanging" : err < 0 ? "Early swing" : "Late swing", 50, 60, q === "perfect" ? TONE.great : q === "good" ? TONE.good : TONE.bad);
        if (q === "perfect") {
            g.audio.perfect();
            g.impact("light");
            this.credit(v.c, 0.6, "perfectInverts");
        } else if (q === "off" || q === "missed") {
            g.audio.bad();
            v.a.setExpression("wince", 0.8);
        }
        g.audio.whoosh(1.2, 0.3);
        g.replay.mark(q === "perfect" ? "UPSIDE DOWN" : q === "missed" ? "LEFT HANGING" : q === "off" ? (err < 0 ? "SWUNG EARLY" : "SWUNG LATE") : "", { cam: "close", slow: 0.32 });
        this.promptFor(v.c, ["action"], "As it snaps straight: fly!");
        g.hud.touch(["a"], "FLY");
    }

    private _doFly(v: Vaulter, err: number, w: number): void {
        const g = this.game;
        const q = (v.fly = this._grade(err, w));
        v.flyAt = v.s;
        if (!v.c.isPlayer) return;
        const e = Math.abs(err);
        const gain = q === "perfect" ? 0.13 : q === "good" ? 0 : q === "off" ? -Math.min(0.42, 0.08 + 1.1 * (e - WIN.good * w)) : -0.4;
        v.worth += gain;
        v.cost.push({ what: q === "missed" ? "holding on to the pole" : err < 0 ? "letting go early" : "letting go late", m: Math.max(0, -gain) });
        if (!isNaN(err)) this._strip?.hit(v.s / LAST, q === "missed" ? "off" : q);
        g.hud.popup(q === "perfect" ? "FLY!" : q === "good" ? "Off the top" : q === "missed" ? "Held on too long" : err < 0 ? "Let go early" : "Let go late", 50, 52, q === "perfect" ? TONE.great : q === "good" ? TONE.good : TONE.bad);
        if (q === "perfect") {
            g.audio.perfect();
            this.credit(v.c, 0.6, "perfectFlights");
        } else if (q !== "good") g.audio.bad();
    }

    /** Off the pole: a ballistic arc whose top is exactly what the vault was worth. */
    private _letGo(v: Vaulter): void {
        const g = this.game;
        v.phase = "fly";
        this.sofa?.lock();
        v.t = 0;
        v.from.copyFrom(v.hips);
        v.peak = Math.max(v.worth + BELLY, v.hips.y + 0.05);
        const rise = v.peak - v.from.y;
        v.peakT = clamp(0.36 + 0.24 * rise, 0.38, 0.8);
        v.pull = (2 * rise) / (v.peakT * v.peakT);
        v.cleared = v.worth >= v.bar - 1e-6;
        g.hud.hidePrompt();
        g.hud.custom("vault", null);
        this._strip = null;
        g.audio.whoosh(1.35, 0.5);
        g.audio.poleSpring();
        g.buzz("good", v.c);
        const a = v.a;
        a.play("vaultOver", { fade: 0.1 });
        a.anim.params.amount = 0;
        a.setExpression(v.c.isPlayer ? "surprised" : "determined");
        // the pole goes back the way it came
        const top = this._pole.point(1);
        this._loose = { foot: new Vector3(VAULT.boxX, 0.03, VAULT.z), top: top.clone(), w: 0.75, pinned: true, down: false };
        if (v.c.isPlayer) g.setTimeScale(1);
        g.slowMo(v.c.isPlayer ? 0.42 : 0.6, v.peakT + 0.25);
    }

    private _over(v: Vaulter, dt: number): void {
        const g = this.game;
        const a = v.a;
        const u = v.t / v.peakT;
        const far = clamp((VAULT.barX - v.from.x) / v.peakT, 1.3, 2.6);
        if (u < 1) {
            const k = v.peakT - v.t;
            v.hips.y = v.peak - 0.5 * v.pull * k * k;
            v.hips.x = lerp(v.from.x, VAULT.barX, u);
        } else {
            const k = v.t - v.peakT;
            v.hips.y = v.peak - 4.9 * k * k;
            v.hips.x = VAULT.barX + far * k;
        }
        const bed = VAULT.bedTop + 0.16;
        const fall = Math.sqrt((2 * Math.max(0.2, v.peak - bed)) / 9.8);
        const prog = u < 1 ? 0.45 * u : 0.45 + (0.55 * (v.t - v.peakT)) / fall;
        a.anim.params.amount = clamp(prog, 0, 1);
        a.tumble = along(OVER_TURN, prog);
        a.twist = Math.PI * (0.35 + 0.65 * ease(u / 0.6));
        if (a.hold) {
            a.hold.L = null;
            a.hold.weight = Math.max(0, a.hold.weight - dt * 9);
            if (a.hold.weight <= 0) a.hold = null;
        }
        // a miss that got close takes the bar with it
        if (!v.crossed && !v.cleared && u > 0.86 && v.worth > v.bar - 0.5 && !this._stand.down) {
            this._stand.knock(1.25 + chance() * 0.5, 0.5 + 2.2 * clamp(v.worth - v.bar + 0.5, 0, 0.5), chance() < 0.5 ? 1 : -1);
            g.audio.clank();
            v.tookBar = v.c.isPlayer && !this.practicing;
        }
        if (!v.crossed && u >= 1) {
            v.crossed = true;
            this._measure(v);
            if (v.phase !== "fly") return;
        }
        if (v.hips.y <= bed) this._touchdown(v);
    }

    /** Over the top (or not): the picture holds and prints the gap, and what cost the most. */
    private _measure(v: Vaulter): void {
        const g = this.game;
        const isP = v.c.isPlayer;
        const gap = v.worth - v.bar;
        const cm = Math.max(v.cleared ? 0 : 1, Math.round(Math.abs(gap) * 100));
        if (v.cleared && gap < BRUSH) {
            this._stand.rattle(1);
            g.audio.clank();
        }
        const worst = v.cost.reduce((a, b) => (b.m > a.m ? b : a), { what: "", m: 0 });
        const why = worst.m >= 0.03 ? `Biggest cost: ${worst.what} (${Math.round(worst.m * 100)} cm)` : "";
        if (isP) {
            if (v.cleared) {
                const brush = gap < BRUSH;
                g.replay.mark(brush ? "IT STAYS UP!" : `${cm} CM TO SPARE`, { cam: "lead", slow: 0.22 });
                this.decider(v.c, brush ? "IT STAYS UP!" : `CLEARED BY ${cm} CM`, brush ? "The bar is still thinking about it" : gap >= 0.3 ? "Daylight under there. Ask for more next time" : why || "Clean over the top", brush || gap >= 0.3 ? TONE.great : TONE.good, 0.55);
                this.credit(v.c, brush ? 1.2 : 0.7, "clears");
                if (gap >= 0.3) this.credit(v.c, 0.4, "skyClears");
            } else {
                g.replay.mark(`${cm} CM SHORT`, { cam: "lead", slow: 0.22 });
                this.verdict = `${cm} cm short`;
                this.decider(v.c, `${cm} CM SHORT`, why || "There was nothing wrong with it. The bar was just higher", TONE.bad, 0.55);
                this.credit(v.c, -0.4, "fouls");
            }
        }
        if (this.practicing && isP) {
            this.repClean = v.cleared;
            v.phase = "done";
        }
    }

    private readonly _barAt = new Vector3();

    private _touchdown(v: Vaulter): void {
        const g = this.game;
        const a = v.a;
        v.phase = "land";
        v.t = 0;
        g.setTimeScale(1);
        // the same attitude, written the other way round: flat on the back, head to the far end
        a.heading = -Math.PI / 2;
        a.twist = 0;
        a.tumble = -Math.PI / 2;
        a.groundY = VAULT.bedTop;
        a.play("matLand", { fade: 0.1, restart: true });
        g.buzz("land", v.c);
        g.audio.thud(0.7);
        g.audio.sand();
        g.impact("light", { stop: false });
        this._bed(v);
        // the near upright is in the way of a pan: cut to the far side of it
        g.cam.follow((dt) => this._shot(v, dt), true, 5, 7);
        if (v.tookBar) this.mishap("tookBar", v.c, { cam: "lead", slow: 0.45, hold: 1.8 });
        this._result(v);
    }

    /** Bounce, lie there a moment, then up on the feet. */
    private _bed(v: Vaulter): void {
        const a = v.a;
        const t = v.t;
        const lie = VAULT.bedTop + 0.17;
        const up = ease((t - 1.05) / 0.5);
        const bounce = t < 0.42 ? 0.34 * Math.sin((Math.PI * t) / 0.42) : t < 0.7 ? 0.1 * Math.sin((Math.PI * (t - 0.42)) / 0.28) : 0;
        v.hips.y = lerp(lie + bounce, VAULT.bedTop + v.hip, up);
        a.tumble = (-Math.PI / 2) * (1 - up);
        if (up > 0 && !v.touched) {
            v.touched = true;
            const best = this.best(v.c);
            const joy = v.cleared && (!isFinite(best) || v.bar > best);
            // (nobody sulks properly holding a five-metre bar)
            a.play(v.tookBar ? "idle" : joy ? "celebrateJump" : "sadHands", { fade: 0.35 });
        }
        if (v.tookBar) {
            // it lands across them, and gets up with them, held like a tray
            const lay = v.hips.add(new Vector3(-0.12, 0.2, 0));
            const held = new Vector3(v.hips.x - 0.36, v.hips.y + 0.24, v.hips.z);
            Vector3.LerpToRef(this._stand.bar.position, up > 0 ? Vector3.Lerp(lay, held, up) : lay, clamp(t * 6, 0, 1), this._barAt);
            this._stand.carry(this._barAt, 0.05 * Math.sin(t * 5) * up);
            if (up > 0) a.hold = { L: this._barAt.add(new Vector3(0, 0, 0.3)), R: this._barAt.add(new Vector3(0, 0, -0.3)), weight: up };
        }
        if (t > 2.7) {
            a.hold = null;
            a.pivot = null;
            a.position.y = VAULT.bedTop;
            v.phase = "done";
        }
    }

    private _balk(v: Vaulter, verdict: string): void {
        const g = this.game;
        v.phase = "balk";
        this.sofa?.lock();
        v.t = 0;
        v.cleared = false;
        this.verdict = verdict;
        v.runup?.ribbon.hideGauge("board");
        v.runup?.dispose();
        g.hud.speedlines(0);
        g.hud.hidePrompt();
        const a = v.a;
        a.hold = null;
        a.anim.overlay("carry", null, { fade: 0.1 });
        a.play("stumble", { fade: 0.1, restart: true });
        // never even tried to plant: there is only the bed left to stop them
        if (v.c.isPlayer && !this.practicing && v.x > v.spot + 0.8) {
            v.bounce = Math.max(5, v.speed);
            a.play("run", { fade: 0.1 });
            a.setExpression("shock");
        }
        const top = this._pole.point(1);
        this._loose = { foot: this._pole.point(0), top: top.clone(), w: 0, pinned: false, down: false };
        this.credit(v.c, -0.6, "fouls");
        g.audio.aww();
        g.audio.bad();
        a.setExpression("sad", 2.5);
        g.hud.stamp("No vault", { tone: TONE.bad, sub: verdict, ms: 1800 });
    }

    /** The pole with nobody on the end of it. */
    private _drop(dt: number): void {
        const p = this._loose!;
        if (p.down || dt <= 0) return;
        if (p.pinned) {
            // hinged in the box: it tips back down the runway
            const len = Vector3.Distance(p.foot, p.top);
            let lean = Math.atan2(p.foot.x - p.top.x, p.top.y - p.foot.y);
            p.w += (14.7 / len) * Math.sin(Math.max(0.05, lean)) * dt;
            lean = Math.min(Math.PI / 2 - 0.002, lean + p.w * dt);
            p.top.set(p.foot.x - Math.sin(lean) * len, p.foot.y + Math.cos(lean) * len, p.foot.z + 0.05);
            if (lean >= Math.PI / 2 - 0.003) p.down = true;
        } else {
            p.w += 9.81 * dt;
            for (const end of [p.foot, p.top]) end.y = Math.max(0.04, end.y - p.w * dt);
            p.down = p.foot.y <= 0.04 && p.top.y <= 0.04;
        }
        if (p.down) this.game.audio.clank();
        this._pole.shape(p.foot, p.top);
    }

    private _result(v: Vaulter): void {
        const g = this.game;
        if (!v.cleared) {
            g.hud.stamp("Missed", { tone: TONE.bad, sub: [`${v.bar.toFixed(2)} m`, this.verdict].filter(Boolean).join(" · "), ms: 1800 });
            g.audio.aww();
            v.a.setExpression("sad", 2.5);
            return;
        }
        const great = v.bar >= 5.9 || v.bar > (this._lead(v.c) || 0);
        this.showMark(v.c, v.bar);
        g.audio.cheer(great ? 1 : 0.6, 2.5);
        g.stadium.crowd.cheer(great ? 1 : 0.6, 0.3);
        if (great) g.audio.applause(3, 1);
        v.a.setExpression(great ? "joy" : "happy", 2.4);
    }
}
