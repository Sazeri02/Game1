import { query } from "../debug";
import { PALETTE } from "../engine/look";
import { disposeModels } from "../engine/toon";
import { Vector3, type Mesh, type TransformNode } from "../engine/babylon";
import { STAND } from "../world/bowl";
import { EVENTS_LAYOUT, TRACK } from "../world/layout";
import { buildFlagPole, buildMedal, buildPodium } from "../world/props";
import { dressRostrum } from "../world/rostrum";
import { flagDataUrl } from "./nations";
import type { Athlete } from "../characters/athlete";
import type { Game } from "./game";
import { teamName } from "./team";
import type { BadgeId } from "../ui/icons";
import { buildDuck, buildSpoon } from "../world/halftime";
import type { Competitor } from "./types";
import { t } from "../text/t";
import { list } from "../ui/parts";

/** What it is a ceremony for. */
export interface Bill {
    id: BadgeId;
    name: string;
    color: string;
}

const MEDALS = ["gold", "silver", "bronze"] as const;

/** Where the people sharing a step stand: across it, and beyond two, a front row on the grass. */
const PLACES: readonly (readonly [x: number, z: number, down: boolean])[][] = [
    [[0, 0, false]],
    [[-0.39, 0, false], [0.39, 0, false]],
    [[-0.39, 0, false], [0.39, 0, false], [0, 1.25, true]],
    [[-0.36, 0, false], [0.36, 0, false], [-0.62, 1.2, true], [0.62, 1.2, true]],
];

/** Victory ceremony: podium, medals, flags rising and an anthem. */
export class Ceremony {
    private readonly _fountains: (flagTime: number) => void;
    private readonly _heights: number[];
    private readonly _nodes: (TransformNode | Mesh)[] = [];
    private readonly _flags: { flag: Mesh; root: TransformNode; target: number }[] = [];
    /** A party of two leaves a step free. */
    private readonly _duck: TransformNode | null = null;
    private _t = 0;
    private _skip = false;
    private _flagT = -1;

    constructor(
        private readonly _game: Game,
        /** Gold, silver, bronze: one athlete a step, or a whole team. */
        private readonly _top: Competitor[][],
        private readonly _info: Bill,
        /** Fourth of four on a party night: not on the rostrum, but not forgotten. */
        private readonly _spoon?: Competitor
    ) {
        const { root, heights } = buildPodium(_game.scene);
        this._fountains = dressRostrum(_game.scene, root);
        this._heights = heights;
        const P = EVENTS_LAYOUT.podium;
        root.position.set(P.x, 0, P.z);
        this._nodes.push(root);
        const xs = [0, -1.6, 1.6];
        if (_top.length < 3) {
            const i = _top.length;
            this._duck = buildDuck(_game.scene);
            this._duck.position.set(P.x + xs[i], heights[i], P.z);
            this._duck.scaling.setAll(2.1);
            this._nodes.push(this._duck);
        }
        _top.forEach((team, i) => {
            // one pole a step; a team from two countries flies both flags on it, one under the other
            const nations = team.map((c) => c.nation).filter((n, k, all) => all.findIndex((o) => o.code === n.code) === k);
            nations.slice(0, 3).forEach((nation, k) => {
                const fp = buildFlagPole(_game.scene, nation, 7 - i * 0.6);
                fp.root.position.set(P.x + xs[i] * 1.5 - 0.8, 0, P.z - 3.5);
                this._nodes.push(fp.root);
                fp.flag.position.y = 0.8;
                this._flags.push({ flag: fp.flag, root: fp.root, target: 7 - i * 0.6 - 0.6 - k * 1.08 });
            });
        });
    }

    public update(dt: number, _realDt: number): void {
        this._t += dt;
        const g = this._game;
        if (this._t > 1 && g.input.anyAction) this._skip = true;
        if (this._flagT >= 0) {
            this._flagT += dt;
            this._fountains(this._flagT);
            const k = Math.min(1, this._flagT / 7);
            for (const f of this._flags) {
                f.flag.position.y = 0.8 + (f.target - 0.8) * (1 - Math.pow(1 - k, 2));
                f.flag.rotation.y = Math.sin(this._t * 2.4 + f.target) * 0.25;
            }
        }
    }

