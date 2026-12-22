import type { Athlete } from "../characters/athlete";
import { randomAppearance } from "../characters/appearance";
import { oneInk, type OneInk } from "../engine/oneInk";
import type { Game } from "../game/game";
import { markOf, shareAt, timeAt, type Ghost } from "../game/ghosts";
import { nationByCode, shortName } from "../game/nations";
import { t } from "../text/t";
import { clamp } from "./base";

/** What the ghost is printed in: teal against the red of the track, coral against the blue of the pool. */
const INK = { track: "#19b7a5", aquatic: "#ff7d8f" };
const ID = "ghost";

/** The lane that is kept for it: the one beside the player's, on the far side from the cameras. */
export const GHOST_LANE = 3;

/** What the booth makes of it. */
export function introduce(game: Game, f: GhostFigure): void {
    const cm = game.commentary;
    if (f.ghost.name) cm.say(cm.pick([t("Lane three is {name}. Not here tonight, but running anyway.", { name: f.name }), t("In lane three, {name}, exactly as {name} ran it.", { name: f.name })]), 3, 3);
    else cm.say(cm.pick([t("Lane three is empty. Apart from you, last time."), t("And in lane three, your own personal best. Do say hello.")]), 3, 3, "babs");
}

/** Moves the body to where the race had got to: `d` metres in, at `at` seconds, after `dt` more of them. */
export type Course = (a: Athlete, d: number, at: number, dt: number) => void;

/**
 * A race from another day in the next lane: a figure in one ink that runs exactly what was run, touches
 * nothing and is in nobody's results. It fades at the line, having made its point.
 */
export class GhostFigure {
    public readonly name: string;
    private readonly _a: Athlete;
    private readonly _ink: OneInk;
    private _last = 0;

    constructor(private readonly _game: Game, public readonly ghost: Ghost, private readonly _length: number, private readonly _course: Course, kit: "track" | "aquatic") {
        this.name = ghost.name ? shortName(ghost.name) : t("your best");
        const nation = nationByCode(t("GBR"));
        const body = { ...randomAppearance(() => 0.99, nation.kit), hairStyle: ghost.shape.hair, height: ghost.shape.height, build: ghost.shape.build, accessory: "none" as const };
        const a = (this._a = _game.athleteFor({ id: ID, name: this.name, nation, appearance: body, skill: 0, isPlayer: false }));
        a.setKit(kit, { cap: true });
        a.setBib(null);
        this._ink = oneInk(_game.scene, "ghost-ink", INK[kit]);
        for (const m of a.root.getChildMeshes()) if (!m.metadata?.noInk) m.material = this._ink.material;
        a.setVisible(false);
    }

    /** On the blocks beside everybody else. */
    public wait(): void {
        this._last = 0;
        this._ink.weight(1);
        this._a.setVisible(true);
        this._course(this._a, 0, 0, 0);
    }

    /** Out of the way of the lens, or in the picture. */
    public near(x: number, z: number, y: number): void {
        const p = this._a.position;
        if (this._a.visible && Math.hypot(p.x - x, p.z - z) < 2.1 && Math.abs(y - 1) < 3) this._a.setVisible(false);
    }

    public hide(): void {
        this._a.setVisible(false);
    }

    /** `at` seconds after the gun. */
    public update(at: number): void {
        const a = this._a;
        const over = at - markOf(this.ghost);
        const gone = over > 0.9;
        a.setVisible(!gone);
        if (gone) return;
        this._ink.weight(1 - clamp(over / 0.8, 0, 1));
        const d = shareAt(this.ghost.at, at) * this._length + Math.max(0, over) * 6;
        this._course(a, d, at, Math.max(0, at - this._last));
        this._last = at;
    }

    /** How long after the ghost somebody `d` metres in is running, `at` seconds after the gun: under nought is ahead of it. */
    public gap(d: number, at: number): number {
        return at - timeAt(this.ghost.at, d / this._length);
    }

    /** ...as the place chip prints it. */
    public chip(d: number, at: number): [label: string, gap: string] {
        const gap = this.gap(d, at);
        return [gap <= 0 ? t("Up on {name}", { name: this.name }) : t("Down on {name}", { name: this.name }), `${gap <= 0 ? "−" : "+"}${Math.abs(gap).toFixed(2)}`];
    }

    public dispose(): void {
        this._game.disposeAthlete(ID);
        this._ink.material.dispose();
    }
}
