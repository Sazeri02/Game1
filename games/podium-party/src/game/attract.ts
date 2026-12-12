import { Streamers } from "./streamers";
import { PORTRAIT_KEEP } from "../core/camera";
import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import { runStrideLength } from "../events/base";
import { TRACK, laneZ, ovalAt } from "../world/layout";
import type { CardDesign } from "../world/crowd";
import type { Competitor } from "./types";
import type { Game } from "./game";
import { rivalById, rivalCompetitor } from "./rivals";

export type AttractMode = "orbit" | "menu" | "editor" | "events";

/** A tracking shot on the oval, a team photograph and the accreditation turntable. */
export class Attract {
    private _mode: AttractMode = "orbit";
    private _t = 0;
    private _active = false;
    private readonly _cast: Athlete[] = [];
    private _spin = 0;
    private _rival?: Competitor;
    private _cardT = 2.5;
    private _cardIdx = 0;
    public editorWhich: 1 | 2 = 1;

    private readonly _foil: Streamers;

    constructor(private readonly _game: Game) {
        this._foil = new Streamers(_game.scene);
    }

    public enter(): void {
        if (this._active) return;
        this._active = true;
        this._layout();
    }

    public exit(): void {
        this._active = false;
        this._foil.hide();
        this._game.stadium.crowd.cardStunt(null);
    }

    public setMode(mode: AttractMode, rival?: Competitor): void {
        this._rival = rival;
        this._mode = mode;
        this._layout();
    }

    private _layout(): void {
        const g = this._game;
        g.hideAllAthletes();
        this._cast.length = 0;
        this._foil.hide();
        if (this._mode === "events") return;
        const editor = this._mode === "editor";
        const p = this._rival ?? (editor && this.editorWhich === 2 ? g.player2Competitor() : g.playerCompetitor());
        this._cast.push(g.athleteFor(p));
        if (!editor) {
            for (const id of ["okafor", "ferran"]) {
                this._cast.push(g.athleteFor({ ...rivalCompetitor(rivalById(id)!, "normal"), id: "demo-" + this._cast.length }));
            }
        }
        const sprint = this._mode === "orbit";
        this._cast.forEach((a, i) => {
            a.setVisible(true);
            a.setSeat(0);
            a.setBib(null);
            const side = [0, -1, 1][i];
            a.teleport(new Vector3(TRACK.finishX - 8 + side * (side < 0 ? 1.06 : 0.85), 0, laneZ(3) - Math.abs(side) * 1.13), -side * 0.45);
            a.play(sprint ? "run" : editor ? "idle" : (["wave", "celebrateFlex", "celebrateDance"] as const)[i], { fade: 0 });
            a.setExpression(sprint ? (["happy", "determined", "happy"] as const)[i] : i === 1 ? "joy" : "happy");
        });
        this._spin = 0;
        this.update(0, 0);
    }

    /** Run the opening in slow motion, keeping each athlete on their own lane around the bends.
     * The dolly follows the tangent to the oval, so there's no cut when a lap wraps. */
    private _lap(dt: number): number {
        const u = 9 + this._t * 1.75;
        for (let i = 0; i < this._cast.length; i++) {
            const a = this._cast[i];
            const offset = (4.5 + [0, 1, -1][i]) * TRACK.laneWidth;
            const lag = [0, 3.0, 2.05][i] + (i ? 0.23 * Math.sin(this._t * 0.84 + 3 * i) : 0);
            const p = ovalAt(u - lag);
            const heading = Math.atan2(p.nz, -p.nx);
            const x = p.x + p.nx * offset;
            const z = p.z + p.nz * offset;
            if (!dt) {
                a.teleport(new Vector3(x, 0, z), heading);
                a.anim.params.phase = [0.16, 0.63, 0.35][i];
            } else {
                a.anim.params.phase += Math.hypot(x - a.position.x, z - a.position.z) / runStrideLength(10.5);
                a.position.set(x, 0, z);
                a.heading = heading;
            }
            a.anim.params.speed = 1;
        }
        return this._cast[0].heading;
    }

    public update(dt: number, realDt: number): void {
        if (!this._active) return;
        this._t += realDt;
        const g = this._game;
        this._cardT -= dt;
        if (this._cardT <= 0 && this._mode !== "editor") {
            const designs: CardDesign[] = [{ kind: "rainbow" }, { kind: "word", text: "PARTY", sub: "PODIUM" }, { kind: "sunburst" }];
            g.stadium.crowd.cardStunt(designs[this._cardIdx++ % designs.length], 9);
            this._cardT = 15;
        }
        if (this._mode === "events") {
            const a = this._t * 0.05;
            g.cam.shot({ position: new Vector3(Math.cos(a) * 70, 38, Math.sin(a) * 55), target: new Vector3(0, 0, 0), fov: 0.85 }, true);
            return;
        }

        const editor = this._mode === "editor";
        const running = this._mode === "orbit";
        const player = this._cast[0];
        const heading = running ? this._lap(dt) : 0;
        if (!editor) this._foil.follow(player.position, heading, this._t);
        const aspect = g.renderer.engine.getAspectRatio(g.renderer.camera);
        const portrait = aspect <= 1;
        if (editor) {
            this._spin += dt * 0.65;
            player.heading = Math.sin(this._spin) * 0.65;
        }
        // Match the lens to the clear part of the menu. Portrait puts the track between the
        // masthead and controls; on very wide screens move the axis without using a fisheye.
        const h = player.dims.height;
        const screenY = portrait ? (editor ? 0.232 : running ? 0.59 : 0.36) : (this._mode === "menu" ? 0.45 : 0.49);
        const screenX = portrait ? 0.5 : editor ? 0.70 : running ? 0.73 : 0.706;
        const framing = portrait ? (editor ? 0.298 : 0.34) : editor ? 0.71 : running ? 0.695 : 0.61;
        const span = Math.max(h / framing, (editor ? 1.1 : portrait ? 2.75 : 4.05) / aspect);
        const dist = (running ? 2.94 : 3.65) * Math.max(1, aspect / 2.15) + 0.12 * Math.sin(this._t * 0.55);
        // Sweep along the bend with enough space for a chaser on either side.
        const arc = Math.cos(this._t * 0.39);
        const yaw = heading + (running ? -0.084 - arc * 0.09 : Math.sin(this._t * 0.38) * 0.05);
        const centre = player.position.add(new Vector3(0, h * (running ? 0.58 : 0.55), 0));
        const pos = player.position.add(new Vector3(Math.sin(yaw) * dist, editor ? 1.03 : running ? 0.37 + 0.17 * arc : 0.74, Math.cos(yaw) * dist));
        const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const target = centre.add(right.scale((0.5 - screenX) * span * aspect));
        target.y += (screenY - 0.5) * span;
        // CameraDirector widens all shots below its safe landscape width.
        const fov = 2 * Math.atan((span * Math.min(1, aspect / PORTRAIT_KEEP)) / (2 * dist));
        g.cam.shot({ position: pos, target, fov }, true);
    }
}
