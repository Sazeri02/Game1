import type { CardDesign } from "../world/crowd";
import { rivalById, rivalCompetitor } from "./rivals";
import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import type { ClipName } from "../anim/clips";
import { runStrideLength } from "../events/base";
import { PERIMETER, TRACK, laneZ, ovalAt } from "../world/layout";
import type { Game } from "./game";
import type { Competitor } from "./types";

/**
 * Menu background: the stadium with a few athletes warming up near the finish line, a couple
 * of joggers lapping the track and a slowly orbiting camera. In "editor" mode the camera
 * frames the player's athlete on a turntable.
 */
export class Attract {
    private _mode: "orbit" | "editor" | "events" = "orbit";
    private _t = 0;
    private _active = false;
    private readonly _demo: Competitor[] = [];
    private _joggers: { a: Athlete; u: number; lane: number; speed: number }[] = [];
    private _spin = 0;
    private _cardT = 2.5;
    private _cardIdx = 0;
    /** Which player the editor turntable shows. */
    public editorWhich: 1 | 2 = 1;

    constructor(private readonly _game: Game) {
        // the warm-up crowd on the title screen is the rival cast
        const cast = ["vance", "ferran", "wrona", "okafor", "clarke", "desta"];
        cast.forEach((id, i) => {
            const rv = rivalById(id)!;
            this._demo.push({ ...rivalCompetitor(rv, "normal"), id: `demo-${i}` });
        });
    }

    public enter(): void {
        const first = !this._active;
        this._active = true;
        this._layout();
        if (first) {
            this.update(0, 0);
            this._game.cam.snap();
        }
    }

    public exit(): void {
        this._active = false;
        this._game.stadium.crowd.cardStunt(null);
    }

    public setMode(m: "orbit" | "editor" | "events"): void {
        this._mode = m;
        this._layout();
    }

    private _layout(): void {
        const g = this._game;
        g.hideAllAthletes();
        const fx = TRACK.finishX - 6;
        const player = g.athleteFor(this._mode === "editor" && this.editorWhich === 2 ? g.player2Competitor() : g.playerCompetitor());
        player.setVisible(true);
        if (this._mode === "editor") {
            player.teleport(new Vector3(fx, 0, laneZ(4)), 0.5);
            player.play("idle", { fade: 0.3 });
            player.setExpression("happy");
            this._spin = 0.5;
            this._joggers = [];
            return;
        }
        player.teleport(new Vector3(fx, 0, laneZ(4)), 0.35);
        player.play("wave", { fade: 0.3 });
        player.setExpression("joy");
        const anims: ClipName[] = ["ready", "celebrateFlex", "idle", "celebrateDance", "ready"];
        const spots: [number, number][] = [
            [-2.2, 2.2],
            [1.6, 1.4],
            [-3.6, 5.3],
            [3.4, 4.0],
        ];
        spots.forEach(([dx, lane], i) => {
            const a = g.athleteFor(this._demo[i]);
            a.setVisible(true);
            a.teleport(new Vector3(fx + dx, 0, laneZ(lane)), 0.2 + i * 0.5);
            a.play(anims[i], { fade: 0, time: Math.random() * 2 });
            a.setExpression(i % 2 ? "happy" : "neutral");
        });
        this._joggers = [4, 5].map((i, k) => {
            const a = g.athleteFor(this._demo[i]);
            a.setVisible(true);
            a.play("run", { fade: 0 });
            a.anim.params.speed = 0.25;
            return { a, u: k * PERIMETER * 0.5 + 40, lane: 7 + k, speed: 4.2 + k * 0.6 };
        });
        g.cam.stiffness = 2;
        g.cam.targetStiffness = 2;
    }

    public update(dt: number, realDt: number): void {
        if (!this._active) return;
        this._t += realDt;
        const g = this._game;
        // the crowd rehearses its card stunts while the menus are up
        this._cardT -= dt;
        if (this._cardT <= 0 && this._mode !== "editor") {
            // the rainbow first: it answers the wordmark the moment the title comes up
            const designs: CardDesign[] = [{ kind: "rainbow" }, { kind: "word", text: "PARTY", sub: "PODIUM" }, { kind: "sunburst" }];
            g.stadium.crowd.cardStunt(designs[this._cardIdx++ % designs.length], 9);
            this._cardT = 15;
        }
        const fx = TRACK.finishX - 6;
        const center = new Vector3(fx, 1.0, laneZ(3.5));
        if (this._mode === "editor") {
            const player = g.athleteFor(this.editorWhich === 2 ? g.player2Competitor() : g.playerCompetitor());
            this._spin += dt * 0.35;
            player.heading = 0.2 + Math.sin(this._spin) * 0.45;
            const p = player.position;
            g.cam.shot({ position: new Vector3(p.x - 0.35, 1.3, p.z + 3.4), target: new Vector3(p.x - 0.95, 0.95, p.z), fov: 0.62 });
        } else if (this._mode === "events") {
            const a = this._t * 0.05;
            g.cam.shot({ position: new Vector3(Math.cos(a) * 70, 38, Math.sin(a) * 55), target: new Vector3(0, 0, 0), fov: 0.85 });
        } else {
            const a = this._t * 0.12;
            g.cam.shot({ position: new Vector3(center.x + Math.cos(a) * 9, 2.4 + Math.sin(this._t * 0.2) * 0.6, center.z + 2 + Math.abs(Math.sin(a)) * 7), target: center, fov: 0.72 });
        }
        for (const j of this._joggers) {
            j.u = (j.u + j.speed * dt) % PERIMETER;
            const off = (j.lane - 0.5) * TRACK.laneWidth;
            const p = ovalAt(j.u);
            const p2 = ovalAt(j.u + 0.5);
            j.a.position.set(p.x + p.nx * off, 0, p.z + p.nz * off);
            j.a.heading = Math.atan2(p2.x + p2.nx * off - (p.x + p.nx * off), p2.z + p2.nz * off - (p.z + p.nz * off));
            j.a.anim.params.phase += (j.speed * dt) / runStrideLength(j.speed);
            j.a.anim.params.speed = 0.25;
        }
    }
}
