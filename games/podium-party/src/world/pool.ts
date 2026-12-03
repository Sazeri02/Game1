import { Color3, CreateCylinder, CreateGround, CreatePlane, DynamicTexture, MaterialPluginBase, Matrix, Mesh, StandardMaterial, TransformNode, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { Crowd, type Seat } from "./crowd";
import { GeoBuilder, hex, mixColor } from "./geo";
import { FONT_BODY, FONT_DISPLAY, stripe } from "./paint";

export const POOL = {
    length: 50,
    lanes: 8,
    laneWidth: 2.5,
    startX: -25,
    endX: 25,
    deckY: 0.3,
    waterY: 0,
    depth: 2.2,
};

/** The diving tower at the start end: the 10 m platform's front edge and its top. */
export const TOWER = {
    x: -29,
    z: 0,
    edgeX: -23.6,
    topY: POOL.deckY + 10,
};

export function poolLaneZ(lane: number): number {
    return (lane - (POOL.lanes + 1) / 2) * POOL.laneWidth;
}

/** Gentle animated waves on the water surface (vertex shader). */
class WavePlugin extends MaterialPluginBase {
    public static time = 0;
    constructor(material: Material) {
        super(material, "Waves", 120, { WAVES: false }, true, true);
    }
    public override prepareDefines(defines: any): void {
        defines.WAVES = true;
    }
    public override getClassName(): string {
        return "WavePlugin";
    }
    public override getUniforms() {
        return { ubo: [{ name: "waveTime", size: 1, type: "float" }], vertex: `#ifdef WAVES\nuniform float waveTime;\n#endif` };
    }
    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat("waveTime", WavePlugin.time);
    }
    public override getCustomCode(shaderType: string): { [k: string]: string } | null {
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_UPDATE_POSITION: `
                #ifdef WAVES
                positionUpdated.y += sin(position.x * 1.7 + waveTime * 1.6) * 0.025 + sin(position.z * 2.3 - waveTime * 1.3) * 0.02;
                #endif`,
        };
    }
}

export class Pool {
    public readonly root: TransformNode;
    public readonly crowd: Crowd;
    public readonly scoreboard: DynamicTexture;
    public readonly tower: Mesh;
    private readonly _waterTex: DynamicTexture;
    private _ropes: Mesh | null = null;
    private readonly _racing: Mesh[] = [];
    private _t = 0;
    /** Architecture baked into the sun shade. */
    public readonly shadeCasters: Mesh[] = [];

    constructor(private readonly _scene: Scene) {
        this.root = new TransformNode("pool", _scene);
        this._buildTank();
        this._waterTex = this._buildWater();
        this._buildRopes();
        this._buildBlocks();
        this.tower = this._buildTower();
        const seats = this._buildHall();
        this.crowd = new Crowd(_scene, seats);
        for (const m of this.crowd.meshes) m.parent = this.root;
        this.scoreboard = this._buildScoreboard();
        this.drawBoard("50m FREESTYLE", "FINAL");
    }

    private _add<T extends TransformNode>(m: T): T {
        m.parent = this.root;
        return m;
    }

