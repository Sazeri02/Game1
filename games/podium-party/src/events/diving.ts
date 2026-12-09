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

const G = 9.81;
/** Somersault speed stretched out and in a tight tuck (rad/s): folding up is the spin. */
const OMEGA_OPEN = 2.3;
const OMEGA_TUCK = 13;
/** How fast the body folds and opens (1/s). */
const TUCK_RATE = 11;
/** Seconds per half twist. */
const TWIST_TIME = 0.3;
/** Seconds for the spring ring to come round once while the diver crouches. */
const RING_TIME = 1.15;
const SWEET_LO = 0.76;
const SWEET_HI = 0.92;
/** Degree of difficulty by somersaults, head first (0.5, 1.5, ... 4.5) and feet first (0, 1, ...). */
const DD_HEAD = [1.4, 1.9, 2.5, 3.1, 3.7];
const DD_FEET = [1.0, 1.5, 2.1, 2.7, 3.3];
const DD_TWIST = 0.2;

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
    apex: boolean;
}

/** Judges' marks round to the nearest half point. */
function half(v: number): number {
    return Math.round(clamp(v, 0, 10) * 2) / 2;
}

export class Diving extends FieldEvent {
    protected override reactShots = false;
    private _dive: Dive | null = null;

    protected override unitSuffix = " pts";

    private get pool(): Pool {
        return this.game.pool!;
    }

    protected setup(): void {
        this.pool.setRopes(false);
        this.game.renderer.addShadowCaster(this.pool.tower);
        this.placeBench();
        for (const c of this.field) this.ath(c).groundY = POOL.deckY;
        this.pool.drawBoard("10M PLATFORM", "FINAL");
        this.game.audio.setCrowd(0.35);
    }

    public dispose(): void {
        this.pool.setRopes(true);
        this.game.renderer.removeShadowCaster(this.pool.tower);
        this.game.hud.hideRing();
        this.game.hud.custom("judges", null);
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

    protected override formatMark(v: number): string {
        return isFinite(v) ? v.toFixed(2) : "0.00";
    }

    protected simulate(c: Competitor): number {
        const k = clamp(c.skill + 0.06 * difficultyFactor(this.game), 0, 1.1);
        const nerve = trait(c, "nerve");
        const som = k > 0.78 ? 3 : k > 0.5 ? 2 : 1;
        const twists = k > 0.9 && Math.random() < 0.5 ? 1 : 0;
        const dd = DD_HEAD[som] + DD_TWIST * twists;
        if (Math.random() < (0.05 + 0.08 * (1 - k)) * (1 - 0.5 * nerve)) return this._score([3, 2.5, 3.5, 2, 3], dd).total;
        const q = 5.4 + 3.9 * k + noise() * 1.1 * (1 - 0.35 * nerve);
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
        g.hud.badge(this.info, "Final, three dives");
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
        const ctl = human ? g.controls(c) : null;
        const bot = !!ctl?.bot;
        const skill = human ? 0.95 : c.skill;
        // what an AI (or the test bot) is going for
        const k = clamp(skill + 0.05 * difficultyFactor(g), 0, 1.1);
        const planHalves = k > 0.82 ? 7 : k > 0.55 ? 5 : 3;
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
            halfTwists: 0,
            slowed: false,
            entry: null,
            planHalves,
            planTwists: k > 0.9 && Math.random() < 0.5 ? 1 : 0,
            openErr: bot ? 0 : noise() * (0.08 + 0.45 * (1 - k)) * (1 - 0.4 * trait(c, "nerve")),
            springAt: bot ? 0.84 : 0.84 + noise() * 0.16 * (1 - k),
            human: human && !bot,
            takeAt: 0,
            entryAt: 0,
            apex: false,
        };
        this._dive = d;
        a.setVisible(true);
        a.teleport(new Vector3(TOWER.edgeX - 0.32, TOWER.topY, TOWER.z), Math.PI / 2);
        a.groundY = TOWER.topY;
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
        await this.wait(1.1);
        g.hud.hideLowerThird();
        if (d.human) {
            g.hud.prompt(["HOLD SPACE"], "Crouch, let go at the top of the ring");
            g.hud.touch(["a"], "SPRING");
        }
        await this.until(() => d.phase === "done");
        g.hud.hidePrompt();
        g.hud.touch(null);
        g.hud.hideRing();
        g.audio.setCrowd(0.35);
        return this._present(d);
    }

