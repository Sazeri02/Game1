import { Color3, CreateCylinder, CreateGround, CreatePlane, DynamicTexture, MaterialPluginBase, Matrix, Mesh, StandardMaterial, TransformNode, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { ClothWave } from "../engine/wave";
import { toonMaterial } from "../engine/toon";
import { Crowd } from "./crowd";
import { HALL, buildNatatorium, type NatatoriumBuild } from "./natatorium";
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

/**
 * Water shading. The floor prints a moving caustic net (cell edges of an animated Voronoi
 * pattern, domain-warped), bright where the window sun lands and faint in the shade. The surface
 * ripples in the vertex shader, sheens toward the hall's paper colour at grazing angles and
 * catches sun glints in the light patches.
 */
class WaterPlugin extends MaterialPluginBase {
    public static time = 0;
    constructor(
        material: Material,
        private readonly _surface: boolean
    ) {
        super(material, "Water", 320, { WATER: false, WATER_SURFACE: false }, true, true);
    }
    public override prepareDefines(defines: any): void {
        defines.WATER = true;
        defines.WATER_SURFACE = this._surface;
    }
    public override getClassName(): string {
        return "WaterPlugin";
    }
    public override getUniforms() {
        return {
            ubo: [{ name: "waterTime", size: 1, type: "float" }],
            vertex: `#ifdef WATER\nuniform float waterTime;\n#endif`,
            fragment: `#ifdef WATER\nuniform float waterTime;\n#endif`,
        };
    }
    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat("waterTime", WaterPlugin.time);
    }
    public override getCustomCode(shaderType: string): { [k: string]: string } | null {
        if (shaderType === "vertex") {
            return {
                CUSTOM_VERTEX_UPDATE_POSITION: `
                    #ifdef WATER_SURFACE
                    positionUpdated.y += sin(position.x * 1.7 + waterTime * 1.6) * 0.025 + sin(position.z * 2.3 - waterTime * 1.3) * 0.02;
                    #endif`,
            };
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef WATER
                vec2 waterHash(vec2 p) {
                    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
                    return fract(sin(p) * 43758.5453);
                }
                // distance to the nearest cell edge of an animated Voronoi pattern
                float waterEdge(vec2 p, float t) {
                    vec2 ip = floor(p);
                    vec2 fp = fract(p);
                    float f1 = 8.0;
                    float f2 = 8.0;
                    for (int j = -1; j <= 1; j++) {
                        for (int i = -1; i <= 1; i++) {
                            vec2 g = vec2(float(i), float(j));
                            vec2 o = waterHash(ip + g);
                            o = 0.5 + 0.4 * sin(t + 6.2831 * o);
                            float d = length(g + o - fp);
                            if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
                        }
                    }
                    return f2 - f1;
                }
                float waterNet(vec2 p, float t, float width) {
                    p += 0.18 * vec2(sin(p.y * 1.9 + t * 1.1), sin(p.x * 1.6 - t * 0.9));
                    float e = waterEdge(p, t * 0.9);
                    float e2 = waterEdge(p * 1.7 + 3.1, t * 1.3);
                    return max(1.0 - smoothstep(0.0, width, e), 0.6 * (1.0 - smoothstep(0.0, width * 0.8, e2)));
                }
                #endif`,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef WATER
                {
                    float sunAmt = 1.0;
                    #ifdef TOON
                    sunAmt = toonShade;
                    #endif
                    #ifdef WATER_SURFACE
                    vec3 V = normalize(vEyePosition.xyz - vPositionW);
                    float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
                    color.rgb = mix(color.rgb, vec3(0.93, 0.95, 0.92), fres * 0.55);
                    // a soft sheen, not a bright net: the surface lies over the swimmers' limbs
                    float glint = waterNet(vPositionW.xz * vec2(0.35, 0.6), waterTime * 0.8, 0.035);
                    color.rgb += vec3(1.0, 0.97, 0.88) * glint * (0.04 + 0.16 * sunAmt);
                    #else
                    float net = waterNet(vPositionW.xz * 0.55, waterTime * 0.7, 0.085);
                    color.rgb = mix(color.rgb, vec3(1.0, 0.99, 0.92), net * (0.22 + 0.55 * sunAmt));
                    #endif
                }
                #endif`,
        };
    }
}