    private _buildTank(): void {
        const s = this._scene;
        const W = POOL.lanes * POOL.laneWidth + 1;
        const L = POOL.length;
        // floor with lane stripes (texture)
        const floor = CreateGround("poolFloor", { width: L, height: W, subdivisions: 1 }, s);
        floor.position.y = -POOL.depth;
        const tex = new DynamicTexture("poolFloorTex", { width: 512, height: 256 }, s, true);
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = "#8fd0d8";
        c.fillRect(0, 0, 512, 256);
        c.strokeStyle = "rgba(246,238,220,0.45)";
        for (let x = 0; x < 512; x += 10) {
            c.beginPath();
            c.moveTo(x, 0);
            c.lineTo(x, 256);
            c.stroke();
        }
        for (let y = 0; y < 256; y += 10) {
            c.beginPath();
            c.moveTo(0, y);
            c.lineTo(512, y);
            c.stroke();
        }
        c.fillStyle = PALETTE.ink;
        for (let l = 0; l < POOL.lanes; l++) {
            const y = ((l + 0.5) / POOL.lanes) * 256 * ((W - 1) / W) + (256 / W) * 0.5;
            c.fillRect(20, y - 3, 472, 6);
            c.fillRect(20, y - 10, 6, 20);
            c.fillRect(486, y - 10, 6, 20);
        }
        tex.update(true);
        const fm = toonMaterial(s, "poolFloor", { rim: 0 });
        fm.diffuseTexture = tex;
        floor.material = fm;
        this._add(floor);
        // walls
        const g = new GeoBuilder();
        const wall = hex("#8fd0d8");
        g.box(0, -POOL.depth / 2, W / 2 + 0.1, L, POOL.depth, 0.2, wall);
        g.box(0, -POOL.depth / 2, -W / 2 - 0.1, L, POOL.depth, 0.2, wall);
        g.box(L / 2 + 0.1, -POOL.depth / 2, 0, 0.2, POOL.depth, W, wall);
        g.box(-L / 2 - 0.1, -POOL.depth / 2, 0, 0.2, POOL.depth, W, wall);
        // deck around the pool
        const deck = hex(PALETTE.paper);
        const dw = 8;
        g.box(0, POOL.deckY / 2 - 0.1, W / 2 + dw / 2, L + 2 * dw, POOL.deckY + 0.2, dw, deck);
        g.box(0, POOL.deckY / 2 - 0.1, -W / 2 - dw / 2, L + 2 * dw, POOL.deckY + 0.2, dw, deck);
        g.box(L / 2 + dw / 2, POOL.deckY / 2 - 0.1, 0, dw, POOL.deckY + 0.2, W, deck);
        g.box(-L / 2 - dw / 2, POOL.deckY / 2 - 0.1, 0, dw, POOL.deckY + 0.2, W, deck);
        // gutter edge
        g.box(0, POOL.deckY - 0.05, W / 2 + 0.25, L + 0.6, 0.1, 0.5, hex(PALETTE.teal));
        g.box(0, POOL.deckY - 0.05, -W / 2 - 0.25, L + 0.6, 0.1, 0.5, hex(PALETTE.teal));
        // touch pads at the finish
        for (let l = 1; l <= POOL.lanes; l++) g.box(L / 2 - 0.02, -0.3, poolLaneZ(l), 0.05, 0.9, POOL.laneWidth - 0.2, hex(PALETTE.butter));
        const m = g.build("poolTank", s, toonMaterial(s, "propVC", {}));
        m.receiveShadows = true;
        this._add(m);
    }

    private _buildWater(): DynamicTexture {
        const s = this._scene;
        const W = POOL.lanes * POOL.laneWidth + 1;
        const water = CreateGround("water", { width: POOL.length, height: W, subdivisions: 48 }, s);
        water.position.y = POOL.waterY;
        const tex = new DynamicTexture("caustics", { width: 256, height: 256 }, s, true);
        tex.wrapU = 1;
        tex.wrapV = 1;
        const mat = new StandardMaterial("waterMat", s);
        mat.diffuseColor = hex("#3fa9c4");
        mat.emissiveColor = hex("#2a8fb0").scale(0.55);
        mat.specularColor = new Color3(1, 1, 1);
        mat.specularPower = 90;
        mat.alpha = 0.6;
        mat.diffuseTexture = tex;
        (mat.diffuseTexture as DynamicTexture).uScale = 7;
        (mat.diffuseTexture as DynamicTexture).vScale = 4;
        mat.backFaceCulling = false;
        new WavePlugin(mat);
        water.material = mat;
        water.alphaIndex = 10;
        this._add(water);
        this._drawCaustics(tex, 0);
        return tex;
    }

    private _drawCaustics(tex: DynamicTexture, t: number): void {
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = "#cdeceb";
        c.fillRect(0, 0, 256, 256);
        c.strokeStyle = "rgba(246,238,220,0.95)";
        c.lineWidth = 5;
        for (let i = 0; i < 9; i++) {
            c.beginPath();
            for (let x = 0; x <= 256; x += 16) {
                const y = ((i * 29 + Math.sin(x * 0.045 + t * 1.3 + i) * 12 + Math.sin(x * 0.11 - t * 0.9 + i * 2) * 6) % 256 + 256) % 256;
                if (x === 0) c.moveTo(x, y);
                else c.lineTo(x, y);
            }
            c.stroke();
        }
        tex.update(true);
    }