    /** Straight to the end. */
    public skip(): void {
        this._skip = true;
    }

    private async _wait(s: number): Promise<void> {
        const end = this._t + s;
        while (this._t < end && !this._skip) await new Promise((r) => setTimeout(r, 16));
    }

    public async run(): Promise<void> {
        const g = this._game;
        const P = EVENTS_LAYOUT.podium;
        const heights = this._heights;
        const xs = [0, -1.6, 1.6];
        const center = new Vector3(P.x, 1.4, P.z);
        g.stadium.crowd.cardStunt(null);
        const opening = { position: new Vector3(P.x + 1, 1.65, P.z + 9), target: center, fov: 0.60 };
        g.audio.setCrowd(0.5);
        g.stadium.crowd.excitement = 0.6;
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, this._party ? t("CHAMPIONS OF THE SOFA") : t("VICTORY CEREMONY"), this._info.name, this._info.color);
        const steps = this._top.map((team) => team.map((c) => g.athleteFor(c)));
        const place = (i: number, k: number) => PLACES[Math.min(PLACES.length, steps[i].length) - 1][k];
        const everyone = steps.flat();
        steps.forEach((team, i) =>
            team.forEach((a, k) => {
                a.setVisible(true);
                a.setBib(null);
                a.teleport(new Vector3(P.x + xs[i] * 1.2 + place(i, k)[0], 0, P.z + 2.2), 0);
                a.play("clap", { fade: 0 });
                a.setExpression("happy");
                a.lookAt(null);
            })
        );
        g.hud.badge(this._info, this._party ? t("Champions of the sofa") : t("Victory Ceremony"));
        const last = this._spoon && g.athleteFor(this._spoon);
        if (last) this._armed(last);
        g.hud.skip();
        // Cut to the flag-waving home straight, then back to the podium on the applause.
        // The cards have been put down, so the trackside camera can see individual faces.
        if (!__PP_DEBUG__ || query("crowd") !== "0") {
            const z = TRACK.radius + STAND.front;
            g.stadium.crowd.cheer(1.1, 0.58);
            g.cam.follow(() => {
                const arc = Math.min(1, this._t / 1.65);
                return {
                    position: new Vector3(-3.12 + arc * 1.36, 2.09 + arc * 0.19, z - 2.62 + 0.39 * arc),
                    target: new Vector3(-2.48, 2.53 + 0.11 * arc, z + 0.65),
                    fov: 0.68 - 0.033 * arc,
                };
            }, true);
            await this._wait(1.65);
        }
        g.cam.shot(opening, true);
        await this._wait(0.9);
        if (last) await this._fourth(last);
        if (this._duck && !this._skip) await this._third();
        // step up: bronze, silver, gold
        for (const i of [2, 1, 0]) {
            if (this._skip) return;
            if (!steps[i]) continue;
            const team = steps[i];
            const who = this._top[i];
            for (const a of everyone) a.setVisible(true);
            const from = team.map((a) => a.position.clone());
            const to = new Vector3(P.x + xs[i], heights[i], P.z);
            const spots = team.map((_, k) => new Vector3(to.x + place(i, k)[0], place(i, k)[2] ? 0 : to.y, to.z + place(i, k)[1]));
            for (const a of team) {
                a.play("celebrateJump", { fade: 0.15 });
                a.squash(0.2);
            }
            g.audio.whoosh(1.4, 0.2);
            const t0 = this._t;
            while (this._t - t0 < 0.45 && !this._skip) {
                const k = (this._t - t0) / 0.45;
                team.forEach((a, n) => {
                    a.position.copyFrom(Vector3.Lerp(from[n], spots[n], k));
                    a.position.y = spots[n].y * k + Math.sin(k * Math.PI) * 0.8;
                });
                await new Promise((r) => setTimeout(r, 16));
            }
            team.forEach((a, n) => {
                a.position.copyFrom(spots[n]);
                a.groundY = spots[n].y;
                a.squash(-0.25);
                a.play("podium", { fade: 0.3 });
                a.anim.params.amount = i === 0 ? 1 : 0.4;
                // both arms up, unless there is somebody's face in the way
                a.anim.params.side = i === 0 && team.length === 1 ? 1 : 0;
                a.setExpression(i === 0 ? "joy" : "happy");
            });
            const c = who[0];
            const nations = [...new Set(who.map((m) => m.nation.name))];
            g.hud.lowerThird(String(i + 1), flagDataUrl(c.nation, 66, 44), who.length > 1 ? teamName(who) : c.name, this._party ? t(["Wins the night on {n} points", "Second on {n} points", "Third on {n} points"][i], { n: g.tonight.total(c.playerIndex!) }) : t(["{who}, gold medal", "{who}, silver medal", "{who}, bronze medal"][i], { who: nations.length > 2 ? t("All together") : list(nations) }), g.party && who.length === 1 ? c.playerIndex : undefined, [PALETTE.gold, PALETTE.silver, PALETTE.bronze][i]);
            g.audio.applause(1.5, 0.8);
            // Ease into a portrait, alternating sides with each athlete. Hold
            // enough room below the chin for the medal and its falling glints.
            const portraitStart = this._t;
            // a pair is taken from further back, which is where the next pair is waiting
            if (team.length > 1) for (const next of steps.slice(0, i).flat()) next.setVisible(false);
            const side = i === 1 ? 1 : -1;
            // The bronze flagpole is on the same axis as its athlete.
            const offset = i === 2 ? 0.53 : 0;
            // a team needs more room, and four of them need the grass in front as well
            const wide = team.length > 2 ? 2.3 : team.length > 1 ? 0.75 : 0;
            const drop = team.length > 2 ? 0.55 : 0;
            g.cam.follow(() => {
                const u = Math.min(1, (this._t - portraitStart) / 1.6);
                const travel = 1 - (1 - u) * (1 - u);
                return {
                    position: new Vector3(to.x + side * (offset + 0.59 - travel * 0.46), to.y + 1.18 + 0.13 * travel - drop * 0.4, to.z + 2.85 + wide - 0.3 * travel),
                    target: new Vector3(to.x, to.y + 1.36 - 0.055 * travel - drop, to.z),
                    fov: 0.55,
                };
            }, true);
            await this._wait(0.6);
            // medals
            team.forEach((a, n) => {
                const medal = buildMedal(g.scene, MEDALS[i]);
                a.attach(medal, "medal");
                medal.position.set(0, -0.06, 0.03);
                medal.rotation.set(Math.PI / 2, 0, 0);
                this._nodes.push(medal);
                g.audio.clank();
                // glints at the medal that spread sideways and fall: nothing rises across the face
                g.fx.burst("sparkle", spots[n].add(new Vector3(0, 1.05, 0.25)), 14, 0.12, 0.8, { dir1: [-1.2, -0.9, 0.1], dir2: [1.2, -0.1, 0.5] });
            });
            await this._wait(1.0);
            if (this._skip) return;
            if (i !== 0) g.cam.shot(opening, true);
        }
        for (const a of everyone) a.setVisible(true);
        // anthem & flags
        g.hud.hideLowerThird();
        g.cam.follow(() => {
            const lift = Math.min(1, Math.max(0, this._flagT) / 5.5);
            return {
                position: new Vector3(P.x + 0.47 - 2.2 * lift, 1.15 + 0.27 * lift, P.z + 7.7 + 0.86 * lift),
                target: new Vector3(P.x, 2.12 + lift * 1.31, P.z - 1),
                fov: 0.71 + 0.12 * lift,
            };
        }, true);
        g.audio.fanfare("gold");
        await this._wait(2.0);
        g.audio.playMusic("ceremony");
        this._flagT = 0;
        g.stadium.crowd.waving = true;
        g.stadium.crowd.cardStunt({ kind: "nation", nation: this._top[0][0].nation }, 12);
        // Their own flags rise behind the rostrum. Salute the main stand above
        // the cameras so nobody has to twist around to look over a shoulder.
        everyone.forEach((a) => a.lookAt(new Vector3(P.x, 4.1, P.z + 10)));
        await this._wait(5.5);
        if (this._skip) return;
        g.cam.shot({ position: new Vector3(P.x - 0.55, 1.6, P.z + 6.4), target: new Vector3(P.x, 1.78, P.z), fov: 0.63 }, true);
        // cannons behind the podium, aimed up and away from the camera: the shower frames the
        // medallists and falls behind them, never across their faces
        g.fx.confettiCannons(new Vector3(P.x, 0.6, P.z - 1.2), new Vector3(0, 0, -1), 2.6, 4);
        g.fx.fireworks(new Vector3(P.x, 45, P.z - 40), 7, 70);
        g.cameraFlashes(80, 2.5);
        g.audio.cheer(1, 3);
        steps.forEach((team, i) =>
            team.forEach((a, k) => {
                a.lookAt(null);
                a.play(i === 0 ? this._top[0][k]?.appearance.party ?? "celebrateJump" : "clap", { fade: 0.3 });
            })
        );
        g.stadium.crowd.cheer(1.1, 0.4);
        await this._wait(2.5);
    }

    private get _party(): boolean {
        return this._info.id === "party";
    }

    /** The wooden spoon, as tall as they are, and somewhere on the grass to be proud of it. */
    private _armed(a: Athlete): void {
        const P = EVENTS_LAYOUT.podium;
        const spoon = buildSpoon(this._game.scene);
        a.setVisible(true);
        a.setBib(null);
        a.teleport(new Vector3(P.x + 2.85, 0, P.z + 1.9), 0);
        a.play("wave", { fade: 0 });
        a.setExpression("happy");
        // (a hand points down its arm)
        spoon.rotation.x = Math.PI;
        a.attach(spoon, "handR");
        this._nodes.push(spoon);
    }

    /** Fourth of four gets the first picture, and the biggest prize. */
    private async _fourth(a: Athlete): Promise<void> {
        const g = this._game;
        const c = this._spoon!;
        for (const other of this._top.flat()) g.athleteFor(other).setVisible(false);
        g.cam.shot({ position: a.position.add(new Vector3(-0.9, 1.35, 3.6)), target: a.position.add(new Vector3(0, 1.15, 0)), fov: 0.62 }, true);
        g.hud.lowerThird("4", flagDataUrl(c.nation, 66, 44), c.name, t("The wooden spoon, on {n} points", { n: g.tonight.total(c.playerIndex!) }), c.playerIndex, PALETTE.stripe[1]);
        g.audio.comic("clatter");
        g.audio.applause(1.6, 0.8);
        await this._wait(2.4);
        g.hud.hideLowerThird();
    }

    /** Somebody has to be on the last step. */
    private async _third(): Promise<void> {
        const g = this._game;
        const at = this._duck!.position;
        g.cam.shot({ position: at.add(new Vector3(0.6, 0.75, 2.7)), target: at.add(new Vector3(0, 0.3, 0)), fov: 0.55 }, true);
        g.hud.lowerThird(String(this._top.length + 1), flagDataUrl(this._top[0][0].nation, 66, 44), t("The duck"), t("Paddling pool, and never in doubt"));
        g.audio.comic("boing");
        g.audio.applause(1.4, 0.8);
        await this._wait(2.2);
        g.hud.hideLowerThird();
    }

    public dispose(): void {
        this._game.audio.playMusic(null);
        this._game.hud.clear();
        for (const c of [...this._top.flat(), ...(this._spoon ? [this._spoon] : [])]) this._game.athleteFor(c).groundY = 0;
        disposeModels(this._nodes);
        this._game.stadium.crowd.waving = false;
        this._game.stadium.crowd.cardStunt(null);
    }
}