    // ------------------------------------------------------------------ simulation

    protected tick(dt: number): void {
        const d = this._dive;
        if (!d || d.phase === "done") return;
        const g = this.game;
        const ctl = d.c.isPlayer ? g.controls(d.c) : null;
        d.t += dt;
        if (d.phase === "stand") {
            const go = d.human ? ctl!.down("action") : d.t > 0.9;
            if (go) {
                d.phase = "spring";
                d.t = 0;
                d.a.play("platformSpring", { fade: 0.12 });
            }
            return;
        }
        if (d.phase === "spring") {
            d.ring = Math.min(1, d.t / RING_TIME);
            d.a.anim.params.amount = Math.min(1, d.ring * 1.25);
            const w = (g.hype.window - 1) * 0.06;
            const inWin = d.ring >= SWEET_LO - w && d.ring <= SWEET_HI + w;
            if (d.human) g.hud.ring(d.ring, SWEET_LO - w, SWEET_HI + w, "SPRING", inWin);
            const release = d.human ? !ctl!.down("action") : d.ring >= d.springAt;
            if (release || d.ring >= 1) {
                d.power = inWin ? 1 : clamp(1 - Math.abs(d.ring - (SWEET_LO + SWEET_HI) / 2) * 2.4, 0.25, 0.92);
                this._takeOff(d, inWin);
            }
            return;
        }
        if (d.phase === "air") {
            this._fly(d, dt, ctl);
            return;
        }
        if (d.phase === "under") {
            // carried on under the surface, slowing, then gone
            d.vel.scaleInPlace(Math.exp(-dt * 6));
            d.com.addInPlace(d.vel.scale(dt));
            d.a.pivot = d.com;
            if (d.t > 0.35) d.a.setVisible(false);
            if (d.t > 0.8) d.phase = "done";
        }
    }