    private _buildRopes(): void {
        const s = this._scene;
        const float = CreateCylinder("float", { diameter: 0.14, height: 0.12, tessellation: 8 }, s);
        float.rotation.z = Math.PI / 2;
        float.bakeCurrentTransformIntoVertices();
        float.material = toonMaterial(s, "float", { color: new Color3(1, 1, 1) });
        const matrices: number[] = [];
        const colors: number[] = [];
        const red = hex(PALETTE.vermilion);
        const blue = hex(PALETTE.cobalt);
        const yellow = hex(PALETTE.butter);
        const white = hex(PALETTE.paper);
        for (let k = 0; k <= POOL.lanes; k++) {
            const z = (k - POOL.lanes / 2) * POOL.laneWidth;
            for (let x = POOL.startX + 0.1; x <= POOL.endX - 0.1; x += 0.14) {
                const fromEnd = Math.min(x - POOL.startX, POOL.endX - x);
                const c = fromEnd < 5 ? red : Math.floor(x / 0.7) % 2 ? (k % 2 ? yellow : blue) : white;
                Matrix.Translation(x, 0.02, z).copyToArray(matrices, matrices.length);
                colors.push(c.r, c.g, c.b, 1);
            }
        }
        float.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, true);
        float.thinInstanceSetBuffer("color", new Float32Array(colors), 4, true);
        this._add(float);
        this._ropes = float;
    }

    private _buildBlocks(): void {
        const s = this._scene;
        const g = new GeoBuilder();
        for (let l = 1; l <= POOL.lanes; l++) {
            const z = poolLaneZ(l);
            g.box(POOL.startX - 0.45, 0.5, z, 0.6, 0.45, 0.55, hex(PALETTE.paper));
            g.box(POOL.startX - 0.42, 0.75, z, 0.66, 0.06, 0.6, hex(PALETTE.ink));
            g.box(POOL.startX - 0.7, 0.35, z, 0.1, 0.4, 0.5, hex("#8c88a0"));
        }
        const m = g.build("blocks", s, toonMaterial(s, "propVC", { backFaceCulling: false }));
        this._add(m);
        // backstroke pennant lines (racing furniture: out for diving)
        const pen = new GeoBuilder();
        const cols = [PALETTE.vermilion, PALETTE.paper, PALETTE.cobalt, PALETTE.butter].map(hex);
        for (const x of [POOL.startX + 5, POOL.endX - 5]) {
            const W = POOL.lanes * POOL.laneWidth + 2;
            for (let i = 0; i < 26; i++) {
                const z = -W / 2 + (W * (i + 0.5)) / 26;
                const c = cols[i % cols.length];
                const a = pen.vertex(x, 1.8, z - 0.32, c);
                const b = pen.vertex(x, 1.8, z + 0.32, c);
                const d = pen.vertex(x, 1.45, z, c);
                pen.tri(a, b, d);
                pen.tri(a, d, b);
            }
        }
        const pm = pen.build("pennants", s, toonMaterial(s, "propVC", { backFaceCulling: false }));
        this._add(pm);
        this._racing.push(pm);
        for (const x of [POOL.startX + 5, POOL.endX - 5]) {
            for (const z of [-11.5, 11.5]) {
                const pole = CreateCylinder("pennantPole", { diameter: 0.06, height: 2, tessellation: 6 }, s);
                pole.position.set(x, 1, z);
                pole.material = toonMaterial(s, "steel", { color: hex("#5d5874") });
                this._add(pole);
                this._racing.push(pole);
            }
        }
    }

    /** Lane ropes and backstroke pennants: in for racing, out for diving. */
    public setRopes(on: boolean): void {
        this._ropes?.setEnabled(on);
        for (const m of this._racing) m.setEnabled(on);
    }

    /**
     * A modernist concrete diving tower: one slab column with cantilevered 3, 5, 7.5 and 10 m
     * platforms stepping out to alternate sides, a stair up the back, teal non-slip mats and
     * the podium stripe on the 10 m fascia.
     */
    private _buildTower(): Mesh {
        const s = this._scene;
        const g = new GeoBuilder();
        const concrete = hex("#efe4cb");
        const under = hex("#d8cbb0");
        const mat = hex(PALETTE.teal);
        const steel = hex("#5d5874");
        const { x: X, z: Z, edgeX, topY } = TOWER;
        // the column, with a recessed shadow groove up its face
        g.box(X, topY / 2, Z, 2.2, topY, 2.6, concrete);
        g.box(X + 1.11, topY / 2, Z, 0.04, topY - 1, 0.5, under);
        // platforms: [top height, reach, side]
        const plats: [number, number, number][] = [
            [3.3, 3.0, -1],
            [5.3, 3.6, 1],
            [7.8, 4.4, -1],
        ];
        for (const [y, reach, side] of plats) {
            const z = Z + side * 2.2;
            const len = reach + 0.6;
            const cx = X + 1.1 + reach - len / 2;
            g.box(cx, y - 0.16, z, len, 0.32, 1.9, concrete);
            g.box(cx, y - 0.34, z, len, 0.04, 1.8, under);
            g.box(cx + 0.1, y + 0.02, z, len - 0.4, 0.04, 1.7, mat);
            // the arm back to the column
            g.box(X + 0.6, y - 0.16, Z + side * 1.2, 1.2, 0.32, 0.8, concrete);
        }
        // the 10 m: a long cantilever with a deeper fascia carrying the stripe
        const len10 = edgeX - (X - 0.8);
        const c10 = X - 0.8 + len10 / 2;
        g.box(c10, topY - 0.25, Z, len10, 0.5, 2.6, concrete);
        g.box(c10, topY - 0.52, Z, len10 - 0.2, 0.04, 2.5, under);
        g.box(c10 + 0.15, topY + 0.02, Z, len10 - 0.5, 0.04, 2.3, mat);
        PALETTE.stripe.forEach((c, i) => g.box(edgeX + 0.015, topY - 0.06 - i * 0.085, Z, 0.03, 0.085, 2.6, hex(c)));
        // a tapering strut under the cantilever
        for (let i = 0; i < 6; i++) {
            const t = i / 6;
            g.box(X + 1.3 + t * 2.6, topY - 0.7 - (1 - t) * 1.6, Z, 0.45, 0.4 + (1 - t) * 3.2, 0.5, concrete);
        }
        // hand rails on the 10 m
        for (const side of [1, -1]) {
            const z = Z + side * 1.22;
            for (let x = X - 0.6; x < edgeX - 1.2; x += 1.1) g.box(x, topY + 0.5, z, 0.05, 1.0, 0.05, steel);
            g.box((X - 0.6 + edgeX - 1.25) / 2, topY + 1.0, z, edgeX - 1.25 - (X - 0.6), 0.06, 0.06, steel);
            g.box((X - 0.6 + edgeX - 1.25) / 2, topY + 0.55, z, edgeX - 1.25 - (X - 0.6), 0.04, 0.04, steel);
        }
        // a stair up the back: flights between landings
        const flights = 6;
        const rise = topY / flights;
        for (let f = 0; f < flights; f++) {
            const side = f % 2 ? 1 : -1;
            for (let k = 0; k < 9; k++) {
                const y = f * rise + ((k + 1) * rise) / 9;
                g.box(X - 1.6, y - 0.06, Z + side * (1.1 - (k * 2.2) / 9) * (f % 2 ? -1 : 1), 0.9, 0.12, 0.26, under);
            }
            g.box(X - 1.6, (f + 1) * rise - 0.06, Z + (f % 2 ? -1 : 1) * 1.3, 0.9, 0.12, 0.6, concrete);
        }
        g.box(X - 2.08, topY / 2 + 0.5, Z, 0.05, topY, 2.8, steel);
        const m = g.build("diveTower", s, toonMaterial(s, "tower", { rim: 0.05 }), { flat: true });
        m.receiveShadows = true;
        this._add(m);
        return m;
    }

    private _buildHall(): Seat[] {
        const s = this._scene;
        const seats: Seat[] = [];
        const g = new GeoBuilder();
        const palette = PALETTE.stripe.map(hex);
        // bleachers on both long sides
        for (const side of [1, -1]) {
            const z0 = side * 18;
            for (let r = 0; r < 14; r++) {
                const z = z0 + side * r * 0.85;
                const y = 0.3 + r * 0.55;
                const band = Math.min(4, Math.floor(r / 3));
                const c = palette[band];
                g.box(0, y / 2, z + side * 0.42, 64, y, 0.85, mixColor(c, hex(PALETTE.ink), r % 3 === 2 ? 0.12 : 0));
                for (let x = -30; x <= 30; x += 0.72) {
                    if (Math.random() > 0.78) continue;
                    if (Math.abs(x % 12) < 0.8) continue;
                    seats.push({ x, y, z: z + side * 0.42, yaw: side > 0 ? Math.PI : 0, band });
                }
            }
        }
        // hall walls (far ends) and floor
        // hall floor around (not over) the pool + deck
        const fl = hex("#e6d9bf");
        g.box(0, -0.1, 29, 120, 0.2, 22, fl);
        g.box(0, -0.1, -29, 120, 0.2, 22, fl);
        g.box(47, -0.1, 0, 28, 0.2, 36, fl);
        g.box(-47, -0.1, 0, 28, 0.2, 36, fl);
        const hallWall = hex(PALETTE.paper);
        g.box(-40, 12, 0, 1, 24, 62, hallWall);
        g.box(40, 12, 0, 1, 24, 62, hallWall);
        g.box(0, 12, 31, 82, 24, 1, hallWall);
        g.box(0, 12, -31, 82, 24, 1, hallWall);
        // window band, and the podium stripe running round the hall under it
        g.box(0, 17, 30.4, 78, 6, 0.3, hex("#7fb8c8"));
        g.box(0, 17, -30.4, 78, 6, 0.3, hex("#7fb8c8"));
        PALETTE.stripe.forEach((c, i) => {
            const y = 13.6 - i * 0.5;
            g.box(0, y, 30.35, 78, 0.5, 0.3, hex(c));
            g.box(0, y, -30.35, 78, 0.5, 0.3, hex(c));
            g.box(39.4, y, 0, 0.3, 0.5, 60, hex(c));
            g.box(-39.4, y, 0, 0.3, 0.5, 60, hex(c));
        });
        const hall = g.build("hall", s, toonMaterial(s, "hall", { rim: 0.05 }), { flat: true });
        this._add(hall);
        // wavy roof
        const roof = new GeoBuilder();
        const nx = 40;
        const nz = 20;
        for (let i = 0; i <= nx; i++) {
            for (let k = 0; k <= nz; k++) {
                const x = -40 + (80 * i) / nx;
                const z = -31 + (62 * k) / nz;
                const y = 24 + Math.sin((i / nx) * Math.PI) * 6 + Math.sin((k / nz) * Math.PI * 2) * 1.2;
                roof.vertex(x, y, z, mixColor(hex(PALETTE.paper), hex("#d9cdb4"), k % 2 ? 0.5 : 0));
            }
        }
        for (let i = 0; i < nx; i++) {
            for (let k = 0; k < nz; k++) {
                const a = i * (nz + 1) + k;
                roof.quad(a, a + 1, a + nz + 2, a + nz + 1);
            }
        }
        roof.orient(() => [0, -1, 0]);
        this._add(roof.build("roof", s, toonMaterial(s, "roofIn", { emissive: new Color3(0.25, 0.28, 0.32), rim: 0 })));
        // light strips under the roof
        const lights = new GeoBuilder();
        for (let i = -3; i <= 3; i++) lights.box(i * 9, 25, 0, 0.6, 0.2, 40, [1, 1, 0.95]);
        this._add(lights.build("hallLights", s, toonMaterial(s, "lamp", { color: new Color3(1, 1, 0.92), unlit: true })));
        return seats;
    }

    private _buildScoreboard(): DynamicTexture {
        const s = this._scene;
        const tex = new DynamicTexture("poolBoard", { width: 1024, height: 512 }, s, true);
        tex.wrapU = 1;
        tex.uScale = -1;
        const mat = new StandardMaterial("poolBoardMat", s);
        mat.diffuseTexture = tex;
        mat.emissiveTexture = tex;
        mat.disableLighting = true;
        const p = CreatePlane("poolBoard", { width: 20, height: 10 }, s);
        p.material = mat;
        p.position.set(39.3, 13, 0);
        p.rotation.y = Math.PI / 2;
        this._add(p);
        return tex;
    }

    public drawBoard(title: string, sub: string, rows: { name: string; value: string }[] = []): void {
        const c = this.scoreboard.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = PALETTE.ink;
        c.fillRect(0, 0, 1024, 512);
        stripe(c, 0, 0, 1024, 14, 0);
        c.fillStyle = PALETTE.paper;
        c.font = `italic 900 58px ${FONT_DISPLAY}`;
        c.textAlign = "left";
        c.textBaseline = "middle";
        c.fillText(`${title} ${sub}`.toUpperCase(), 30, 60, 960);
        rows.slice(0, 8).forEach((r, i) => {
            const y = 130 + i * 48;
            c.fillStyle = i % 2 ? "#2a2440" : "#241f37";
            c.fillRect(0, y - 23, 1024, 46);
            c.textAlign = "left";
            c.fillStyle = i < 3 ? [PALETTE.gold, PALETTE.silver, PALETTE.bronze][i] : PALETTE.paper;
            c.font = `italic 800 40px ${FONT_DISPLAY}`;
            c.fillText(String(i + 1), 30, y);
            c.fillStyle = PALETTE.paper;
            c.font = `600 38px ${FONT_BODY}`;
            c.fillText(r.name.toUpperCase(), 90, y, 640);
            c.textAlign = "right";
            c.fillStyle = "#ffb534";
            c.font = `700 40px ${FONT_DISPLAY}`;
            c.fillText(r.value, 994, y);
        });
        this.scoreboard.update(true);
    }

    public update(dt: number): void {
        if (!this.root.isEnabled()) return;
        this._t += dt;
        WavePlugin.time = this._t;
        this.crowd.update(dt);
        if (Math.floor(this._t * 12) !== Math.floor((this._t - dt) * 12)) this._drawCaustics(this._waterTex, this._t);
    }
}

export type { Mesh, Vector3 };
