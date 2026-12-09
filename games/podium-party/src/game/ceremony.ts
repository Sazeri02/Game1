import { PALETTE } from "../engine/look";
import { Vector3, type Mesh, type TransformNode } from "../engine/babylon";
import { EVENTS_LAYOUT } from "../world/layout";
import { buildFlagPole, buildMedal, buildPodium } from "../world/props";
import { flagDataUrl } from "./nations";
import type { Game } from "./game";
import type { Competitor, EventInfo } from "./types";

const MEDALS = ["gold", "silver", "bronze"] as const;

/** Victory ceremony: podium, medals, flags rising and an anthem. */
export class Ceremony {
    private readonly _root: TransformNode;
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
        const { root } = buildPodium(_game.scene);
        this._root = root;
        const P = EVENTS_LAYOUT.podium;
        root.position.set(P.x, 0, P.z);
        this._nodes.push(root);
        const xs = [0, -1.6, 1.6];
        _top.forEach((c, i) => {
            const fp = buildFlagPole(_game.scene, c.nation, 7 - i * 0.6);
            fp.root.position.set(P.x + xs[i] * 1.3, 0, P.z - 3.5);
            this._nodes.push(fp.root);
            fp.flag.position.y = 0.8;
            this._flags.push({ flag: fp.flag, root: fp.root, target: 7 - i * 0.6 - 0.6 });
        });
    }

    public update(dt: number, _realDt: number): void {
        this._t += dt;
        const g = this._game;
        if (this._t > 1 && (g.input.pressed("action") || g.input.pressed("confirm"))) this._skip = true;
        if (this._flagT >= 0) {
            this._flagT += dt;
            const k = Math.min(1, this._flagT / 7);
            for (const f of this._flags) {
                f.flag.position.y = 0.8 + (f.target - 0.8) * (1 - Math.pow(1 - k, 2));
                f.flag.rotation.y = Math.sin(this._t * 2.4 + f.target) * 0.25;
            }
        }
    }

    private async _wait(s: number): Promise<void> {
        const end = this._t + s;
        while (this._t < end && !this._skip) await new Promise((r) => setTimeout(r, 16));
    }

    public async run(): Promise<void> {
        const g = this._game;
        const P = EVENTS_LAYOUT.podium;
        const heights = [1.0, 0.7, 0.55];
        const xs = [0, -1.6, 1.6];
        const center = new Vector3(P.x, 1.4, P.z);
        g.cam.shot({ position: new Vector3(P.x + 1, 2.6, P.z + 10), target: center, fov: 0.75 }, true);
        g.audio.setCrowd(0.5);
        g.stadium.crowd.excitement = 0.6;
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, "VICTORY CEREMONY", this._info.name, this._info.color);
        const aths = this._top.map((c) => g.athleteFor(c));
        aths.forEach((a, i) => {
            a.setVisible(true);
            a.teleport(new Vector3(P.x + xs[i] * 1.2, 0, P.z + 2.2), 0);
            a.play("clap", { fade: 0 });
            a.setExpression("happy");
            a.lookAt(null);
        });
        g.hud.badge(this._info, "Victory Ceremony");
        g.hud.skip();
        await this._wait(1.2);
        // step up: bronze, silver, gold
        for (const i of [2, 1, 0]) {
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
            g.hud.lowerThird(String(i + 1), flagDataUrl(c.nation, 66, 44), c.name, `${c.nation.name}, ${MEDALS[i]} medal`, [PALETTE.gold, PALETTE.silver, PALETTE.bronze][i]);
            g.audio.applause(1.5, 0.8);
            g.cam.shot({ position: new Vector3(to.x + 0.4, to.y + 1.5, to.z + 3.4), target: new Vector3(to.x, to.y + 1.2, to.z), fov: 0.6 });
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
        }
        // anthem & flags
        g.hud.hideLowerThird();
        g.cam.shot({ position: new Vector3(P.x, 2.4, P.z + 9.5), target: new Vector3(P.x, 3.2, P.z - 1), fov: 0.8 });
        g.audio.fanfare("gold");
        await this._wait(2.0);
        g.audio.playMusic("ceremony");
        this._flagT = 0;
        g.stadium.crowd.waving = true;
        g.stadium.crowd.cardStunt({ kind: "nation", nation: this._top[0].nation }, 12);
        aths.forEach((a) => a.lookAt(new Vector3(P.x, 6, P.z - 3.5)));
        await this._wait(2.5);
        g.cam.shot({ position: new Vector3(P.x - 2, 6.5, P.z + 12), target: new Vector3(P.x, 3.5, P.z - 2), fov: 0.85 });
        await this._wait(3.0);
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
        g.stadium.crowd.waving = false;
        g.audio.playMusic(null);
        g.hud.clear();
    }

    public dispose(): void {
        for (const c of this._top) this._game.athleteFor(c).groundY = 0;
        for (const n of this._nodes) n.dispose(false, true);
        this._game.stadium.crowd.waving = false;
        this._game.stadium.crowd.cardStunt(null);
    }
}