    private _takeOff(d: Dive, perfect: boolean): void {
        const g = this.game;
        const a = d.a;
        d.phase = "air";
        d.t = 0;
        d.a.groundY = null;
        a.pivotHeight = a.dims.legLength * 1.05;
        d.com.set(TOWER.edgeX - 0.2, TOWER.topY + a.pivotHeight, TOWER.z);
        d.vel.set(1.15 + 0.45 * d.power, 2.6 + 2.6 * d.power, 0);
        d.theta = 0.12;
        a.pivot = d.com;
        a.tumble = d.theta;
        a.anim.params.amount = 0;
        a.play("diveAir", { fade: 0.1 });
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
            g.replay.mark(perfect ? "BIG SPRING" : d.power > 0.6 ? "TAKE-OFF" : "LOST THE SPRING", { cam: "close", slow: 0.4, hold: 1.0, core: 0.5 });
            this.stats.bestSpring = Math.max(this.stats.bestSpring ?? 0, d.power);
            if (perfect) {
                g.hud.popup("Big spring!", 50, 40, TONE.great);
                g.hype.add(0.35);
                g.audio.perfect();
            }
            if (d.human) {
                g.hud.prompt(["HOLD SPACE"], "Tuck to spin, let go to open. ← → when straight: twist");
                g.hud.touch(["l", "r", "a"], "TUCK");
            }
        }
        // side-on, wide enough for the whole fall, easing down with the diver
        g.cam.follow(
            () => {
                const low = clamp(d.com.y / 9, 0, 1);
                return {
                    position: new Vector3(d.com.x + 1.0 + 1.4 * (1 - low), 0.9 + d.com.y * 0.8, 6.4 + 2.2 * low),
                    target: new Vector3(d.com.x + 0.45, Math.max(0.4, d.com.y - 0.3), 0),
                    fov: 0.6,
                };
            },
            false,
            4,
            7
        );
    }

    /** Remaining time until the diver reaches the water, from the current state. */
    private _timeLeft(d: Dive): number {
        const y = d.com.y - 1.0;
        return (d.vel.y + Math.sqrt(Math.max(0, d.vel.y * d.vel.y + 2 * G * y))) / G;
    }

    private _fly(d: Dive, dt: number, ctl: ReturnType<typeof this.game.controls> | null): void {
        const g = this.game;
        const a = d.a;
        // ---- decide: tuck or open, twist
        if (d.human) {
            d.tuckOn = d.t > 0.06 && ctl!.down("action");
            if (d.tuck < 0.3 && (ctl!.pressed("left") || ctl!.pressed("right")) && Math.abs(d.twistTarget - d.twist) < 0.05) {
                d.twistTarget += Math.PI;
                d.halfTwists++;
                g.audio.swish(1.3);
                g.replay.mark(d.halfTwists > 1 ? "TWISTING" : "HALF TWIST", { cam: "tele", slow: 0.5, hold: 0.6, core: 0.5 });
            }
        } else {
            // the AI tucks straight away and opens when the rest of the fall, stretched out,
            // brings it round to the dive it planned
            const tl = this._timeLeft(d);
            const coast = OMEGA_OPEN * Math.max(0, tl - 0.05) + ((OMEGA_TUCK - OMEGA_OPEN) * d.tuck) / TUCK_RATE;
            const target = d.planHalves * Math.PI + d.openErr;
            if (d.t > 0.1 && d.theta + coast < target && tl > 0.3) d.tuckOn = true;
            else if (d.tuckOn) d.tuckOn = false;
            if (!d.tuckOn && d.tuck < 0.2 && d.halfTwists < d.planTwists * 2 && tl > 0.5 && Math.abs(d.twistTarget - d.twist) < 0.05) {
                d.twistTarget += Math.PI;
                d.halfTwists++;
            }
        }
        // ---- integrate
        d.tuck += ((d.tuckOn ? 1 : 0) - d.tuck) * (1 - Math.exp(-TUCK_RATE * dt));
        const omega = OMEGA_OPEN + (OMEGA_TUCK - OMEGA_OPEN) * d.tuck;
        d.theta += omega * dt;
        if (d.twist < d.twistTarget) d.twist = Math.min(d.twistTarget, d.twist + (Math.PI / TWIST_TIME) * dt);
        d.vel.y -= G * dt;
        d.com.addInPlace(d.vel.scale(dt));
        a.tumble = d.theta;
        a.twist = d.twist;
        a.pivot = d.com;
        a.anim.params.amount = d.tuck;
        a.effort = d.tuck;
        if (d.c.isPlayer && d.human) g.hud.litKey("HOLD SPACE", d.tuckOn);

        if (!d.apex && d.vel.y < 0 && d.c.isPlayer) {
            d.apex = true;
            g.replay.mark("", { cam: "tele", slow: 0.55, hold: 0.8, core: 0.5 });
        }
        // ---- the lowest point of the body, from its pose and angle
        const up = Math.cos(d.theta);
        const headSide = (a.dims.height - a.pivotHeight + 0.32) * (1 - 0.5 * d.tuck);
        const footSide = a.pivotHeight * (1 - 0.5 * d.tuck);
        const reach = Math.max(-up * headSide, up * footSide, 0.32);
        const lowest = d.com.y - reach;
        if (!d.slowed && lowest < 2.4 && d.vel.y < 0) {
            d.slowed = true;
            g.slowMo(0.35, 0.7);
        }
        if (lowest <= POOL.waterY) this._enter(d);
    }

    private _enter(d: Dive): void {
        const g = this.game;
        const a = d.a;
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
        d.vel.set(d.vel.x * 0.3, d.vel.y * 0.5, 0);
        const at = new Vector3(d.com.x, POOL.waterY + 0.05, d.com.z);
        if (flat) {
            a.play("diveFlop", { fade: 0.05 });
            a.setExpression("wince");
        }
        // ---- the splash says it all
        const splash = (): void => this._splash(at, rip, cannonball, flat, err);
        splash();
        if (flat || cannonball) g.impact(flat ? "heavy" : "medium", { stop: true });
        if (d.c.isPlayer) {
            d.entryAt = g.replay.time;
            g.replay.mark(rip ? "RIP ENTRY" : flat ? "SMACK!" : cannonball ? "CANNONBALL" : err < 0.35 ? "CLEAN ENTRY" : "ENTRY", { cam: "close", slow: 0.22, hold: 1.3, core: 0.9, fx: splash });
        }
        // a low shot on the water for the entry
        g.cam.shot({ position: new Vector3(at.x + 2.6, 1.15, 6.2), target: new Vector3(at.x, 0.45, 0), fov: 0.6 });
        g.cam.stiffness = 3;
        g.cam.targetStiffness = 4;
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
        ok: ["From the top: spring, spin, and the water. Here it is again.", "The judges got one look. You get a slow one.", "Watch the hands as it comes round. Lovely, or close to it.", "Ten metres is a long way to be wrong. Or right. Replay."],
        foul: ["That's one for the highlight reel. Not that highlight reel.", "Let's look at exactly where the plan came apart.", "The water won that one. Here's how."],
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
        const ddTable = e.headFirst ? DD_HEAD : DD_FEET;
        const dd = Math.round((ddTable[Math.min(ddTable.length - 1, Math.floor(e.somersaults))] + DD_TWIST * e.halfTwists) * 10) / 10;
        let q = 10 * Math.pow(clamp(1 - e.err / 1.1, 0, 1), 1.1);
        q += (d.power - 0.7) * 1.4;
        if (e.cannonball) q = 1.5 + d.power;
        if (e.flat) q = Math.min(q, 1.5);
        if (e.rip) q = Math.max(q, 9.4);
        const s = this._score(this._judges(clamp(q, 0, 10)), dd);
        // ---- the verdict, while the water settles
        const somName = this._diveName(e);
        if (e.rip) {
            g.hud.stamp("Rip entry", { tone: TONE.great, sub: "Not a drop", size: "xl" });
            g.audio.cheer(1.2, 3);
            this.pool.crowd.cheer(1.2, 0.5);
            if (c.isPlayer) {
                this.bump("rips");
                g.hype.add(0.9);
                g.impact("medium", { flash: true });
            }
        } else if (e.cannonball) {
            g.hud.stamp("Cannonball", { tone: TONE.bad, sub: "Still tucked", size: "lg" });
            g.audio.aww();
            if (c.isPlayer) g.hype.add(-0.3);
        } else if (e.flat) {
            g.hud.stamp("Smack", { tone: TONE.bad, sub: "That stung", size: "xl" });
            g.audio.aww();
            if (c.isPlayer) g.hype.add(-0.4);
        } else if (q >= 8) {
            g.hud.stamp("Clean", { tone: TONE.good, sub: somName, size: "md" });
            g.audio.cheer(0.8, 2.2);
            this.pool.crowd.cheer(0.8, 0.4);
            if (c.isPlayer) g.hype.add(0.45);
        } else {
            g.hud.stamp(e.err > 0.5 ? "Over the top" : "A little splash", { tone: TONE.paper, sub: somName, size: "md" });
        }
        if (c.isPlayer) {
            this.stats.bestSomersaults = Math.max(this.stats.bestSomersaults ?? 0, e.flat || e.cannonball ? 0 : e.somersaults);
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
        a.play("tread", { fade: 0 });
        a.setExpression(e.rip || q >= 8.5 ? "joy" : q >= 6 ? "happy" : e.flat ? "wince" : "sad");
        g.fx.burst("splash", new Vector3(d.com.x + 0.4, 0.05, TOWER.z), 16, 0.2, 0.5);
        g.cam.shot({ position: new Vector3(d.com.x + 4.4, 1.5, 6.8), target: new Vector3(d.com.x + 0.7, -0.35, 0), fov: 0.6 }, true);
        g.cam.stiffness = 0.6;
        this._showJudges(c, somName, s);
        g.audio.blip(1.2);
        await this.wait(3.2);
        g.hud.custom("judges", null);
        return s.total;
    }

    private _diveName(e: Entry): string {
        const n = e.somersaults;
        const whole = Math.floor(n);
        const words = ["", "One", "Two", "Three", "Four"];
        let som = n === 0 ? "Plain jump" : n === 0.5 ? "Forward dive" : `${whole ? words[whole] + (n % 1 ? " and a half" : "") : "Half"} somersault${n > 1.5 || (n >= 1 && n % 1 === 0 && n > 1) ? "s" : ""}`;
        if (!e.headFirst && n > 0) som += ", feet first";
        if (e.halfTwists > 0) som += e.halfTwists === 1 ? ", half twist" : e.halfTwists === 2 ? ", full twist" : `, ${e.halfTwists / 2} twists`;
        return som;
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
            h("div", { class: "jd-total" }, h("span", {}, `${s.raw.toFixed(1)} × ${s.dd.toFixed(1)}`), h("b", {}, s.total.toFixed(2)))
        );
        panel.style.setProperty("--tone", tone);
        this.game.hud.custom("judges", panel);
    }

    protected override _callMark(c: Competitor, v: number): void {
        const cm = this.game.commentary;
        const before = this.best(c);
        const total = (isFinite(before) ? before : 0) + v;
        const lead = Math.max(-Infinity, ...this.field.filter((o) => o !== c).map((o) => this.best(o)).filter((x) => isFinite(x)));
        const m = v.toFixed(2);
        if (v >= 85) cm.say(cm.pick([`${m}! That's a stunning dive from ${cm.name(c)}.`, `The judges love it. ${m} for ${cm.name(c)}!`]), 3);
        else if (v < 25) cm.say(cm.pick([`Oh dear. ${m} for ${cm.name(c)}.`, `${cm.name(c)} will want that one back.`]), 2);
        else if (!isFinite(lead) || total > lead) cm.say(`${m}, and ${cm.call(c)} goes top on ${total.toFixed(2)}.`, 2);
        else cm.say(cm.pick([`${m} for ${cm.name(c)}.`, `${cm.name(c)} scores ${m}.`]), 1);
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
        wa.play("celebrateAirplane", { fade: 0.25 });
        wa.setExpression("joy");
        this.field.forEach((c, i) => {
            if (c === winner) return;
            const a = this.ath(c);
            a.lookAt(wa.position.add(new Vector3(0, 1.2, 0)));
            a.play(i % 2 ? "clap" : "idle", { fade: 0.3, time: Math.random() });
        });
        g.cam.shot({ position: spot.add(new Vector3(4.5, 2.4, 7.5)), target: spot.add(new Vector3(-1, 1.6, 0)), fov: 0.62 }, true);
        g.cam.shot({ position: spot.add(new Vector3(2.4, 1.4, 5.2)), target: spot.add(new Vector3(-0.7, 1.0, 0)), fov: 0.6 });
        g.cam.stiffness = 1.4;
        g.cam.targetStiffness = 2;
        g.audio.cheer(1, 3);
        this.pool.crowd.cheer(1, 0.5);
        this.pool.drawBoard("10M PLATFORM", "RESULT", order.map((c) => ({ name: this.short(c), value: this.formatMark(this.best(c)) })));
        g.hud.clearBanners();
        g.hud.hideLeaderboard();
        g.hud.lowerThird("", flagDataUrl(winner.nation, 66, 44), winner.name, `Champion, ${this.formatMark(this.best(winner))} pts`);
        await this.wait(2.8);
        g.hud.hideLowerThird();
    }
}
