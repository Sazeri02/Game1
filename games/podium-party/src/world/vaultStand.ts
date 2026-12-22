import { CreatePlane, DynamicTexture, Mesh, Quaternion, StandardMaterial, Color3, Vector3, Vector4, type Scene } from "../engine/babylon";
import { INK_WEIGHT, PALETTE, setInk } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex } from "./geo";
import { EVENTS_LAYOUT } from "./layout";
import { FONT_DISPLAY } from "./paint";

const PV = EVENTS_LAYOUT.poleVault;

/** The vault's fixed points (m): the back wall of the box, the plane of the bar, the top of the bed. */
export const VAULT = {
    boxX: PV.boxX + 0.42,
    barX: PV.boxX + 1.1,
    z: PV.z,
    bedTop: 0.89,
    bedFrom: PV.boxX + 0.65,
    bedTo: PV.boxX + 6.55,
    bedHalf: 2.95,
} as const;

const BAR_HALF = 2.62;
const UPRIGHT = 7.1;

/**
 * The vault's moving parts: a striped bar on two sliding pegs, and the height board beside the bed.
 * The bar rests, rattles when it is brushed, and comes down (tumbling off the bed) when it is hit.
 * The event drives it; between events it simply stands at a display height.
 */
export class VaultStand {
    /** Origin at the middle of the bar. */
    public readonly bar: Mesh;
    /** Both pegs and their sleeves: slides with the bar's height. */
    public readonly pegs: Mesh;
    private readonly _uprights: Mesh;
    private readonly _board: Mesh;
    private readonly _tex: DynamicTexture;
    private _shown = "";
    private _height = 5.3;
    private _target = 5.3;
    private _state: "rest" | "rattle" | "fall" | "held" = "rest";
    private _t = 0;
    private _rattle = 0;
    private _side = 1;
    private readonly _vel = new Vector3();
    private readonly _spin = new Vector3();
    private readonly _rot = new Vector3();

    constructor(scene: Scene) {
        const mat = toonMaterial(scene, "propVC", {});
        const paper = hex(PALETTE.paper);
        const red = hex(PALETTE.vermilion);
        const steel = hex("#5d5874");
        const ink = hex(PALETTE.ink);

        const b = new GeoBuilder();
        const n = 11;
        const step = (BAR_HALF * 2) / n;
        for (let i = 0; i < n; i++) b.box(0, 0, -BAR_HALF + step * (i + 0.5), 0.055, 0.055, step, i % 2 ? paper : red);
        for (const s of [-1, 1]) b.box(0, 0, s * (BAR_HALF + 0.05), 0.075, 0.075, 0.1, ink);
        this.bar = b.build("vaultBar", scene, mat, { flat: true });
        this.bar.rotationQuaternion = Quaternion.Identity();
        setInk(this.bar, INK_WEIGHT.hero);

        const p = new GeoBuilder();
        for (const s of [-1, 1]) {
            const z = s * 2.8;
            p.box(0, -0.02, z, 0.24, 0.3, 0.24, hex(PALETTE.butter));
            p.box(0, -0.055, z - s * 0.16, 0.05, 0.05, 0.2, ink);
        }
        this.pegs = p.build("vaultPegs", scene, mat, { flat: true });

        const u = new GeoBuilder();
        for (const s of [-1, 1]) {
            const z = s * 2.8;
            u.box(0, UPRIGHT / 2, z, 0.13, UPRIGHT, 0.13, steel);
            u.box(0, 0.05, z, 0.9, 0.1, 0.7, steel);
            u.box(0, UPRIGHT + 0.05, z, 0.19, 0.1, 0.19, red);
            // half-metre rings, so the height reads against the bar
            for (let k = 0; k <= 5; k++) u.box(0, 4 + k * 0.5, z, 0.155, 0.045, 0.155, k % 2 ? paper : hex(PALETTE.butter));
        }
        this._uprights = u.build("vaultUprights", scene, mat, { flat: true });
        this._uprights.metadata = { ...(this._uprights.metadata ?? {}), inkWeight: INK_WEIGHT.thin };

        // the height board, on the far side of the bed and facing the grandstand
        this._tex = new DynamicTexture("vaultBoard", { width: 256, height: 128 }, scene, true);
        const m = new StandardMaterial("vaultBoardMat", scene);
        m.diffuseTexture = this._tex;
        m.emissiveColor = new Color3(0.72, 0.72, 0.72);
        m.specularColor = new Color3(0, 0, 0);
        this._board = CreatePlane("vaultBoard", { width: 1.9, height: 0.95, sideOrientation: Mesh.DOUBLESIDE, frontUVs: new Vector4(1, 0, 0, 1), backUVs: new Vector4(0, 0, 1, 1) }, scene);
        this._board.material = m;
        this._board.position.set(PV.boxX - 1.9, 0.86, PV.z - 3.5);
        this._board.rotation.y = 0.16;
        this.reset();
    }

