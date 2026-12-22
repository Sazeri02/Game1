import { query } from "../debug";
import { PALETTE } from "../engine/look";
import { disposeModels } from "../engine/toon";
import { Vector3, type Mesh, type TransformNode } from "../engine/babylon";
import { STAND } from "../world/bowl";
import { EVENTS_LAYOUT, TRACK } from "../world/layout";
import { buildFlagPole, buildMedal, buildPodium } from "../world/props";
import { dressRostrum } from "../world/rostrum";
import { flagDataUrl } from "./nations";
import type { Game } from "./game";
import type { Competitor, EventInfo } from "./types";

const MEDALS = ["gold", "silver", "bronze"] as const;

/** Victory ceremony: podium, medals, flags rising and an anthem. */
export class Ceremony {
    private readonly _fountains: (flagTime: number) => void;
    private readonly _heights: number[];
    private readonly _nodes: (TransformNode | Mesh)[] = [];
    private readonly _flags: { flag: Mesh; root: TransformNode; target: number }[] = [];
    private _t = 0;
    private _skip = false;
    private _flagT = -1;

    constructor(
        private readonly _game: Game,
        private readonly _top: Competitor[],
        private readonly _info: EventInfo
    ) {
        const { root, heights } = buildPodium(_game.scene);
        this._fountains = dressRostrum(_game.scene, root);
        this._heights = heights;
        const P = EVENTS_LAYOUT.podium;
        root.position.set(P.x, 0, P.z);
        this._nodes.push(root);
        const xs = [0, -1.6, 1.6];
        _top.forEach((c, i) => {
            const fp = buildFlagPole(_game.scene, c.nation, 7 - i * 0.6);
            fp.root.position.set(P.x + xs[i] * 1.5 - 0.8, 0, P.z - 3.5);
            this._nodes.push(fp.root);
            fp.flag.position.y = 0.8;
            this._flags.push({ flag: fp.flag, root: fp.root, target: 7 - i * 0.6 - 0.6 });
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
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, "VICTORY CEREMONY", this._info.name, this._info.color);
        const aths = this._top.map((c) => g.athleteFor(c));
        aths.forEach((a, i) => {
            a.setVisible(true);
            a.setBib(null);
            a.teleport(new Vector3(P.x + xs[i] * 1.2, 0, P.z + 2.2), 0);
            a.play("clap", { fade: 0 });
            a.setExpression("happy");
            a.lookAt(null);
        });
        g.hud.badge(this._info, "Victory Ceremony");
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
        // step up: bronze, silver, gold
        for (const i of [2, 1, 0]) {
            if (this._skip) return;
            const a = aths[i];
            const c = this._top[i];
            const from = a.position.clone();
            const to = new Vector3(P.x + xs[i], heights[i], P.z);
            a.play("celebrateJump", { fade: 0.15 });
            a.squash(0.2);
            g.audio.whoosh(1.4, 0.2);
            const t0 = this._t;
            while (this._t - t0 < 0.45 && !this._skip) {
                const k = (this._t - t0) / 0.45;
                a.position.copyFrom(Vector3.Lerp(from, to, k));
                a.position.y = to.y * k + Math.sin(k * Math.PI) * 0.8;
                await new Promise((r) => setTimeout(r, 16));
            }
            a.position.copyFrom(to);
            a.groundY = to.y;
            a.squash(-0.25);
            a.play("podium", { fade: 0.3 });
            a.anim.params.amount = i === 0 ? 1 : 0.4;
            a.anim.params.side = i === 0 ? 1 : 0;
            a.setExpression(i === 0 ? "joy" : "happy");
            g.hud.lowerThird(String(i + 1), flagDataUrl(c.nation, 66, 44), c.name, `${c.nation.name}, ${MEDALS[i]} medal`, g.party ? c.playerIndex : undefined, [PALETTE.gold, PALETTE.silver, PALETTE.bronze][i]);
            g.audio.applause(1.5, 0.8);
            // Ease into a portrait, alternating sides with each athlete. Hold
            // enough room below the chin for the medal and its falling glints.
            const portraitStart = this._t;
            const side = i === 1 ? 1 : -1;
            // The bronze flagpole is on the same axis as its athlete.
            const offset = i === 2 ? 0.53 : 0;
            g.cam.follow(() => {
                const u = Math.min(1, (this._t - portraitStart) / 1.6);
                const travel = 1 - (1 - u) * (1 - u);
                return {
                    position: new Vector3(to.x + side * (offset + 0.59 - travel * 0.46), to.y + 1.18 + 0.13 * travel, to.z + 2.85 - 0.3 * travel),
                    target: new Vector3(to.x, to.y + 1.36 - 0.055 * travel, to.z),
                    fov: 0.55,
                };
            }, true);
            await this._wait(0.6);
            // medal
            const medal = buildMedal(g.scene, MEDALS[i]);
            a.attach(medal, "medal");
            medal.position.set(0, -0.06, 0.03);
            medal.rotation.set(Math.PI / 2, 0, 0);
            this._nodes.push(medal);
            g.audio.clank();
            // glints at the medal that spread sideways and fall: nothing rises across the face
            g.fx.burst("sparkle", to.add(new Vector3(0, 1.05, 0.25)), 14, 0.12, 0.8, { dir1: [-1.2, -0.9, 0.1], dir2: [1.2, -0.1, 0.5] });
            await this._wait(1.0);
            if (this._skip) return;
            if (i !== 0) g.cam.shot(opening, true);
        }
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
        g.stadium.crowd.cardStunt({ kind: "nation", nation: this._top[0].nation }, 12);
        // Their own flags rise behind the rostrum. Salute the main stand above
        // the cameras so nobody has to twist around to look over a shoulder.
        aths.forEach((a) => a.lookAt(new Vector3(P.x, 4.1, P.z + 10)));
        await this._wait(5.5);
        if (this._skip) return;
        g.cam.shot({ position: new Vector3(P.x - 0.55, 1.6, P.z + 6.4), target: new Vector3(P.x, 1.78, P.z), fov: 0.63 }, true);
        // cannons behind the podium, aimed up and away from the camera: the shower frames the
        // medallists and falls behind them, never across their faces
        g.fx.confettiCannons(new Vector3(P.x, 0.6, P.z - 1.2), new Vector3(0, 0, -1), 2.6, 4);
        g.fx.fireworks(new Vector3(P.x, 45, P.z - 40), 7, 70);
        g.cameraFlashes(80, 2.5);
        g.audio.cheer(1, 3);
        aths.forEach((a, i) => {
            a.lookAt(null);
            a.play(i === 0 ? "celebrateJump" : "clap", { fade: 0.3 });
        });
        g.stadium.crowd.cheer(1.1, 0.4);
        await this._wait(2.5);
    }

    public dispose(): void {
        this._game.audio.playMusic(null);
        this._game.hud.clear();
        for (const c of this._top) this._game.athleteFor(c).groundY = 0;
        disposeModels(this._nodes);
        this._game.stadium.crowd.waving = false;
        this._game.stadium.crowd.cardStunt(null);
    }
}
