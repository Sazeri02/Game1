import { oneShader } from "../engine/ready";
import { Mesh, Quaternion, Vector3, type Scene } from "../engine/babylon";
import { INK_WEIGHT, PALETTE, setInk } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex } from "./geo";

const SEGMENTS = 18;
const UP = new Vector3(0, 1, 0);

/**
 * A fibreglass vaulting pole. It is a chain of short rigid lengths laid along a bow, so the replay
 * recorder (which keeps node transforms, not vertices) and the highlight reel (which clones them)
 * both get the bend for nothing. Bottom end first.
 */
export class VaultPole {
    public readonly parts: Mesh[] = [];
    private readonly _foot = new Vector3();
    private readonly _top = new Vector3();
    private readonly _bow = new Vector3();
    private readonly _a = new Vector3();
    private readonly _b = new Vector3();
    private readonly _d = new Vector3();

    constructor(scene: Scene) {
        const mat = toonMaterial(scene, "propVC", {});
        const make = (name: string, color: string, r: number): Mesh => {
            const g = new GeoBuilder();
            g.cylinder(0, -0.5, 0, r, r, 0.5, hex(color), 8);
            const m = g.build(name, scene, mat);
            setInk(m, INK_WEIGHT.hero);
            m.setEnabled(false);
            return m;
        };
        const kinds = { shaft: make("vaultShaft", PALETTE.butter, 0.034), band: make("vaultBand", PALETTE.paper, 0.0345), tape: make("vaultTape", PALETTE.ink, 0.039), tip: make("vaultTip", PALETTE.vermilion, 0.041) };
        for (let i = 0; i < SEGMENTS; i++) {
            const kind = i === 0 ? kinds.tip : i >= SEGMENTS - 4 ? kinds.tape : i % 4 === 3 ? kinds.band : kinds.shaft;
            const part = kind.clone(`vaultPole${i}`, null)!;
            oneShader(part);
            part.rotationQuaternion = Quaternion.Identity();
            this.parts.push(part);
        }
        for (const m of Object.values(kinds)) m.dispose();
    }

    public setEnabled(on: boolean): void {
        for (const p of this.parts) p.setEnabled(on);
    }

    /** Where along the pole a hand would be: `u` 0 = the foot, 1 = the top (as last laid). */
    public point(u: number, out = new Vector3()): Vector3 {
        const s = Math.sin(Math.PI * u);
        Vector3.LerpToRef(this._foot, this._top, u, out);
        out.x += this._bow.x * s;
        out.y += this._bow.y * s;
        out.z += this._bow.z * s;
        return out;
    }

    /** Lays the pole from `foot` to `top`, bowed sideways by `bow` at its middle. */
    public shape(foot: Vector3, top: Vector3, bow: Vector3 = Vector3.ZeroReadOnly): void {
        this._foot.copyFrom(foot);
        this._top.copyFrom(top);
        this._bow.copyFrom(bow);
        this.point(0, this._a);
        for (let i = 0; i < SEGMENTS; i++) {
            const part = this.parts[i];
            this.point((i + 1) / SEGMENTS, this._b);
            this._b.subtractToRef(this._a, this._d);
            const len = this._d.length();
            Vector3.LerpToRef(this._a, this._b, 0.5, part.position);
            // a hair of overlap closes the outside of each joint
            part.scaling.set(1, len + 0.012, 1);
            this._d.scaleInPlace(1 / Math.max(1e-5, len));
            Quaternion.FromUnitVectorsToRef(UP, this._d, part.rotationQuaternion!);
            this._a.copyFrom(this._b);
        }
    }

    public dispose(): void {
        for (const p of this.parts) p.dispose();
    }
}

/** How far a pole of length `length` bows out at its middle when its ends are `chord` apart. */
export function bowOf(length: number, chord: number): number {
    if (chord >= length) return 0;
    return (2 * chord / Math.PI) * Math.sqrt(length / chord - 1);
}