/** Lane-line floats ride the swell (the same waves as the water surface) and spin on the rope. */
class RopePlugin extends MaterialPluginBase {
    constructor(material: Material) {
        super(material, "Rope", 300, { ROPE: false }, true, true);
    }
    public override prepareDefines(defines: any): void {
        defines.ROPE = true;
    }
    public override getClassName(): string {
        return "RopePlugin";
    }
    public override getUniforms() {
        return {
            ubo: [{ name: "ropeTime", size: 1, type: "float" }],
            vertex: `#ifdef ROPE\nuniform float ropeTime;\n#endif`,
        };
    }
    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat("ropeTime", WaterPlugin.time);
    }
    public override getCustomCode(shaderType: string): { [k: string]: string } | null {
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_UPDATE_POSITION: `
                #if defined(ROPE) && defined(INSTANCES)
                {
                    vec2 wp = world3.xz;
                    float t = ropeTime;
                    float h = sin(wp.x * 1.7 + t * 1.6) * 0.025 + sin(wp.y * 2.3 - t * 1.3) * 0.02;
                    float slope = cos(wp.x * 1.7 + t * 1.6) * 0.0425;
                    float a = t * 1.1 + wp.x * 2.3 + wp.y;
                    float c = cos(a), sn = sin(a);
                    float tz = slope * 0.8;
                    float cz = cos(tz), sz = sin(tz);
                    vec3 p = positionUpdated;
                    p = vec3(p.x, p.y * c - p.z * sn, p.y * sn + p.z * c);
                    p = vec3(p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z);
                    positionUpdated = p + vec3(0.0, h, 0.0);
                    #ifdef NORMAL
                    vec3 nn = normalUpdated;
                    nn = vec3(nn.x, nn.y * c - nn.z * sn, nn.y * sn + nn.z * c);
                    normalUpdated = vec3(nn.x * cz - nn.y * sz, nn.x * sz + nn.y * cz, nn.z);
                    #endif
                }
                #endif`,
        };
    }
}

export class Pool {
    public readonly root: TransformNode;
    public readonly crowd: Crowd;
    public readonly scoreboard: DynamicTexture;
    public readonly tower: Mesh;
    private _ropes: Mesh | null = null;
    private readonly _racing: Mesh[] = [];
    private _t = 0;
    /** Architecture baked into the sun shade. */
    public readonly shadeCasters: Mesh[] = [];
    private readonly _hall: NatatoriumBuild;

    constructor(private readonly _scene: Scene) {
        this.root = new TransformNode("pool", _scene);
        this._buildTank();
        this._buildWater();
        this._buildRopes();
        this._buildBlocks();
        this.tower = this._buildTower();
        this.shadeCasters.push(this.tower);
        this._hall = buildNatatorium(_scene);
        for (const m of this._hall.meshes) this._add(m);
        for (const n of this._hall.nodes) this._add(n);
        this.shadeCasters.push(...this._hall.shadeCasters);
        this.crowd = new Crowd(_scene, this._hall.seats, { seatTop: 0.21 });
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
        const fm = toonMaterial(s, "poolFloor", { rim: 0, halftone: 0.3 });
        fm.diffuseTexture = tex;
        new WaterPlugin(fm, false);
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

    private _buildWater(): void {
        const s = this._scene;
        const W = POOL.lanes * POOL.laneWidth + 1;
        const water = CreateGround("water", { width: POOL.length, height: W, subdivisions: 48 }, s);
        water.position.y = POOL.waterY;
        const mat = toonMaterial(s, "waterMat", { color: hex("#2f9fbf"), alpha: 0.58, backFaceCulling: false, rim: 0, halftone: 0.2 });
        mat.emissiveColor = hex("#1f7fa0").scale(0.35);
        new WaterPlugin(mat, true);
        water.material = mat;
        water.alphaIndex = 10;
        this._add(water);
    }

    private _buildRopes(): void {
        const s = this._scene;
        // a racing lane-line disc: a hub flaring to a finned rim (the fins kill the wake), on the
        // rope's axis (x). Thin-instanced; the shader floats each one on the swell and spins it.
        const g = new GeoBuilder();
        const seg = 12;
        const profile: [number, number][] = [
            [-0.068, 0.028],
            [-0.042, 0.05],
            [-0.012, 0.074],
            [0.012, 0.074],
            [0.042, 0.05],
            [0.068, 0.028],
        ];
        for (const [x, r] of profile) {
            for (let j = 0; j <= seg; j++) {
                const a = (j / seg) * Math.PI * 2;
                const fin = r > 0.07 ? 1 + 0.12 * Math.cos(a * 6) : 1;
                g.vertex(x, Math.cos(a) * r * fin, Math.sin(a) * r * fin);
            }
        }
        for (let i = 0; i < profile.length - 1; i++) {
            for (let j = 0; j < seg; j++) {
                const a = i * (seg + 1) + j;
                g.quad(a, a + 1, a + seg + 2, a + seg + 1);
            }
        }
        g.orient((_x, y, z) => [0, y, z]);
        for (const [end, x] of [
            [0, profile[0][0]],
            [profile.length - 1, profile[profile.length - 1][0]],
        ]) {
            const c = g.vertex(x, 0, 0);
            const f = g.indices.length;
            for (let j = 0; j < seg; j++) g.tri(c, end * (seg + 1) + j, end * (seg + 1) + j + 1);
            g.orient(() => [Math.sign(x), 0, 0], f);
        }
        const mat = toonMaterial(s, "laneFloat", { color: new Color3(1, 1, 1), gloss: 0.5, glossPower: 30 });
        new RopePlugin(mat);
        const float = g.build("laneFloats", s, mat);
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
        // the floats bob a few centimetres: keep them all in the bounds
        float.thinInstanceRefreshBoundingInfo(false);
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
        p.position.set(HALL.x - 0.08, 14.2, 0);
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
        WaterPlugin.time = this._t;
        ClothWave.time += dt;
        this.crowd.update(dt);
        this._hall.update(dt);
    }
}

export type { Mesh, Vector3 };
