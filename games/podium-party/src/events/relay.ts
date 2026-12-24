import { slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { SEATS, type Seat } from "../core/input";
import { Quaternion, Vector3, type Mesh } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import { PALETTE } from "../engine/look";
import type { Athlete } from "../characters/athlete";
import { CELEBRATIONS, DISAPPOINTMENTS } from "../anim/clips";
import { BLOOPERS, type BlooperId } from "../game/bloopers";
import type { Game } from "../game/game";
import { flagDataUrl, shortName } from "../game/nations";
import { callName, teamName } from "../game/team";
import { medalLine, trait } from "../game/rivals";
import type { Competitor, EventInfo } from "../game/types";
import { LapMap } from "../ui/lap";
import { StrideRibbon } from "../ui/stride";
import { TONE, seatTag } from "../ui/tone";
import { TeamCard } from "../ui/teams";
import { GeoBuilder, hex } from "../world/geo";
import { TRACK, lapAt, laneZ, type LapPoint } from "../world/layout";
import { buildBaton, buildStartingBlock } from "../world/props";
import { SportEvent, clamp, difficultyFactor, noise, pureRacing, runStrideLength, type Tagged } from "./base";
import { BOX_AFTER, BOX_LENGTH, CARRY, GO, STICK, SWAP, WAIT, away, closeUp, easeTo, goBand, goGrade, inReach, swapGrade, type SwapGrade } from "./exchange";
import { StrideRunner, type StrideEvent } from "./stride";
import { DIP_LEN, DIP_PEAK, crossing } from "./timing";
import { loud, say } from "../text/t";
import { list } from "../ui/parts";

/**
 * The 4 × 100 m relay: one lap, one baton. Four teams, drawn in pairs out of a hat (you may well be running
 * with somebody you have been trying to beat all evening), so everyone goes twice; four friends can run as one
 * team, a leg each. Whoever has the baton runs on the beat, exactly as in the sprint. The exchange is the
 * event: the next runner judges when to go, and then both of them press on the same beat (events/exchange.ts).
 */

/** Everyone's top speed on the beat (m/s): a touch under the sprint's, since most of the legs start flying. */
const TOP = 11.25;
const LENGTH = 400;
/** The camera keeps two teams of players in the picture while they are within this much of each other (m). */
const PACK = 9;
/** The hand-over gauge runs on a little past the moment (s). */
const HANDS = STICK + 0.3;
/** Nobody further than this from the lens is drawn (m). */
const FAR = 62;

type Part = "off" | "wait" | "go" | "run" | "eased";

/** One pair of legs. In a pair each of them runs two of the four. */
interface Body {
    c: Competitor;
    a: Athlete;
    /** Metres round the lap (the box they are waiting in, or wherever they have got to), and speed. */
    s: number;
    v: number;
    part: Part;
    /** what is left of the feet not landing on the beat when they took the baton (cycles) */
    slip: number;
    /** how far off the middle of the lane they have drifted (m, + outwards) */
    side: number;
    lastFoot: number;
}

/** What a player has in front of them. */
interface Pilot {
    c: Competitor;
    legs: StrideRunner | null;
    ribbon: StrideRibbon | null;
    prompt: string;
    /** the running time of the legs they ran themselves, and the quickest of them */
    best: number;
    scuffs: number;
    quiet: number;
}

interface Swap {
    k: number;
    stage: "wait" | "go" | "stick" | "done";
    /** when they shouted, and how far apart and how fast it was then */
    at: number;
    gap: number;
    closing: number;
    /** seconds off the beat, for whoever is bringing it in and whoever is taking it */
    errIn: number | null;
    errOut: number | null;
    /** set off long before anyone was near: they will not look round until they run out of box */
    wild: boolean;
    stranded: boolean;
    /** what the machine means to do: when to go, and how far out its hand will be */
    plan: { go: number; err: number };
}

/** Something has gone wrong: nobody is running until it has been put right. */
interface Fault {
    kind: "drop" | "pile";
    t: number;
    got: boolean;
}

interface Team {
    i: number;
    lane: number;
    /** what is taken off their strength on the kinder settings */
    less: number;
    tint: string;
    squad: Body[];
    pilots: Pilot[];
    leg: number;
    started: boolean;
    reaction: number;
    finished: boolean;
    time: number;
    vmax: number;
    swap: Swap;
    fault: Fault | null;
    baton: Mesh;
    holder: Body | null;
    /** the baton on its own, when nobody has it */
    loose: { s: number; y: number; v: number; vy: number; side: number; roll: number } | null;
    juggling: number;
    legAt: number;
    swaps: number[];
    dip: number;
    dipUsed: boolean;
    dipFrom: number;
    turnTo?: number;
}

const TINTS = [PALETTE.vermilion, PALETTE.cobalt, PALETTE.teal, PALETTE.butter] as const;
/** The way the baton lies in the hand that has it (in the grip's own frame). */
const HELD = Quaternion.RotationAxis(new Vector3(1, 0, 0), 0.5);

/** The lane a runner is in. */
const laneOf = (teams: readonly Team[], b: Body): number => (teams.find((t) => t.squad.includes(b)) ?? teams[0]).lane;

export class Relay extends SportEvent {
    private readonly _teams: Team[] = [];
    private readonly _props: Mesh[] = [];
    private readonly _pilots: Pilot[] = [];
    private _map: LapMap | null = null;
    private _phase: "pre" | "marks" | "race" | "post" = "pre";
    private _gun = -1;
    private _raceTime = 0;
    private _clockText = "";
    private readonly _order: Team[] = [];
    private readonly _crossed: Team[] = [];
    private _oops: { at: number; t: Team; b: Body; c: Competitor; id: BlooperId } | null = null;
    /** The last perfect exchange, for a race that was not close at the end. */
    private _best: { at: number; t: Team; b: Body } | null = null;
    private readonly _done = new Set<string>();
    private _lineAt: number | null = null;
    private _slow = false;
    private _place = 0;
    private _posT = 0;
    /** a machine team has already dropped one: once is funny */
    private _dropped = false;
    private readonly _q = new Quaternion();
    private readonly _legTimes = [Infinity, Infinity, Infinity, Infinity, Infinity];

    constructor(game: Game, info: EventInfo, field: Competitor[]) {
        super(game, info, field);
    }

    public override get together(): boolean {
        return true;
    }

    private get _mine(): Team[] {
        return this._teams.filter((t) => t.pilots.length);
    }

    /** Who presses for this leg: the runner, or in a team with one player in it, always that player. */
    private _pilot(t: Team, leg: number): Pilot | null {
        if (t.pilots.length === 1) return t.pilots[0];
        const c = t.squad[leg % t.squad.length].c;
        return t.pilots.find((p) => p.c === c) ?? null;
    }

    private _tag(c: Competitor): string {
        return this.game.party && c.playerIndex ? `${seatTag(c.playerIndex)} ` : "";
    }

    private _names(t: Team): string {
        return teamName(t.squad.map((b) => b.c));
    }

    // ------------------------------------------------------------------ who runs with whom
    /** Draws the teams. `apart`: the players would rather beat each other. */
    private _draw(apart: boolean): Competitor[][] {
        const players = this.field.filter((c) => c.isPlayer).sort((a, b) => (a.playerIndex ?? 1) - (b.playerIndex ?? 1));
        const rest = this.field.filter((c) => !c.isPlayer);
        // whoever you have come to beat this evening does not end up on your side
        const hat = rest.filter((c) => !c.tourOpponent);
        const pull = () => hat.splice(Math.floor(chance() * hat.length), 1)[0] ?? rest[0];
        const teams: Competitor[][] = [];
        const evening = this.game.party ? this.game.tonight.events.length : 0;
        const turn = (list: Competitor[]) => (evening % 2 ? [...list.slice(1), list[0]] : list);
        if (players.length === 4 && apart) teams.push(turn(players.slice(0, 2)), turn(players.slice(2)));
        else if (apart || players.length === 1) for (const p of players) teams.push([pull(), p]);
        // three of them borrow a fourth, who leads off: every exchange is then one of theirs
        else if (players.length === 3) teams.push([pull(), ...turn(players)]);
        else teams.push(turn(players));
        const left = rest.filter((c) => !teams.flat().includes(c)).sort((a, b) => b.skill - a.skill);
        // strong with weak, so there is a race
        while (left.length > 1) teams.push([left.pop()!, left.shift()!]);
        return teams;
    }

    protected setup(): void {
        const g = this.game;
        // (the choice of teams, if there is one, comes later and only moves people about)
        this._line(this._draw(false));
        g.stadium.drawClock(g.stadium.finishClock, "0.00");
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, loud(this.info.name), say("FINAL"), this.info.color);
        g.stadium.crowd.excitement = 0.35;
    }

    private _clearProps(): void {
        for (const p of this._props) {
            this.game.renderer.removeShadowCaster(p);
            p.dispose();
        }
        this._props.length = 0;
    }

    /** Puts the teams in their lanes, behind the line. */
    private _line(draw: Competitor[][]): void {
        const g = this.game;
        this._clearProps();
        this._teams.length = 0;
        this._pilots.length = 0;
        const diff = difficultyFactor(g);
        // the cameras are outside the bend: players run nearest to them, with nobody in between
        const mine = draw.filter((t) => t.some((c) => c.isPlayer)).length;
        const lanes = [[6, 3, 4, 5], [6, 5, 4, 3], [6, 5, 4, 3], [6, 5, 4, 3]][mine - 1] ?? [3, 4, 5, 6];
        // the best of the other teams keeps most of what it has, the weakest gives the most away (game/rivals.ts)
        const strength = (list: Competitor[]) => list.reduce((n, c) => n + c.skill, 0) / list.length;
        const others = draw.filter((t) => !t.some((c) => c.isPlayer)).sort((a, b) => strength(b) - strength(a));
        const [top, tail] = medalLine("relay", g.difficulty);
        draw.forEach((list, i) => {
            const lane = lanes[i];
            const squad = list.map((c): Body => {
                const a = this.ath(c);
                a.setBib(String(lane));
                return { c, a, s: 0, v: 0, part: "off", slip: 0, side: 0, lastFoot: 0 };
            });
            const pilots = list.filter((c) => c.isPlayer).map((c): Pilot => ({ c, legs: null, ribbon: null, prompt: "", best: Infinity, scuffs: 0, quiet: 0 }));
            this._pilots.push(...pilots);
            const place = others.indexOf(list);
            const less = place < 0 ? 0 : top + tail * (place / Math.max(1, others.length - 1));
            const skill = strength(list) - less;
            const baton = buildBaton(g.scene, TINTS[i]);
            baton.rotationQuaternion = new Quaternion();
            g.renderer.addShadowCaster(baton);
            this._props.push(baton);
            const lead = squad[0].c;
            const t: Team = {
                i, lane, less, tint: TINTS[i], squad, pilots, leg: 0, started: false,
                reaction: Math.max(0.105, 0.12 + (1 - lead.skill + less) * 0.09 + chance() * 0.04 - trait(lead, "start") * 0.022),
                finished: false, time: 0,
                vmax: 9.75 + diff * 0.55 + skill * 1.3 + noise() * 0.2,
                swap: this._swap(1), fault: null, baton, holder: squad[0], loose: null, juggling: 0, legAt: 0, swaps: [], dip: 0, dipUsed: false, dipFrom: 0,
            };
            this._teams.push(t);
            squad.forEach((b, j) => {
                const p = lapAt(lane, -1.5 - 0.15 * j);
                b.a.setVisible(true);
                b.a.teleport(new Vector3(p.x - p.tx * 1.0 * j, 0, p.z - p.tz * 1.0 * j), Math.atan2(p.tx, p.tz));
                b.a.play("ready", { fade: 0, time: chance() * 3 });
                b.a.setExpression("determined");
            });
            const block = buildStartingBlock(g.scene);
            const p = lapAt(lane, 0);
            block.position.set(p.x, 0, p.z);
            block.rotation.y = Math.atan2(-p.tz, p.tx);
            this._props.push(block);
        });
        this._paint();
    }

    /** The boxes and the tape: painted for the lanes that are running, and gone afterwards. */
    private _paint(): void {
        const geo = new GeoBuilder();
        const strip = (lane: number, from: number, to: number, w: number, colour: string) => {
            const c = hex(colour);
            const n = Math.max(1, Math.ceil(Math.abs(to - from) / 0.6));
            for (let i = 0; i < n; i++) {
                const a = lapAt(lane, from + ((to - from) * i) / n);
                const b = lapAt(lane, from + ((to - from) * (i + 1)) / n);
                const at = (p: LapPoint, side: number) => geo.vertex(p.x + p.nx * side, 0.016, p.z + p.nz * side, c);
                geo.quad(at(a, -w), at(a, w), at(b, w), at(b, -w));
            }
        };
        const half = TRACK.laneWidth / 2 - 0.03;
        for (const t of this._teams)
            for (let k = 1; k < 4; k++) {
                const start = 100 * k + BOX_AFTER - BOX_LENGTH;
                strip(t.lane, start - 0.06, start + 0.06, half, PALETTE.butter);
                strip(t.lane, start + BOX_LENGTH - 0.06, start + BOX_LENGTH + 0.06, half, PALETTE.butter);
                // the tape: feet on this, and the next runner goes (the machines know where theirs is)
                if (!t.pilots.length) continue;
                const tape = 100 * k - WAIT - (GO.from + GO.to) / 2;
                strip(t.lane, tape - 0.6, tape + 0.6, half, PALETTE.paper);
                strip(t.lane, tape - 0.22, tape + 0.22, half, PALETTE.cobalt);
            }
        geo.orient(() => [0, 1, 0]);
        const mesh = geo.build("relayMarks", this.game.scene, toonMaterial(this.game.scene, "propVC", {}));
        this._props.push(mesh);
    }

    private _swap(k: number): Swap {
        const diff = difficultyFactor(this.game);
        const loose = 1.15 - 0.4 * Math.min(1, diff);
        return {
            k, stage: "wait", at: 0, gap: 0, closing: 0, errIn: null, errOut: null, wild: false, stranded: false,
            plan: { go: clamp(13 + noise() * 1.5 * loose, 9, 15.6), err: noise() * 0.17 * loose },
        };
    }

    public dispose(): void {
        this._clearProps();
        this.game.hud.custom("lap", null);
        this.game.hud.speedlines(0);
    }

    // ------------------------------------------------------------------ script
    protected async script(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        const start = lapAt(5, 0);
        const at = (along: number, out: number, y: number) => new Vector3(start.x + start.tx * along + start.nx * out, y, start.z + start.tz * along + start.nz * out);
        g.cam.shot({ position: at(9.5, 5.5, 2.3), target: at(-1, 0.4, 0.95), fov: 0.72 }, true);
        hud.badge(this.info, say("Final"));
        await this.showIntro();
        if (g.players > 1) await this._sides();
        await this._introductions();
        await this._start();
        await this.until(() => this._teams.every((t) => t.finished));
        await this.wait(1.2);
        this._phase = "post";
        await this._raceReplay();
        await this._celebrate();
        const best = Math.min(...this._pilots.map((p) => p.best));
        // the quickest leg of the evening is worth what a good eye is worth in the other events
        const legs = [0, 0, 0, 0, 0];
        if (isFinite(best)) for (const p of this._pilots) if (p.best <= best + 1e-6) legs[p.c.playerIndex ?? 1] = 1;
        this.calls = { right: legs, why: say("the quickest leg") };
        this.finish(
            this._teams.flatMap((t) =>
                t.squad.map((b) => {
                    const p = this._pilots.find((q) => q.c === b.c);
                    const swap = Math.min(...t.swaps);
                    const mates = t.squad.filter((o) => o !== b).map((o) => callName(o.c)).join(" & ");
                    const own = p && isFinite(p.best) ? `, ${say("best leg {s}", { s: p.best.toFixed(2) })}` : "";
                    return { competitor: b.c, value: t.time, team: t.i, note: `${b.c.isPlayer && isFinite(swap) ? say("Best swap {s} s", { s: swap.toFixed(2) }) : say("with {names}", { names: mates })}${own}` };
                })
            )
        );
    }

    /** More than one of you: together, or against each other? Anybody can say. */
    private async _sides(): Promise<void> {
        const g = this.game;
        const n = g.players;
        // a party night is for settling things
        if (g.partyNight) return this._line(this._draw(true));
        let apart = false;
        let set = false;
        const names = SEATS.slice(0, n).map((s) => g.seatProfile(s).name);
        const card = new TeamCard(
            n === 4 ? say("Two pairs") : say("One pair each"),
            n === 4 ? say("{names} & {b} against {c} & {d}", { names: names[0], b: names[1], c: names[2], d: names[3] }) : say("You each draw a partner from the hat"),
            n === 3 ? say("Three of you, and a fourth out of the hat") : n === 2 ? say("{names}, two legs each", { names: names.join(" & ") }) : say("A leg each, all four of you"),
            { pick: (v) => ((apart = v), card.set(v)), set: () => (set = true) }
        );
        g.hud.custom("teams", card.el);
        g.hud.touch(["l", "r", "a"], say("DONE"));
        g.commentary.say(say("One team, or are we settling something?"), 3, 2.6, "babs");
        const t0 = this.time;
        await this.until(() => {
            const age = this.time - t0;
            card.setTime(1 - age / 10);
            for (const s of SEATS.slice(0, n)) {
                const ctl = g.controlsOf(s);
                if (ctl.pressed("left") || ctl.pressed("right")) {
                    const v = ctl.pressed("right");
                    if (v !== apart) g.audio.blip(v ? 1.3 : 1.05);
                    apart = v;
                    card.set(v);
                } else if (age > 0.3 && ctl.pressed("action")) set = true;
                if (ctl.bot && age > 0.8) set = true;
            }
            return set || age > 10;
        });
        g.audio.select();
        g.hud.custom("teams", null);
        g.hud.touch(null);
        if (apart) this._line(this._draw(true));
    }

    private async _introductions(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        const cm = g.commentary;
        let skip = g.brisk === "all";
        const solo = this._mine.length === 1 && this._pilots.length === 1 ? this._mine[0] : null;
        const mate = solo?.squad.find((b) => !b.c.isPlayer);
        if (!skip) {
            if (mate) cm.say(cm.pick([say("Pairs out of the hat. {name} has drawn {other}!", { name: cm.name(solo!.pilots[0].c), other: cm.name(mate.c) }), say("And {name} runs with {other}. That was not planned. Nothing here is.", { name: cm.name(mate.c), other: cm.name(solo!.pilots[0].c) })]), 4, 3.4);
            else cm.say(cm.pick([say("They run it in pairs here. It keeps the travel costs down."), say("Two legs each. How they get to the next box in time is their own affair.")]), 3, 3.2, "babs");
        }
        hud.skip();
        for (const t of this._teams.slice().sort((a, b) => a.lane - b.lane)) {
            if (skip) break;
            const p = lapAt(t.lane, -1.6);
            // (from in front, a little to the outside, wherever on the bend they are)
            g.cam.shot({ position: new Vector3(p.x + p.tx * 4.1 + p.nx * 1.3, 1.5, p.z + p.tz * 4.1 + p.nz * 1.3), target: new Vector3(p.x - p.tx * 0.6, 1.16, p.z - p.tz * 0.6), fov: 0.68 });
            for (const b of t.squad) {
                b.a.play(b.c.isPlayer || chance() < 0.5 ? "wave" : "celebrateFlex", { fade: 0.3 });
                b.a.setExpression(b.c.isPlayer ? "joy" : "happy");
                b.a.lookAt(g.cam.position.clone());
            }
            const lead = t.squad.find((b) => b.c.isPlayer) ?? t.squad[0];
            const note = t.squad.length > 2 ? say("One team, a leg each") : list(t.squad.map((b) => b.c.rival?.nickname ?? b.c.nation.name));
            hud.lowerThird(String(t.lane), flagDataUrl(lead.c.nation, 66, 44), this._names(t), note, g.party ? lead.c.playerIndex : undefined);
            g.audio.blip(0.8);
            let age = 0;
            await this.until(() => {
                age += g.realDt;
                if (g.input.anyAction) skip = true;
                return skip || age > 1.15;
            });
            for (const b of t.squad) {
                b.a.play("ready", { fade: 0.4 });
                b.a.lookAt(null);
            }
        }
        hud.hideLowerThird();
        hud.hideSkip();
    }

    /** Everybody to their marks: the first runners into the blocks, the rest round the track to their boxes. */
    private _places(): void {
        for (const t of this._teams) {
            t.squad.forEach((b, j) => {
                b.a.lookAt(null);
                b.a.setExpression("determined");
                if (j === 0) {
                    b.part = "run";
                    b.s = 0;
                    const p = lapAt(t.lane, -0.05);
                    b.a.teleport(new Vector3(p.x, 0, p.z), Math.atan2(p.tx, p.tz));
                    b.a.anim.params.amount = 0;
                    b.a.play("blocks", { fade: 0.5 });
                } else this._toBox(t, b, j);
            });
            t.holder = t.squad[0];
        }
    }

    /** Into the box for the next hand-over (off camera, and nobody has ever asked how). */
    private _toBox(t: Team, b: Body, k: number): void {
        b.part = "wait";
        b.s = 100 * k - WAIT;
        b.v = 0;
        b.side = 0;
        b.a.anim.clearOverlays();
        b.a.bank = 0;
        this._stand(t, b, true);
        b.a.anim.params.amount = 0;
        b.a.play("relayWait", { fade: 0, time: chance() * 2 });
        b.a.setExpression("determined");
    }

    private _stand(t: Team, b: Body, cut = false): void {
        const p = lapAt(t.lane, b.s);
        const h = Math.atan2(p.tx, p.tz);
        const at = new Vector3(p.x + p.nx * b.side, 0, p.z + p.nz * b.side);
        if (cut) b.a.teleport(at, h);
        else {
            b.a.position.copyFrom(at);
            b.a.heading = h;
        }
    }

    private async _start(): Promise<void> {
        const g = this.game;
        const hud = g.hud;
        this._places();
        const f = this._mine[0] ?? this._teams[0];
        const p = lapAt(f.lane, 0);
        const shot = (lift = 0) => ({
            position: new Vector3(p.x + p.tx * 5.2 + p.nx * 3.6, 0.95, p.z + p.tz * 5.2 + p.nz * 3.6),
            target: new Vector3(p.x - p.tx * 0.6 - p.nx * 0.4, 0.52 + lift, p.z - p.tz * 0.6 - p.nz * 0.4),
            fov: 0.7,
        });
        g.cam.shot(shot());
        this._phase = "marks";
        for (const q of this._pilots) {
            const t = this._mine.find((m) => m.pilots.includes(q))!;
            q.legs = t.squad.length === 2 && t.pilots.length === 1 ? this._legs(q) : null;
            q.ribbon = new StrideRibbon({ leanGauge: false, seat: g.party ? (q.c.playerIndex ?? 1) : null });
        }
        this._map = new LapMap(
            this._teams.map((t) => ({ tint: t.tint, mark: t.pilots.length ? (g.party && t.pilots.length === 1 ? String(t.pilots[0].c.playerIndex) : "") : "", mine: !!t.pilots.length })),
            4
        );
        this._map.update(this._teams.map(() => 0), 1);
        hud.custom("lap", this._map.el);
        hud.cue(say("On your marks"), 1, 0);
        g.audio.beep(false);
        g.audio.setCrowd(0.2);
        g.stadium.crowd.excitement = 0.05;
        g.input.resetMash();
        this._prompts();
        await this.wait(1.7);
        hud.cue(say("Set"), 2, 0);
        g.audio.beep(false);
        const hold = 1.2 + chance() * 1.1;
        const t0 = this.time;
        // too keen is a late start, not a recall: there are three more legs to get wrong
        const keen = new Set<Pilot>();
        await this.until(() => {
            const age = this.time - t0;
            const k = clamp(age / 0.5, 0, 1);
            for (const t of this._teams) t.squad[0].a.anim.params.amount = k;
            g.cam.shot(shot(0.1 * k));
            for (const t of this._mine) {
                const q = this._pilot(t, 0);
                if (!q) continue;
                const ctl = g.controls(q.c);
                const early = !ctl.bot && (ctl.pressed("left") || ctl.pressed("right"));
                if (early && age > 0.25 && !keen.has(q)) {
                    keen.add(q);
                    hud.popup(`${this._tag(q.c)}${say("Not yet!")}`, g.shoutX(q.c), 60, TONE.warn);
                    g.audio.blip(0.6);
                }
            }
            return age >= hold;
        });
        for (const t of this._mine) {
            const q = this._pilot(t, 0);
            t.reaction = q && keen.has(q) ? 0.32 : 0.12;
        }
        this._gun = this.time;
        this._phase = "race";
        this._oops = null;
        this._lineAt = null;
        g.audio.gun();
        for (const q of this._pilots) g.buzz("gun", q.c);
        g.cameraFlashes(60, 1.2);
        g.audio.cheer(0.8, 3);
        g.stadium.crowd.cheer(0.9, 0.55);
        g.audio.setCrowd(0.7);
        g.impact("medium", { flash: true, stop: false });
        hud.cue(say("GO!"), 3, 800, true);
        this._tape();
        g.cam.follow(() => this._shot(), false, 3.5, 6);
    }

    private _tape(): void {
        this.game.replay.begin(
            this._teams.flatMap((t) => t.squad.map((b) => b.a)),
            this._teams.map((t) => t.baton)
        );
    }

    private _legs(p: Pilot): StrideRunner {
        return new StrideRunner(TOP, this.game.controls(p.c).bot);
    }

    // ------------------------------------------------------------------ what the players are told
    /** Each player's ribbon and prompt follow what is theirs to do next. */
    private _prompts(): void {
        const g = this.game;
        for (const t of this._mine) {
            for (const p of t.pilots) {
                const seat = p.c.playerIndex ?? 1;
                const runs = !t.finished && this._pilot(t, t.leg) === p && t.holder !== null;
                const next = !t.finished && t.leg < 3 && this._pilot(t, t.leg + 1) === p;
                const solo = t.pilots.length === 1;
                const stage = t.swap.stage;
                let cues: string[] = [];
                let text = "";
                if (this._phase === "marks") {
                    if (runs) ((cues = ["left", "right"]), (text = solo ? say("Wait for the gun, then find the beat") : say("Wait for the gun. You lead off")));
                    else ((cues = ["action"]), (text = next ? say("{action} as they hit the tape. You're next") : say("Your leg is coming. {action} makes a noise")));
                } else if (this._phase === "race" && !t.finished && !t.fault) {
                    if (stage === "stick" && (runs || next)) ((cues = ["action"]), (text = solo ? say("{action} as the hands meet") : say("Both of you: {action} together")));
                    else if (next && stage === "wait" && (!runs || t.squad[t.leg % t.squad.length].s > 100 * t.leg + 45)) ((cues = ["action"]), (text = solo ? say("{action} in the bright band: your partner goes") : say("{action} in the bright band, and go")));
                    else if (next && stage === "go") ((cues = ["action"]), (text = say("Wait for the shout. Hand back")));
                    else if (runs) ((cues = t.leg === 3 ? ["left", "right", "action"] : ["left", "right"]), (text = t.leg === 3 ? say("Bring it home. {action} to dip at the line") : say("Tap on the beat")));
                    else ((cues = ["action"]), (text = t.leg >= 3 || !this._stillToRun(t, p) ? say("Your part is done. {action} to shout for them") : say("Your leg is coming. {action} makes a noise")));
                }
                if (text.includes("{action}")) cues = cues.filter((c) => c !== "action");
                const want = `${cues.join()}|${text}`;
                if (want === p.prompt) continue;
                p.prompt = want;
                if (!text) g.party ? g.hud.hideSeatPrompt(seat) : g.hud.hidePrompt();
                else if (g.party) g.hud.seatPrompt(seat, cues, text);
                else g.hud.prompt(cues, text);
            }
        }
    }

    /** Does this player still have a leg to run? */
    private _stillToRun(t: Team, p: Pilot): boolean {
        for (let k = t.leg + 1; k < 4; k++) if (this._pilot(t, k) === p) return true;
        return false;
    }

    /** The ribbon is there while its owner has something to do with their feet or their nerve. */
    private _showRibbon(p: Pilot, on: boolean): void {
        const key = `stride${p.c.playerIndex ?? 1}`;
        const el = p.ribbon!.el;
        if (on === el.isConnected) return;
        this.game.hud.custom(key, on ? el : null);
    }

    private readonly _tags: Tagged[] = this.game.humans().map((c) => ({ seat: this.game.party ? (c.playerIndex ?? 1) : 0, at: new Vector3() }));

    /** Everyone's badge in a party; on your own, which of that crowd in the box is yours. */
    public override tagged(): readonly Tagged[] {
        if (this._phase !== "race") return [];
        if (!this.game.party) {
            const t = this._mine[0];
            const star = this._star(t);
            if (!star.with || t.fault) return [];
            this._tags[0].at.copyFrom(star.b.a.position);
            this._tags[0].at.y += star.b.a.dims.height * 0.94 + 0.3;
            return this._tags;
        }
        const out: Tagged[] = [];
        for (const t of this._mine)
            for (const b of t.squad) {
                if (!b.c.isPlayer || !b.a.visible || b.part === "off") continue;
                const tag = this._tags[(b.c.playerIndex ?? 1) - 1];
                tag.at.copyFrom(b.a.position);
                tag.at.y += b.a.dims.height * (b.part === "wait" ? 0.86 : 1) + 0.3;
                out.push(tag);
            }
        return out;
    }

    // ------------------------------------------------------------------ the picture
    /** Who the camera is with on this team: whoever has it, or whoever is waiting for it once that is the story. */
    private _star(t: Team): { b: Body; with: Body | null } {
        const run = t.squad[t.leg % t.squad.length];
        if (t.leg < 3 && !t.finished) {
            const next = t.squad[(t.leg + 1) % t.squad.length];
            const gap = next.s - run.s;
            if (next !== run && (next.part === "go" || (next.part === "wait" && gap < GO.show + 3 && gap > -2))) return { b: next, with: run };
        }
        return { b: run, with: null };
    }

    private _cutTo: Body | null = null;

    private _shot(): { position: Vector3; target: Vector3; fov: number } {
        const g = this.game;
        const teams = this._mine.length ? this._mine : this._teams.slice(0, 1);
        const live = teams.filter((t) => !t.finished);
        const pool = live.length ? live : teams;
        const at = (t: Team) => this._star(t).b.s;
        const lead = pool.reduce((a, b) => (at(b) > at(a) ? b : a));
        const star = this._star(lead);
        const pack = pool.filter((t) => at(lead) - at(t) < PACK);
        const lanes = pack.map((t) => t.lane);
        const lane = (Math.min(...lanes) + Math.max(...lanes)) / 2;
        const wide = Math.max(...lanes) - Math.min(...lanes);
        const back = pack.length > 1 ? at(lead) - Math.min(...pack.map(at)) : 0;
        const s = star.b.s - back * 0.5;
        const p = lapAt(lane, s);
        const speed = clamp((star.b.v - 2) / 9, 0, 1);
        const left = LENGTH - s;
        // a cut to the next box, as the director would; everything else is one long move
        if (star.with && this._cutTo !== star.b) {
            this._cutTo = star.b;
            this._snap = 2;
        } else if (!star.with) this._cutTo = null;
        if (left < 15 && left > -3 && !this._order.length) {
            const near = 1 - clamp(left / 15, 0, 1);
            return { position: new Vector3(TRACK.finishX + 6.2, 1.5 + 0.5 * (pack.length - 1), laneZ(8) + 2.9), target: new Vector3(p.x - 0.2, 0.94, p.z), fov: 0.42 + 0.105 * near + 0.04 * wide };
        }
        const extra = back * 0.35 + wide * 0.8;
        const ahead = 3.85 + (star.with ? 1.5 : 0) + extra * 0.4;
        const out = 4.5 + extra;
        const look = lapAt(lane, s + 0.6 + 1.5 * speed);
        // (the stands come no closer than this)
        const room = laneZ(8) + 3.2 - laneZ(lane);
        const o = Math.min(out, room);
        const y = 1.95 + extra * 0.25 + (star.with ? 0.3 : 0);
        const position = new Vector3(p.x + p.tx * ahead + p.nx * o, y, p.z + p.tz * ahead + p.nz * o);
        if (star.with) {
            // the one waiting, the one coming, and everything between them: look half-way, open as wide as that takes
            const from = this._snap ? position : g.cam.position;
            const faces = pack.flatMap((t) => [this._star(t).b, this._star(t).with ?? this._star(t).b]).map((b) => {
                const q = lapAt(laneOf(pack, b), b.s);
                return Math.atan2(q.x - from.x, q.z - from.z);
            });
            const a0 = faces[0];
            const turn = faces.map((a) => Math.atan2(Math.sin(a - a0), Math.cos(a - a0)));
            const lo = Math.min(...turn);
            const hi = Math.max(...turn);
            const mid = a0 + (lo + hi) / 2;
            const reach = 7;
            return {
                position,
                target: new Vector3(from.x + Math.sin(mid) * reach, 0.95, from.z + Math.cos(mid) * reach),
                fov: clamp(2 * Math.atan(Math.tan(Math.min(1, (hi - lo) / 2 + 0.2)) / (innerWidth / innerHeight)), 0.6, 1.05),
            };
        }
        return { position, target: new Vector3(look.x, 0.95, look.z), fov: 0.7 + 0.12 * speed + 0.03 * extra };
    }

    private _snap = 0;

    // ------------------------------------------------------------------ tick
    protected tick(dt: number): void {
        const g = this.game;
        if (this._phase !== "race" && this._phase !== "post") return;
        if (this._phase === "race") this._raceTime = this.time - this._gun;
        // the best thing that went wrong is kept: the tape stops once it has all of it
        if (this._oops && g.replay.recording && g.replay.time > this._oops.at + 3.6) g.replay.stop();
        if (g.party && this._lineAt !== null && g.replay.recording && g.replay.time > this._lineAt + 1) g.replay.stop();
        for (const t of this._teams) this._team(t, dt);
        if (this._crossed.length) {
            this._crossed.sort((a, b) => a.time - b.time);
            for (const t of this._crossed) {
                this._order.push(t);
                this._home(t);
            }
            this._crossed.length = 0;
        }
        if (this._snap > 0 && this._phase === "race") {
            this._snap--;
            g.cam.snap();
        }
        this._see();
        if (this._phase !== "race") return;
        this._prompts();
        for (const t of this._mine) for (const p of t.pilots) this._pilotTick(t, p, dt);
        const mine = this._mine[0];
        const shown = !g.party && mine?.finished ? mine.time : this._raceTime;
        const text = shown.toFixed(2);
        if (text !== this._clockText) {
            this._clockText = text;
            g.hud.clock(text, say("TIME"));
            if (Math.floor(shown * 10) !== Math.floor((shown - dt) * 10)) g.stadium.drawClock(g.stadium.finishClock, shown.toFixed(1));
        }
        const first = (mine && !mine.finished ? mine : this._teams.find((t) => !t.finished)) ?? this._teams[0];
        this._map?.update(this._teams.map((t) => Math.min(LENGTH + 4, this._at(t))), Math.min(4, first.leg + 1));
        this._runningOrder(dt);
        this._commentate();
        this._photo();
    }

    /** Where a team is on the lap: whoever has it, or whoever is going to have to go and get it. */
    private _at(t: Team): number {
        return t.finished ? LENGTH + (4 - this._order.indexOf(t)) * 0.1 : t.squad[t.leg % t.squad.length].s;
    }

    /** Sixteen legs of a lap are not all in the picture: whoever is a long way off waits out of sight. */
    private _see(): void {
        const cam = this.game.cam.position;
        for (const t of this._teams)
            for (const b of t.squad) {
                const d = Math.hypot(b.a.position.x - cam.x, b.a.position.z - cam.z);
                b.a.setVisible(b.part !== "off" && d < FAR && (d > 1.9 || this._phase === "post"));
            }
    }

    private _pilotTick(t: Team, p: Pilot, dt: number): void {
        const g = this.game;
        const runs = !t.finished && this._pilot(t, t.leg) === p;
        const next = !t.finished && t.leg < 3 && this._pilot(t, t.leg + 1) === p;
        const out = t.leg < 3 ? t.squad[(t.leg + 1) % t.squad.length] : null;
        const inn = t.squad[t.leg % t.squad.length];
        const gap = out ? out.s - inn.s : Infinity;
        const ready = out?.part === "wait" || out?.part === "go";
        const near = next && ready && (t.swap.stage !== "wait" || gap < GO.show + 6);
        this._showRibbon(p, !t.finished && (runs || near));
        const ribbon = p.ribbon!;
        const legs = p.legs;
        if (legs && !t.finished) {
            const v = runs ? inn.v : (out?.v ?? 0);
            ribbon.update(dt, legs, say("{n} km/h", { n: (v * 3.6).toFixed(0) }));
        }
        // the gauge: how far off they are, and the band to go in
        if (next && ready && t.swap.stage === "wait" && gap < GO.show && !t.fault) {
            const pos = (m: number) => (GO.show - m) / (GO.show - 4);
            const { from, to } = goBand(g.hype.windowFor(p.c));
            if (!ribbon.hasGauge("go"))
                ribbon.gauge("go", say("Go"), [
                    [0, pos(GO.wild), "danger"],
                    [pos(GO.wild), pos(from), "ok"],
                    [pos(from), pos(to), "sweet"],
                    [pos(to), pos(GO.slow), "ok"],
                    [pos(GO.slow), 1, "danger"],
                ]);
            ribbon.setGauge("go", pos(gap), gap <= from && gap >= to ? "sweet" : gap < GO.slow ? "danger" : "");
        } else ribbon.hideGauge("go");
        // the shout, and the beat they both press on: the same gauge in front of each of them
        const mine = runs && !next ? t.swap.errIn : t.swap.errOut;
        if (t.swap.stage === "stick" && (runs || next) && mine === null) {
            const age = this.time - t.swap.at;
            const w = Math.max(1, g.hype.windowFor(p.c));
            const pos = (s: number) => clamp(s / HANDS, 0, 1);
            if (!ribbon.hasGauge("hands"))
                ribbon.gauge("hands", say("Now"), [
                    [pos(STICK - SWAP.good * w), pos(STICK - SWAP.perfect * w), "ok"],
                    [pos(STICK - SWAP.perfect * w), pos(STICK + SWAP.perfect * w), "sweet"],
                    [pos(STICK + SWAP.perfect * w), pos(STICK + SWAP.good * w), "ok"],
                ]);
            ribbon.setGauge("hands", pos(age), Math.abs(age - STICK) <= SWAP.perfect * w ? "sweet" : "");
        } else ribbon.hideGauge("hands");
        // the last fifteen metres
        const leftToGo = LENGTH - inn.s;
        if (runs && t.leg === 3 && !t.finished && leftToGo < 15 && !t.dipUsed) {
            if (!ribbon.hasGauge("dip")) {
                const v = Math.max(6, inn.v);
                const a0 = 1 - (v * DIP_PEAK[1]) / 15;
                const a1 = 1 - (v * DIP_PEAK[0]) / 15;
                ribbon.gauge("dip", say("Dip"), [
                    [a0 - 0.1, a0, "ok"],
                    [a0, a1, "sweet"],
                ]);
            }
            ribbon.setGauge("dip", 1 - leftToGo / 15);
        } else if (t.finished) ribbon.hideGauge("dip");
        // nothing to do but shout: a noise each, because it is a sofa
        p.quiet -= dt;
        if (g.party && !runs && !near && p.quiet <= 0 && g.controls(p.c).pressed("action")) {
            p.quiet = 0.19;
            g.audio.noisemaker(p.c.playerIndex as Seat);
            g.stadium.crowd.cheer(0.12, 0.1);
        }
        g.hud.touch(["l", "r", "a"], runs && t.leg === 3 ? say("DIP") : say("GO"));
    }

    // ------------------------------------------------------------------ one team, one tick
    private _team(t: Team, dt: number): void {
        if (this._phase === "post" && t.finished && t.holder?.v === 0) return;
        const inn = t.squad[t.leg % t.squad.length];
        const out = t.leg < 3 ? t.squad[(t.leg + 1) % t.squad.length] : null;
        // whoever has just handed over jogs to a stop, and then turns up at the next box
        for (const b of t.squad) if (b.part === "eased") this._easeOff(t, b, dt);
        if (t.fault) this._faulty(t, dt);
        else if (t.finished) {
            inn.v *= Math.exp(-dt * 0.9);
            if (inn.v < 0.6) inn.v = 0;
            inn.s += inn.v * dt;
            this._stand(t, inn);
            this._legsOf(t, inn, dt, null);
            if (inn.v === 0 && t.turnTo === undefined) this._stopped(t, inn);
        } else {
            const rails = t.swap.stage === "stick" && !!out;
            if (!rails) this._run(t, inn, dt);
            if (out && !t.finished) this._exchange(t, inn, out, dt);
        }
        t.juggling = Math.max(0, t.juggling - dt);
        this._baton(t, dt);
        if (t.dip > 0) t.dip = Math.max(0, t.dip - dt);
    }

    /** With the baton, flat out. */
    private _run(t: Team, b: Body, dt: number): void {
        const g = this.game;
        const p = this._pilot(t, t.leg);
        const raceT = this.time - this._gun;
        const others = this._teams.filter((o) => o !== t && !o.finished);
        if (p) {
            const ctl = g.controls(p.c);
            const legs = (p.legs ??= this._legs(p));
            legs.window = g.hype.windowFor(p.c);
            legs.lag = g.lag;
            const left = !ctl.bot && ctl.pressed("left");
            const right = !ctl.bot && ctl.pressed("right");
            ctl.consumeMash();
            if (!t.started) {
                // the first tap after the gun; nobody is left in the blocks for ever
                if (raceT >= t.reaction && (ctl.bot || left || right || raceT > 2.5)) {
                    t.started = true;
                    if (left || right) legs.begin();
                    b.slip = 0;
                    const early = t.reaction > 0.3;
                    g.hud.popup(`${this._tag(p.c)}${say(early ? "Caught leaning" : raceT < 0.2 ? "Flyer! {s}" : "Away {s}", { s: raceT.toFixed(2) })}`, g.shoutX(p.c), 62, early ? TONE.warn : raceT < 0.2 ? TONE.great : TONE.good);
                } else return;
            } else {
                const held = t.juggling > 0 ? 0.85 : 1;
                for (const e of legs.update(dt, { left, right, lean: false }, { effort: held, leanAllowed: false })) this._stride(p, e);
                // everyone else is home, or they have put the pad down: the race goes on without being asked
                const floor = !others.length ? 9 : 3.4;
                if (legs.speed < floor) legs.speed = Math.min(floor, legs.speed + dt * 9);
            }
            b.v = legs.speed * g.hype.speedFor(p.c);
            if (!g.party) {
                g.hud.litKey("left", ctl.down("left"), ctl.channel);
                g.hud.litKey("right", ctl.down("right"), ctl.channel);
            }
            if (t.leg === 3 && ctl.pressed("action") && !t.dipUsed && LENGTH - b.s < 15 && !ctl.bot) this._dip(t, b, p);
            if (t.leg === 3 && ctl.bot && !t.dipUsed && LENGTH - b.s < b.v * (0.27 - slipAt("dip"))) this._dip(t, b, p);
        } else {
            if (!t.started) {
                if (raceT < t.reaction) return;
                t.started = true;
            }
            const c = b.c;
            // the legs differ: a starter gets away, a closer is the one you do not want behind you on the anchor
            let to = t.vmax + (c.skill - t.less - 0.6) * 1.1 + (t.leg === 0 ? trait(c, "start") * 0.12 : t.leg === 3 ? trait(c, "finish") * 0.16 : 0);
            if (t.juggling > 0) to *= 0.86;
            to *= this._drama(t);
            b.v += (to - b.v) * (1 - Math.exp(-dt / (t.leg === 0 && b.s < 60 ? 1.2 : 0.85)));
            if (t.leg === 3 && !t.dipUsed && LENGTH - b.s < b.v * (0.22 + 0.12 * (1 - c.skill) * chance())) this._dip(t, b, null);
        }
        const from = b.s;
        b.s += b.v * dt;
        if (t.leg === 3) {
            const hit = crossing(LENGTH - from, b.v, dt, t.dip);
            if (hit) {
                t.time = this.time - this._gun - dt + hit.offset;
                t.finished = true;
                this._split(t, p, t.time - t.legAt);
                this._crossed.push(t);
                if (hit.gain > 0.02 && p) {
                    g.hud.popup(`${this._tag(p.c)}${say(hit.gain > 0.04 ? "PERFECT DIP −{s} s" : "Dip −{s} s", { s: hit.gain.toFixed(3) })}`, g.shoutX(p.c), 48, hit.gain > 0.04 ? TONE.great : TONE.good);
                    if (hit.gain > 0.04 && this.isP1(p.c)) this.bump("perfectDips");
                }
            }
        }
        this._stand(t, b);
        this._legsOf(t, b, dt, p);
    }

    private _dip(t: Team, b: Body, p: Pilot | null): void {
        t.dip = DIP_LEN;
        t.dipUsed = true;
        t.dipFrom = LENGTH - b.s;
        b.a.anim.overlay("dip", "dip", { mask: "upper", fade: 0.08 });
        p?.ribbon?.setGauge("dip", 1 - t.dipFrom / 15, "go");
        this.game.fx.later(DIP_LEN, () => b.a.anim.overlay("dip", null, { fade: 0.2 }));
    }

    /** The pack is drawn gently towards a lone player on Easy and Normal, and never on the home straight. */
    private _drama(t: Team): number {
        const me = this._mine[0];
        if (this.game.party || pureRacing(this.game) || !me || me.finished) return 1;
        const s = this._at(t);
        const k = clamp((s - 20) / 30, 0, 1) * clamp((330 - s) / 20, 0, 1);
        return 1 + k * clamp((this._at(me) - s) * 0.005, -0.03, 0.022);
    }

    /** Legs, lean and footsteps for whoever is running. */
    private _legsOf(t: Team, b: Body, dt: number, p: Pilot | null): void {
        const g = this.game;
        const a = b.a;
        const legs = p?.legs;
        const pr = a.anim.params;
        if (b.v < 0.3) return;
        if (legs && b.part === "run" && !t.finished) {
            // the feet land on the beat; if they did not when the baton came, they are eased onto it
            const beat = (legs.steps - 1) / 2;
            b.slip *= Math.exp(-dt * 7);
            pr.phase = beat + b.slip;
            pr.strideDistance = (2 * b.v) / legs.cadence;
            const n = Math.floor(legs.steps) + 1;
            const vol = 0.6 + (b.v / 12) * 0.6;
            g.beat(`step:${p.c.id}:${t.leg}:${n}`, (n - legs.steps) / legs.cadence, (at) => g.audio.step(vol, at, g.party ? p.c.playerIndex : undefined));
        } else {
            pr.strideDistance = runStrideLength(b.v);
            pr.phase += (b.v * dt) / pr.strideDistance;
        }
        pr.speed = clamp(b.v / 10.5, 0, 1);
        pr.drive = clamp(1 - (b.s - 100 * t.leg) / 16, 0, 1) * (t.leg === 0 ? 0.6 : 0.25);
        // into the bend
        const p0 = lapAt(t.lane, b.s);
        const p1 = lapAt(t.lane, b.s + 0.5);
        const turn = Math.hypot(p1.tx - p0.tx, p1.tz - p0.tz) > 1e-4 ? 1 : 0;
        a.bank += ((turn * -0.1 * (b.v * b.v)) / 121 - a.bank) * (1 - Math.exp(-dt * 4));
        a.play("run", { fade: t.finished ? 0.4 : 0.2 });
        if (p && !t.finished) {
            a.effort = clamp((b.v / 10) * 0.9, 0, 1);
            const want = t.leg === 3 && LENGTH - b.s < 14 ? "gasp" : "grit";
            if (a.expression !== want && a.expression !== "wince" && a.expression !== "shock" && b.v > 3) a.setExpression(want);
        }
        const step = Math.floor(pr.phase * 2);
        if (step !== b.lastFoot) {
            b.lastFoot = step;
            if (g.wet && b.v > 4 && a.visible) g.fx.burst("dust", new Vector3(a.position.x, 0.05, a.position.z), 3, 0.1, 0.6);
        }
    }

    private _stride(p: Pilot, e: StrideEvent): void {
        const g = this.game;
        if (e.kind === "plant") {
            p.ribbon?.result(e.beat, e.grade, e.err);
            const ok = e.grade === "perfect" || e.grade === "good";
            g.buzz(ok ? "step" : "scuff", p.c);
            if (e.grade === "perfect" && this.isP1(p.c)) this.bump("perfectSteps");
            if (e.grade === "miss" || e.grade === "double") g.audio.step(0.18);
            p.scuffs = ok ? 0 : p.scuffs + 1;
        } else if (e.kind === "groove" && e.on) {
            g.hud.popup(`${this._tag(p.c)}${say("In the groove!")}`, g.shoutX(p.c), 70, TONE.great);
            g.hype.add(0.5, p.c);
            if (this.isP1(p.c)) this.bump("grooves");
            g.stadium.crowd.cheer(0.7, 0.35);
        }
    }

    private _easeOff(t: Team, b: Body, dt: number): void {
        b.v *= Math.exp(-dt * (t.fault ? 2.6 : 1.25));
        b.s += b.v * dt;
        // off the racing line, to the inside
        const floored = t.fault?.kind === "drop";
        b.side += ((floored ? -0.62 : -0.35) - b.side) * (1 - Math.exp(-dt * (floored ? 9 : 1.2)));
        if (b.v > 1.1) {
            this._stand(t, b);
            b.a.anim.params.strideDistance = runStrideLength(b.v);
            b.a.anim.params.phase += (b.v * dt) / b.a.anim.params.strideDistance;
            b.a.anim.params.speed = clamp(b.v / 10.5, 0, 1);
            b.a.play("run", { fade: 0.3 });
        } else {
            b.v = 0;
            if (b.a.anim.current === "run") b.a.play(chance() < 0.5 ? "tired" : "clap", { fade: 0.4 });
        }
        const now = t.squad[t.leg % t.squad.length];
        if (now.s - b.s < 30) return;
        // the next box, if there is one with their name on it
        for (let k = t.leg + 1; k < 4; k++) {
            if (t.squad[k % t.squad.length] !== b) continue;
            this._toBox(t, b, k);
            return;
        }
        // or the line, to meet whoever brings it home
        if (now.s > 330 && t.leg === 3) {
            b.s = LENGTH + 5.5 + 1.1 * t.squad.indexOf(b);
            b.side = -1.5;
            b.v = 0;
            b.part = "wait";
            this._stand(t, b, true);
            b.a.heading += Math.PI;
            b.a.play("clap", { fade: 0 });
            b.a.setExpression("joy");
        }
    }

    // ------------------------------------------------------------------ the exchange
    private _exchange(t: Team, inn: Body, out: Body, dt: number): void {
        const g = this.game;
        const sw = t.swap;
        const po = this._pilot(t, t.leg + 1);
        const pi = this._pilot(t, t.leg);
        const gap = out.s - inn.s;
        const end = 100 * sw.k + BOX_AFTER;
        if (out.part !== "wait" && out.part !== "go") return;
        if (sw.stage === "wait") {
            out.a.anim.params.amount = clamp(1 - (gap - 11) / 18, 0, 1);
            if (gap < 45) out.a.lookAt(inn.a.worldPos("head"));
            const window = po ? g.hype.windowFor(po.c) : 1;
            let go = false;
            if (po) {
                const ctl = g.controls(po.c);
                if (ctl.bot) go = gap <= sw.plan.go - 9 * slipAt(`go:${t.leg}`);
                else {
                    go = gap < GO.show && ctl.pressed("action");
                    // on Easy a friend in the crowd gives them a shove
                    if (!go && difficultyFactor(g) === 0 && gap <= GO.slow) go = true;
                }
            } else go = gap <= sw.plan.go;
            if (go) this._away(t, out, po, gap, window);
            else if (gap <= GO.bump) this._pileUp(t, inn, out);
            return;
        }
        if (sw.stage === "go") {
            const room = end - 1.2 - out.s;
            if (sw.wild) {
                if (room > 0) out.v = away(out.v, dt);
                else {
                    out.v *= Math.exp(-dt * 5.5);
                    if (!sw.stranded) this._stranded(t, out, po);
                }
            } else out.v = away(out.v, dt, easeTo(gap, Math.max(0.5, room), inn.v));
            if (out.v < 0.4 && sw.stranded) out.v = 0;
            out.s += out.v * dt;
            this._stand(t, out);
            this._legsAuto(out, dt);
            const closing = inn.v - out.v;
            if (closing > 0.15 && inReach(out.s - inn.s, closing)) this._stick(t, inn, out, closing);
            return;
        }
        if (sw.stage !== "stick") return;
        // on rails: whatever the legs were doing, the hands meet on the beat
        const age = this.time - sw.at;
        out.v = sw.stranded ? 0 : away(out.v, dt, Math.max(4, ((end - 0.6 - out.s) / Math.max(0.1, STICK + 0.3 - age)) * 1.15));
        out.s += out.v * dt;
        const was = inn.s;
        inn.s = Math.max(inn.s, out.s - closeUp(sw.gap, sw.closing, age));
        inn.v = dt > 0 ? (inn.s - was) / dt : inn.v;
        this._stand(t, out);
        this._stand(t, inn);
        if (!sw.stranded) this._legsAuto(out, dt);
        // the one bringing it in keeps their beat, so that whoever has it next can pick it up
        if (pi?.legs) {
            const ctl = g.controls(pi.c);
            const evs = pi.legs.update(dt, { left: !ctl.bot && ctl.pressed("left"), right: !ctl.bot && ctl.pressed("right"), lean: false }, { leanAllowed: false });
            for (const e of evs) if (e.kind === "plant" && e.grade !== "miss") pi.ribbon?.result(e.beat, e.grade, e.err);
            pi.legs.speed = Math.max(4, inn.v);
        }
        this._legsOf(t, inn, dt, pi);
        this._hands(t, inn, out, pi, po, age);
    }

    private _legsAuto(b: Body, dt: number): void {
        const pr = b.a.anim.params;
        pr.strideDistance = runStrideLength(b.v);
        pr.phase += (b.v * dt) / pr.strideDistance;
        pr.speed = clamp(b.v / 10.5, 0, 1);
        pr.drive = clamp(1 - b.v / 7, 0, 1) * 0.7;
        if (b.v > 0.8) b.a.play("run", { fade: 0.16 });
    }

    /** They're off: too early, too late, or bang on the tape. */
    private _away(t: Team, out: Body, po: Pilot | null, gap: number, window: number): void {
        const g = this.game;
        const grade = goGrade(gap, window);
        const sw = t.swap;
        sw.stage = "go";
        out.part = "go";
        out.v = 0.8;
        out.a.lookAt(null);
        out.a.squash(0.12);
        out.a.setExpression("effort");
        if (!po) return;
        if (t.pilots.length > 1) {
            // their own legs under them from the first stride: the beat is already running
            po.legs = this._legs(po);
            po.legs.eff = 0.75;
        }
        const px = g.shoutX(po.c);
        g.buzz("plant", po.c, 0.6);
        g.audio.whoosh(1.2, 0.25);
        const metres = gap - (GO.from + GO.to) / 2;
        const off = Math.abs(metres) / Math.max(7, t.squad[t.leg % t.squad.length].v);
        const words = { wild: say("WAY too early"), early: say("Early"), perfect: say("ON THE TAPE"), late: say("Late"), asleep: say("WAKE UP") }[grade];
        g.hud.popup(`${this._tag(po.c)}${words}${grade === "perfect" ? "" : say(" {what}{n} s", { what: metres > 0 ? "−" : "+", n: off.toFixed(2) })}`, px, 58, grade === "perfect" ? TONE.great : grade === "early" ? TONE.good : TONE.warn);
        if (grade === "perfect") {
            g.audio.perfect();
            g.hype.add(0.4, po.c);
            if (this.isP1(po.c)) this.bump("perfectGo");
            out.v = 1.6;
        }
        // nobody was near: they will not look round until the box runs out
        if (grade === "wild" && !this._done.has(`ran${t.i}`)) {
            sw.wild = true;
            this._done.add(`ran${t.i}`);
            g.commentary.say(g.commentary.pick([say("They've gone! They have gone without it!"), say("That is very early indeed.")]), 3, 2);
        }
    }

    /** "Stick!" */
    private _stick(t: Team, inn: Body, out: Body, closing: number): void {
        const g = this.game;
        const sw = t.swap;
        sw.stage = "stick";
        sw.at = this.time;
        sw.gap = out.s - inn.s;
        sw.closing = closing;
        const back = { mask: "upper", fade: 0.22 } as const;
        if (!sw.stranded) out.a.anim.overlay("swap", "reachBack", back);
        inn.a.anim.overlay("swap", "reachOn", { ...back, fade: 0.4 });
        for (const p of new Set([this._pilot(t, t.leg), this._pilot(t, t.leg + 1)])) {
            if (!p) continue;
            // two notes up to the one they press on
            for (let i = 0; i < 3; i++) g.beat(`stick:${t.i}:${sw.k}:${i}`, 0.001 + (STICK * i) / 2, (at) => g.audio.blip([0.9, 0.9, 1.35][i], at));
            break;
        }
    }

    private _hands(t: Team, inn: Body, out: Body, pi: Pilot | null, po: Pilot | null, age: number): void {
        const g = this.game;
        const sw = t.swap;
        const press = (p: Pilot | null): number | null => {
            if (!p) return age >= STICK + Math.max(0, sw.plan.err) ? sw.plan.err : null;
            const ctl = g.controls(p.c);
            const off = sw.plan.err * 0.45 + slipAt(`hand:${t.leg}:${p === pi ? "in" : "out"}`);
            if (ctl.bot) return age >= STICK + off ? off : null;
            const err = age - g.lag - STICK;
            // (a hand that is out far too soon is not a hand at all: it can still come back)
            return ctl.pressed("action") && err > -0.4 ? err : null;
        };
        const one = pi === po;
        if (sw.errIn === null) {
            sw.errIn = press(pi);
            if (one) sw.errOut = sw.errIn;
            else if (sw.errIn !== null && pi) this._reached(pi, sw.errIn);
        }
        if (!one && sw.errOut === null) {
            sw.errOut = press(po);
            if (sw.errOut !== null && po) this._reached(po, sw.errOut);
        }
        const late = age - g.lag > STICK + SWAP.last * Math.max(1, g.hype.windowFor((po ?? pi)?.c ?? null));
        if ((sw.errIn === null || sw.errOut === null || age < STICK) && !late) return;
        const errs = one ? [sw.errIn ?? Infinity] : [sw.errIn ?? Infinity, sw.errOut ?? Infinity];
        const window = po || pi ? Math.max(...[po, pi].filter((p) => !!p).map((p) => g.hype.windowFor(p!.c))) : 1;
        this._handOver(t, inn, out, pi, po, swapGrade(errs, window));
    }

    private _reached(p: Pilot, err: number): void {
        const ms = Math.round(err * 1000);
        this.game.hud.popup(`${this._tag(p.c)}${say("{what2}{n} ms", { what2: ms > 0 ? "+" : "−", n: Math.abs(ms) })}`, this.game.shoutX(p.c), 66, Math.abs(err) < SWAP.good ? TONE.good : TONE.warn);
        this.game.buzz("plant", p.c, 0.5);
    }

    private _handOver(t: Team, inn: Body, out: Body, pi: Pilot | null, po: Pilot | null, r: ReturnType<typeof swapGrade>): void {
        const g = this.game;
        const who = po ?? pi;
        let grade: SwapGrade = r.grade;
        // the machine's teams drop one now and then, but never two in a race
        if (!who && grade === "drop") {
            if (this._dropped || chance() < 0.5) grade = "juggle";
            else this._dropped = true;
        }
        t.swap.stage = "done";
        const now = this.time - this._gun;
        this._split(t, pi, now - t.legAt);
        t.legAt = now;
        t.leg++;
        t.holder = out;
        out.part = "run";
        inn.part = "eased";
        inn.a.anim.overlay("swap", null, { fade: 0.25 });
        out.a.anim.overlay("swap", null, { fade: 0.2 });
        inn.a.setExpression(grade === "drop" ? "shock" : "gasp", 1.5, "happy");
        if (po) {
            const legs = (po.legs ??= this._legs(po));
            legs.eff = CARRY[grade];
            legs.speed = Math.max(1.5, out.v / g.hype.speedFor(po.c));
            // the feet are wherever they are: the beat takes them over from there
            const beat = (legs.steps - 1) / 2;
            const off = out.a.anim.params.phase - beat;
            out.slip = off - Math.round(off * 2) / 2;
        }
        if (isFinite(r.apart)) t.swaps.push(r.apart);
        if (t.leg < 3) t.swap = this._swap(t.leg + 1);
        if (who) this._verdict(t, out, who, grade, r, pi !== po && !!pi && !!po);
        else if (grade === "juggle") t.juggling = 0.55;
        if (grade === "drop") this._drop(t, out);
    }

    /** What the hands made of it, with the number that decided it. */
    private _verdict(t: Team, out: Body, who: Pilot, grade: SwapGrade, r: { worst: number; apart: number }, shared: boolean): void {
        const g = this.game;
        const cm = g.commentary;
        const stranded = out.v < 3;
        const n = isFinite(r.apart) ? say(shared ? "{s} s apart" : "{s} s out", { s: r.apart.toFixed(2) }) : say("Nobody there");
        const party = g.party && t.pilots.length === 1 ? this._tag(who.c) : "";
        const stamp = (what: string, tone: string) => {
            this.logDecision(who.c, `Swap ${t.leg}: ${n}`, what);
            g.hud.stamp(`${party}${n}`, { sub: what, tone, size: "md", ms: 1500 });
        };
        const credit = (hype: number) => t.pilots.forEach((p) => g.hype.add(hype, p.c));
        const p1 = t.pilots.some((p) => this.isP1(p.c));
        switch (grade) {
            case "perfect":
                stamp(stranded ? say("Perfect hands. From a standing start") : say("Perfect hands. It never slowed down"), TONE.great);
                g.audio.perfect();
                g.impact("light");
                g.fx.burst("sparkle", out.a.position.add(new Vector3(0, 1, 0)), 14, 0.3);
                credit(0.9);
                this._best = { at: g.replay.time, t, b: out };
                g.replay.mark(say("PERFECT HANDS"), { cam: "close", slow: 0.26, at: -0.1, core: 0.8 });
                if (p1) this.bump("perfectSwaps");
                g.stadium.crowd.cheer(1, 0.4);
                cm.say(cm.pick([say("Oh, that is beautiful. Hand to hand, not a flicker."), say("Perfect! You could not post a letter through that gap."), say("Like a relay team! Which they are, I suppose.")]), 3);
                break;
            case "good":
                stamp(say("Safely across"), TONE.good);
                g.audio.blip(1.2);
                credit(0.4);
                g.stadium.crowd.cheer(0.6, 0.3);
                break;
            case "juggle":
                stamp(say("Fumbled it, and kept it"), TONE.warn);
                t.juggling = 0.62;
                out.a.anim.overlay("juggle", "juggle", { mask: "upper", fade: 0.06, speed: 1.1 });
                g.fx.later(0.62, () => out.a.anim.overlay("juggle", null, { fade: 0.18 }));
                out.a.setExpression("surprised", 0.8, "grit");
                if (p1) this.bump("fumbles");
                if (!this._done.has(`hot${t.i}`)) {
                    this._done.add(`hot${t.i}`);
                    this._blooper(t, out, who.c, "hotPotato", { cam: "close", slow: 0.3, at: -0.1, hold: 1.4, core: 0.8 });
                }
                break;
            case "drop":
                stamp(isFinite(r.worst) ? say("It's on the floor. Go back for it!") : shared ? say("Press together, on the third note") : say("Press as the hands meet, on the third note"), TONE.bad);
                if (p1) this.bump("drops");
                break;
        }
        if (grade === "perfect" || grade === "good") if (this._pilots.length === 1) g.hud.slate(say("Leg {n} of 4", { n: t.leg + 1 }), callName(out.c), 1100);
    }

    private _split(t: Team, p: Pilot | null, seconds: number): void {
        if (!p) return;
        p.best = Math.min(p.best, seconds);
        const seat = p.c.playerIndex ?? 1;
        this._legTimes[seat] = Math.min(this._legTimes[seat], seconds);
        if (this.isP1(p.c)) this.stats.leg = p.best;
        this.logDecision(p.c, `Leg ${t.leg + 1}: ${seconds.toFixed(2)} s`, "");
    }

    // ------------------------------------------------------------------ when it goes wrong
    private _blooper(t: Team, b: Body, c: Competitor, id: BlooperId, shot: Parameters<typeof this.mishap>[2] = {}): void {
        const g = this.game;
        this.mishap(id, c, shot);
        g.hud.popup(`${this._tag(c)}${say(BLOOPERS[id].name)}!`, g.shoutX(c), 55, TONE.bad);
        g.hype.add(-0.4, c);
        // the tape stops after the first good one; a dropped baton beats anything
        const rank = (x: BlooperId) => (x === "hotPotato" ? 0 : 1);
        if (!this._oops || (g.replay.recording && rank(id) > rank(this._oops.id))) this._oops = { at: g.replay.time, t, b, c, id };
    }

    /** On the floor. Whoever dropped it goes back for it, because those are the rules. */
    private _drop(t: Team, out: Body): void {
        const g = this.game;
        t.fault = { kind: "drop", t: 0, got: false };
        t.holder = null;
        t.loose = { s: out.s - 0.4, y: 0.95, v: Math.max(1.5, out.v * 0.62), vy: 2.4, side: 0.12, roll: 0 };
        out.a.setExpression("shock", 2.5, "effort");
        out.a.play("windmill", { fade: 0.12, restart: true });
        g.audio.clank();
        g.audio.aww();
        const p = this._pilot(t, t.leg);
        if (p) {
            g.buzz("crash", p.c);
            this._blooper(t, out, p.c, "butterfingers", { cam: "close", slow: 0.34, at: -0.1, hold: 1.8, core: 1.2 });
        } else g.commentary.say(g.commentary.pick([say("{name} has dropped it! Lane {lane} is on its hands and knees.", { name: shortName(out.c.name), lane: t.lane }), say("Baton down in lane {lane}! Oh dear, oh dear.", { lane: t.lane })]), 4, 3);
    }

    /** Nobody went. The one coming in found out the hard way. */
    private _pileUp(t: Team, inn: Body, out: Body): void {
        const g = this.game;
        t.fault = { kind: "pile", t: 0, got: false };
        t.holder = null;
        t.loose = { s: inn.s + 0.6, y: 1.2, v: 2.6, vy: 7.4, side: 0, roll: 0 };
        inn.v *= 0.62;
        inn.a.play("bellySlide", { fade: 0.06, restart: true });
        inn.a.setExpression("wince", 1.6, "sad");
        out.part = "go";
        out.v = 3.1;
        out.a.lookAt(null);
        out.a.play("roll", { fade: 0.06, restart: true });
        out.a.setExpression("surprised", 1.4, "effort");
        g.audio.aww();
        g.impact("medium");
        g.fx.burst("dust", new Vector3(out.a.position.x, 0.3, out.a.position.z), 14, 0.3);
        const p = this._pilot(t, t.leg + 1);
        if (!p) return;
        g.buzz("crash", p.c);
        if (this.isP1(p.c)) this.bump("drops");
        this._blooper(t, out, p.c, "pileUp", { cam: "close", slow: 0.34, hold: 2, core: 1.3 });
        g.hud.stamp(say("Nobody went"), { sub: say("Press as they reach the bright band"), tone: TONE.bad, size: "md", ms: 1600 });
    }

    /** Out of box, and nothing in the hand. */
    private _stranded(t: Team, out: Body, po: Pilot | null): void {
        t.swap.stranded = true;
        out.a.play("windmill", { fade: 0.1, restart: true });
        out.a.setExpression("shock", 2, "effort");
        this.game.fx.later(0.4, () => {
            if (out.part === "go") out.a.play("hurryUp", { fade: 0.15 });
        });
        if (po) this._blooper(t, out, po.c, "ranOff", { cam: "lead", slow: 0.4, hold: 1.8, core: 1.1 });
    }

    private _faulty(t: Team, dt: number): void {
        const g = this.game;
        const f = t.fault!;
        const was = f.t;
        f.t += dt;
        if (f.kind === "drop") {
            const out = t.squad[t.leg % t.squad.length];
            const l = t.loose;
            if (!f.got && l) {
                const d = l.s - out.s;
                if (f.t < 0.55) out.v *= Math.exp(-dt * 3.4);
                else {
                    // back (or on) to wherever it has rolled
                    const to = clamp(d * 3.2, -3.6, 4.2);
                    out.v += (to - out.v) * (1 - Math.exp(-dt * 9));
                    out.a.play("run", { fade: 0.16 });
                    out.a.anim.params.phase += (Math.abs(out.v) * dt) / 1.5;
                    out.a.anim.params.strideDistance = 1.5;
                    out.a.anim.params.speed = 0.4;
                    if (Math.abs(d) < 0.32 && l.y < 0.1) {
                        f.got = true;
                        f.t = 0;
                        out.v = 0;
                        out.a.play("pickUp", { fade: 0.1, restart: true });
                    }
                }
                out.s += out.v * dt;
                this._stand(t, out);
                if (f.t >= 0.55 && out.v < -0.4) out.a.heading += Math.PI;
            } else {
                if (was < 0.36 && f.t >= 0.36) {
                    t.holder = out;
                    t.loose = null;
                    g.audio.blip(0.8);
                }
                if (f.t > 0.62) this._goAgain(t, out);
            }
            return;
        }
        // the pile: one of them slides, the other rolls, and the baton comes down on somebody's head
        const inn = t.squad[t.leg % t.squad.length];
        const out = t.squad[(t.leg + 1) % t.squad.length];
        inn.v *= Math.exp(-dt * 2.1);
        inn.s = Math.min(inn.s + inn.v * dt, out.s - 1.3);
        this._stand(t, inn);
        out.v *= Math.exp(-dt * 1.5);
        out.s += out.v * dt;
        this._stand(t, out);
        if (was < 1.08 && f.t >= 1.08) {
            out.v = 0;
            out.a.play("ready", { fade: 0.18 });
        }
        if (t.loose) {
            // it goes wherever they end up
            t.loose.s += (out.s - t.loose.s) * (1 - Math.exp(-dt * 6));
            if (f.t > 1.1 && t.loose.y <= out.a.dims.height + 0.05 && t.loose.vy < 0) {
                t.loose.vy = 2;
                f.got = true;
                g.audio.comic("bonk");
                out.a.play("bonked", { fade: 0.08, restart: true });
                out.a.squash(-0.2);
                g.fx.later(0.34, () => {
                    t.loose = null;
                    t.holder = out;
                });
            }
        }
        if (f.t < 2.15) return;
        // and off it goes again, a leg further on
        const now = this.time - this._gun;
        this._split(t, this._pilot(t, t.leg), now - t.legAt);
        t.legAt = now;
        t.leg++;
        t.swap.stage = "done";
        if (t.leg < 3) t.swap = this._swap(t.leg + 1);
        inn.part = "eased";
        inn.v = 0;
        inn.a.play("sitDown", { fade: 0.3, restart: true });
        t.loose = null;
        t.holder = out;
        this._goAgain(t, out);
    }

    private _goAgain(t: Team, out: Body): void {
        t.fault = null;
        out.part = "run";
        out.v = 2.6;
        out.a.play("run", { fade: 0.16 });
        out.a.setExpression("effort");
        const p = this._pilot(t, t.leg);
        if (!p) return;
        const legs = t.pilots.length > 1 || !p.legs ? (p.legs = this._legs(p)) : p.legs;
        legs.speed = 2.6;
        legs.eff = 0.55;
        const off = out.a.anim.params.phase - (legs.steps - 1) / 2;
        out.slip = off - Math.round(off * 2) / 2;
        this.game.hud.popup(`${this._tag(p.c)}${say("Go, go, go!")}`, this.game.shoutX(p.c), 58, TONE.good);
    }

    // ------------------------------------------------------------------ the baton
    private _baton(t: Team, dt: number): void {
        const l = t.loose;
        if (!l) return;
        l.vy -= 9.81 * dt;
        l.y += l.vy * dt;
        l.s += l.v * dt;
        l.roll += dt * (4 + l.v * 3);
        if (l.y < 0.035) {
            l.y = 0.035;
            if (l.vy < -0.8) {
                this.game.audio.comic("clatter");
                l.vy *= -0.42;
                l.v *= 0.72;
            } else l.vy = 0;
            l.v *= Math.exp(-dt * 1.9);
        }
    }

    public override afterPose(): void {
        for (const t of this._teams) {
            const m = t.baton;
            const q = m.rotationQuaternion!;
            const l = t.loose;
            if (l) {
                const p = lapAt(t.lane, l.s);
                m.position.set(p.x + p.nx * l.side, l.y, p.z + p.nz * l.side);
                // end over end in the air, on its side along the ground
                const flat = l.y < 0.06;
                Quaternion.RotationYawPitchRollToRef(Math.atan2(p.tx, p.tz) + (flat ? 0 : 0.2), flat ? 0 : l.roll * 2.2, Math.PI / 2, q);
                m.setEnabled(true);
                continue;
            }
            const h = t.holder;
            if (!h) continue;
            m.setEnabled(h.a.visible);
            if (!h.a.visible) continue;
            const node = h.a.node("gripR");
            h.a.worldPos("gripR", m.position);
            this._q.copyFrom(node.absoluteRotationQuaternion);
            this._q.multiplyToRef(HELD, q);
            if (t.juggling > 0) {
                // it is in the air, it is in the other hand, it is in the air again
                const l = h.a.worldPos("gripL");
                const u = 0.5 + 0.5 * Math.sin(t.juggling * 19);
                Vector3.LerpToRef(m.position, l, u, m.position);
                m.position.y += 0.34 * Math.abs(Math.sin(t.juggling * 19 + 1));
                Quaternion.RotationYawPitchRollToRef(h.a.heading, t.juggling * 21, 0.6, q);
            }
        }
    }

    // ------------------------------------------------------------------ the booth, and the order
    private readonly _said = new Set<string>();
    private _leader: Team | null = null;
    private _leaderAt = 0;

    private _commentate(): void {
        const cm = this.game.commentary;
        const once = (key: string, fn: () => void) => {
            if (this._said.has(key)) return;
            this._said.add(key);
            fn();
        };
        const order = this._teams.slice().sort((a, b) => this._at(b) - this._at(a));
        const lead = order[0];
        const name = (t: Team) => (t.pilots.length ? cm.name(t.pilots[0].c) : cm.name(t.squad[t.leg % t.squad.length].c));
        const s = this._at(lead);
        if (s > 30) once("bend", () => cm.say(cm.pick([say("Round the bend they go, and the stagger tells you nothing at all."), say("Do not look at the gaps yet. It is all staggers until they are home.")]), 2, 2.8, "babs"));
        if (lead !== this._leader) {
            if (this._leader && s > 120 && s < 380 && this.time - this._leaderAt > 1.5) cm.say(cm.pick([say("{name} takes over at the front!", { name: name(lead) }), say("And it's lane {lane} in the lead!", { lane: lead.lane })]), 2);
            this._leader = lead;
            this._leaderAt = this.time;
        }
        const gap = this._at(lead) - this._at(order[1]);
        if (s > 318) once("anchor", () => cm.say(gap < 3 ? cm.pick([say("Last leg, and there is nothing in it!"), say("The anchors are away. All four of them can smell it!")]) : cm.pick([say("Last leg! {name} has daylight.", { name: name(lead) }), say("{name} brings it into the straight, clear of the lot of them.", { name: name(lead) })]), 3));
    }

    private _runningOrder(dt: number): void {
        const g = this.game;
        const me = this._mine.length === 1 ? this._mine[0] : null;
        if (!me || me.finished || g.party || this._raceTime < 1) {
            if (this._place) g.hud.hideRacePos();
            this._place = 0;
            return;
        }
        this._posT -= dt;
        if (this._posT > 0) return;
        this._posT = 0.15;
        const order = this._teams.slice().sort((a, b) => this._at(b) - this._at(a));
        const place = order.indexOf(me) + 1;
        const v = 10;
        if (place === 1) g.hud.racePos(1, say("Leads by"), ((this._at(me) - this._at(order[1])) / v).toFixed(2));
        else g.hud.racePos(place, say("Behind lane {lane}", { lane: order[0].lane }), `+${((this._at(order[0]) - this._at(me)) / v).toFixed(2)}`);
        if (this._place && place < this._place) {
            g.audio.blip(place === 1 ? 1.5 : 1.25);
            if (place === 1) g.stadium.crowd.cheer(0.9, 0.4);
        }
        this._place = place;
    }

    private _photo(): void {
        if (this._slow || this._order.length) return;
        const live = this._teams.slice().sort((a, b) => this._at(b) - this._at(a));
        const left = LENGTH - this._at(live[0]);
        const close = this._at(live[0]) - this._at(live[1]) < 1.2 || this._mine.some((t) => t !== live[0] && this._at(live[0]) - this._at(t) < 1.5);
        if (live[0].leg === 3 && left < 3.5 && close) {
            this._slow = true;
            this.game.slowMo(0.25, 0.55);
            this.game.commentary.say(this.game.commentary.pick([say("It's too close to call!"), say("Four hundred metres, and it comes to a chest!")]), 4);
        }
    }

    // ------------------------------------------------------------------ home
    private _home(t: Team): void {
        const g = this.game;
        const cm = g.commentary;
        const place = this._order.length;
        const text = t.time.toFixed(2);
        if (place === 1) {
            const who = list(t.pilots.length ? t.pilots.map((p) => cm.name(p.c)) : this._names(t).split(" & "));
            cm.say(cm.pick([say("{who}, in {text}!", { who, text }), say("It's {who}! {text}, once round and never let go!", { who, text })]), 5, 3.4);
            g.cameraFlashes(80, 2);
            g.audio.cheer(1.1, 3.5);
            g.audio.applause(4, 1);
            g.stadium.crowd.cheer(1.2, 0.5);
            g.stadium.drawClock(g.stadium.finishClock, text);
            if (t.pilots.length) g.stadium.crowd.cardStunt({ kind: "nation", nation: t.pilots[0].c.nation }, 7);
            g.hud.custom("lap", null);
        }
        if (place === 2 && t.time - this._order[0].time < 0.03) g.hud.stamp(say("Photo finish"), { tone: TONE.info, size: "md", ms: 1600 });
        if (t.pilots.length) {
            if (this._lineAt === null) {
                this._lineAt = g.replay.time;
                g.replay.mark(place === 1 ? say("FIRST OVER THE LINE") : say("THE LINE"), { cam: "lead", slow: 0.3, at: -0.1 });
            }
            for (const p of t.pilots) {
                const seat = p.c.playerIndex ?? 1;
                this._showRibbon(p, false);
                if (g.party) g.hud.home(seat, place, text);
            }
            if (!g.party) {
                g.hud.hidePrompt();
                g.hud.place(place, text);
                g.hud.clock(text, say("FINAL"));
            }
            g.hud.hideRacePos();
            if (this._mine.every((m) => m.finished)) g.hud.touch(null);
            if (place === 1) {
                g.audio.fanfare("short");
                g.impact("heavy", { flash: true, stop: false });
            }
        }
        g.hud.leaderboard(
            say("FINISH"),
            this._order.map((x) => {
                const lead = x.pilots[0]?.c ?? x.squad[0].c;
                return { flag: this.flag(lead), name: this._names(x), value: x.time.toFixed(2), me: !!x.pilots.length, seat: x.pilots.length === 1 ? this.seatOf(lead) : undefined };
            })
        );
    }

    /** Stopped, and turned round to whoever has come to meet them. */
    private _stopped(t: Team, b: Body): void {
        t.turnTo = 1;
        const place = this._order.indexOf(t);
        const a = b.a;
        if (place === 0) {
            const any = CELEBRATIONS[Math.floor(chance() * CELEBRATIONS.length)];
            a.play(b.c.appearance.party ?? any, { fade: 0.4 });
            a.setExpression("joy");
        } else if (place === 1) {
            a.play("celebrateFlex", { fade: 0.4 });
            a.setExpression("happy");
        } else {
            a.play(DISAPPOINTMENTS[Math.floor(chance() * DISAPPOINTMENTS.length)], { fade: 0.5 });
            a.setExpression("wince");
        }
    }

    private async _raceReplay(): Promise<void> {
        const g = this.game;
        const oops = this._oops;
        const t = oops?.t ?? this._order.find((x) => x.pilots.length);
        if (!t || !g.replay.hasTake) {
            g.replay.cancel();
            return;
        }
        const cm = g.commentary;
        const place = this._order.indexOf(t);
        // a race won (or lost) by a street was decided in the boxes: show that instead
        const near = [place - 1, place + 1].some((i) => this._order[i] && Math.abs(this._order[i].time - t.time) < 0.35);
        const hands = !oops && !near && this._best?.t === t ? this._best : null;
        const focus = oops ? oops.b : (hands?.b ?? t.squad[3 % t.squad.length]);
        const clean = t.swaps.length && Math.max(...t.swaps) < SWAP.good;
        const lines = oops
            ? [BLOOPERS[oops.id].what]
            : hands
            ? [say("Watch the hands. They do not even look."), say("This is where it was won: thirty metres, two hands, no discussion.")]
            : place === 0
              ? [say("Three exchanges, one baton, no arguments. The finish again."), clean ? say("They won it in the boxes. Here is the easy part.") : say("It was not tidy, but it was first.")]
              : [say("Another look at the finish."), say("So near, and yet with a baton.")];
        await g.replay.play({
            focus: focus.a,
            reel: { event: this.info.id, score: 1 + (oops ? 2.6 : place === 0 ? 2.2 : 0.8) + (clean ? 0.6 : 0) },
            title: `${say(this.info.name)} · ${this._names(t)}`,
            sub: cm.pick(lines),
            dist: 9,
            frame: (mode) => {
                // always from outside the lane, whichever way the track is going there
                const p = focus.a.position;
                const u = this._where(p, t.lane);
                const at = (along: number, out: number, y: number) => new Vector3(p.x + u.tx * along + u.nx * out, y, p.z + u.tz * along + u.nz * out);
                if (hands) return { position: at(mode === "close" ? 1.7 : 3, mode === "close" ? 3.3 : 4.4, 1.6), target: at(-0.55, 0, 0.95), fov: mode === "close" ? 0.56 : 0.66 };
                if (!oops) return mode === "lead" ? null : { position: at(3.4, 4.6, 1.8), target: at(0.8, 0, 1), fov: 0.62 };
                if (mode === "lead") return { position: at(5.2, 2.1, 1.7), target: at(-0.4, 0, 0.85), fov: 0.6 };
                if (mode === "close") return { position: at(2.5, 3.5, 1.55), target: at(-0.25, 0, 0.75), fov: 0.68 };
                return { position: at(1.5, 5.6, 2), target: at(-0.8, 0, 0.9), fov: 0.72 };
            },
            ...(oops ? { from: Math.max(0, oops.at - 1.7), to: oops.at + 3.1, only: loud(BLOOPERS[oops.id].name) } : hands ? { from: hands.at - 2.2, to: hands.at + 1.5, only: say("PERFECT HANDS") } : this._lineAt !== null ? { from: this._lineAt - 5.6, to: this._lineAt + 0.7 } : { last: 6.5, tail: 0.7 }),
        });
    }

    /** The way the track runs at a spot on it. */
    private _where(p: Vector3, lane: number): { tx: number; tz: number; nx: number; nz: number } {
        const half = TRACK.straight / 2;
        if (Math.abs(p.x) <= half) return p.z > 0 ? { tx: 1, tz: 0, nx: 0, nz: 1 } : { tx: -1, tz: 0, nx: 0, nz: -1 };
        const cx = Math.sign(p.x) * half;
        const r = Math.hypot(p.x - cx, p.z) || laneZ(lane);
        const nx = (p.x - cx) / r;
        const nz = p.z / r;
        return { tx: nz, tz: -nx, nx, nz };
    }

    /** The winners (or your lot, if they were anywhere near) in front of the stand. */
    private async _celebrate(): Promise<void> {
        const g = this.game;
        const mine = this._mine.slice().sort((a, b) => this._order.indexOf(a) - this._order.indexOf(b))[0];
        const place = mine ? this._order.indexOf(mine) : -1;
        const t = mine && place < 3 ? mine : this._order[0];
        const n = t.squad.length;
        const x = TRACK.finishX - 6;
        const z = laneZ(5);
        g.hud.clear();
        g.hud.badge(this.info, say("Final"));
        for (const o of this._teams) for (const b of o.squad) b.part = o === t ? "wait" : "off";
        t.squad.forEach((b, i) => {
            b.a.bank = 0;
            b.a.anim.clearOverlays();
            b.a.lookAt(null);
            b.a.teleport(new Vector3(x + (i - (n - 1) / 2) * 0.86, 0, z + (i % 2) * 0.3), 0.1 * ((n - 1) / 2 - i));
            const clip = place === 0 || !mine ? CELEBRATIONS[i % CELEBRATIONS.length] : place > 0 && i % 2 ? "clap" : "wave";
            b.a.play(clip, { fade: 0, time: i * 0.3 });
            b.a.setExpression(place > 1 ? "happy" : "joy");
            b.v = 0;
        });
        t.holder = t.squad[0];
        t.loose = null;
        t.juggling = 0;
        g.cam.shot({ position: new Vector3(x + 1.1, 1.65, z + 4.6 + 0.5 * n), target: new Vector3(x, 1.02, z), fov: 0.62 }, true);
        g.cam.shot({ position: new Vector3(x - 0.9, 1.55, z + 4.1 + 0.5 * n), target: new Vector3(x, 1.05, z), fov: 0.6 });
        g.stadium.drawScreensList(say("{name} RESULTS", { name: this.info.name }), this._order.map((o) => ({ name: this._names(o), value: o.time.toFixed(2), color: o.pilots.length ? TONE.great : undefined })));
        if (place === 0) {
            g.audio.cheer(1.1, 3);
            g.cameraFlashes(40, 1.6);
        }
        const t0 = this.time;
        await this.until(() => this.time - t0 > 3);
    }
}