    public get meshes(): Mesh[] {
        return [this.bar, this.pegs, this._uprights, this._board];
    }

    /** What throws a sun shadow. */
    public get casters(): Mesh[] {
        return [this.bar, this._uprights];
    }

    public get height(): number {
        return this._target;
    }

    /** True once the bar has been knocked from its pegs. */
    public get down(): boolean {
        return this._state === "fall" || this._state === "held";
    }

    /** Puts the bar back on its pegs and slides it to a height (`now`: without the travel). */
    public raise(h: number, now = false): void {
        this._target = h;
        if (now || this.down) this._height = now ? h : Math.min(this._height, h);
        this._state = "rest";
        this._rot.setAll(0);
        this._place();
    }

    public reset(): void {
        this.raise(5.3, true);
        this.setVisible(true);
    }

    /** The bar and pegs away while a highlight clip plays with its own copies. */
    public setVisible(on: boolean): void {
        this.bar.setEnabled(on);
        this.pegs.setEnabled(on);
    }

    /** A brush: the bar shivers on its pegs and stays up. */
    public rattle(strength = 1): void {
        if (this.down) return;
        this._state = "rattle";
        this._rattle = strength;
        this._t = 0;
    }

    /** Hit: the bar comes away with this velocity, one end first. */
    public knock(vx: number, vy: number, side: 1 | -1 = 1): void {
        if (this.down) return;
        this._state = "fall";
        this._t = 0;
        this._side = side;
        this._vel.set(vx, vy, 0);
        this._spin.set(0.55 * side, 0.7 * side, 4.4);
    }

    /** Somebody has hold of it: across them at this point, tipped by `roll`. */
    public carry(at: Vector3, roll = 0): void {
        this._state = "held";
        this.bar.position.copyFrom(at);
        this._rot.set(roll, 0, 0);
        Quaternion.RotationYawPitchRollToRef(0, roll, 0, this.bar.rotationQuaternion!);
    }

    /** Advance (event time): travel, rattle or fall. */
    public update(dt: number): void {
        if (dt <= 0 || this._state === "held") return;
        this._t += dt;
        if (this._state === "fall") {
            const p = this.bar.position;
            this._vel.y -= 9.81 * dt;
            p.addInPlace(this._vel.scale(dt));
            this._rot.addInPlace(this._spin.scale(dt));
            const onBed = p.x > VAULT.bedFrom && p.x < VAULT.bedTo;
            const floor = (onBed ? VAULT.bedTop : 0) + 0.04 + Math.abs(Math.sin(this._rot.x)) * BAR_HALF * 0.9;
            if (p.y < floor) {
                p.y = floor;
                this._vel.y = Math.abs(this._vel.y) * (onBed ? 0.26 : 0.34);
                this._vel.x *= 0.45;
                this._spin.scaleInPlace(0.3);
                if (this._vel.y < 0.5) this._vel.y = 0;
                // it settles flat across the mat
                this._rot.x *= 0.5;
            }
        } else {
            this._height += (this._target - this._height) * (1 - Math.exp(-dt * 7));
            if (Math.abs(this._target - this._height) < 0.002) this._height = this._target;
            const shake = this._state === "rattle" ? this._rattle * Math.exp(-this._t * 2.1) : 0;
            if (this._state === "rattle" && shake < 0.01) this._state = "rest";
            this._rot.set(Math.sin(this._t * 37) * 0.016 * shake * this._side, Math.sin(this._t * 29 + 1) * 0.02 * shake, Math.sin(this._t * 41) * 0.7 * shake);
            this._place(Math.abs(Math.sin(this._t * 33)) * 0.05 * shake);
            return;
        }
        Quaternion.RotationYawPitchRollToRef(this._rot.y, this._rot.x, this._rot.z, this.bar.rotationQuaternion!);
    }

    private _place(lift = 0): void {
        this.bar.position.set(VAULT.barX, this._height + 0.03 + lift, VAULT.z);
        this.pegs.position.set(VAULT.barX, this._height, VAULT.z);
        this._uprights.position.set(VAULT.barX, 0, VAULT.z);
        Quaternion.RotationYawPitchRollToRef(this._rot.y, this._rot.x, this._rot.z, this.bar.rotationQuaternion!);
        this._print();
    }

    private _print(): void {
        const text = this._target.toFixed(2);
        if (text === this._shown) return;
        this._shown = text;
        const c = this._tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = PALETTE.ink;
        c.fillRect(0, 0, 256, 128);
        c.fillStyle = PALETTE.olive;
        c.fillRect(0, 112, 256, 16);
        c.fillStyle = PALETTE.butter;
        c.font = `italic 800 88px ${FONT_DISPLAY}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(text, 128, 58);
        this._tex.update();
    }
}
