import { Color3, CreateGround, CreatePlane, DynamicTexture, MaterialPluginBase, Matrix, Mesh, StandardMaterial, TransformNode, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
import { INK_WEIGHT, PALETTE } from "../engine/look";
import { ClothWave } from "../engine/wave";
import { toonMaterial } from "../engine/toon";
import { Crowd } from "./crowd";
import { VenueLights, type NightControl } from "./venueLights";
import { HALL, buildNatatorium, type NatatoriumBuild } from "./natatorium";
import { GeoBuilder, hex } from "./geo";
import { FONT_BODY, FONT_DISPLAY, gamesSun, stripe } from "./paint";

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
 * The water and the floating discs share the same swell. In the fragment shader the
 * normals also include two shorter wave trains. A reflected ray hits the roof, windows
 * or lamps at their actual heights, so the highlights move with the broadcast camera.
 * No mirror scene, extra render targets or texture readback.
 */
class WaterPlugin extends MaterialPluginBase {
    public static time = 0;
    public night = 0;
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
            ubo: [{ name: "waterPhase", size: 2, type: "vec2" }],
            vertex: `#ifdef WATER\nuniform vec2 waterPhase;\n#endif`,
            fragment: `#ifdef WATER\nuniform vec2 waterPhase;\n#endif`,
        };
    }
    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat2("waterPhase", WaterPlugin.time, this.night);
    }
    public override getCustomCode(shaderType: string): { [k: string]: string } | null {
        if (shaderType === "vertex") {
            return {
                CUSTOM_VERTEX_UPDATE_POSITION: `
                    #ifdef WATER_SURFACE
                    positionUpdated.y += sin(position.x * 1.7 + waterPhase.x * 1.6) * 0.025 + sin(position.z * 2.3 - waterPhase.x * 1.3) * 0.02;
                    #endif`,
            };
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef WATER
                // Distance to a hexagonal cell boundary, domain-warped twice.
                // Two lattice samples replace the original nine-site nearest-distance search.
                float waterNet(vec2 p, float t) {
                    p += 0.23 * sin(p.yx * vec2(2.3, 1.9) + t * vec2(1.4, -1.2));
                    p += 0.09 * sin(4.1 * p.yx + p * 2.7 - t);
                    vec2 span = vec2(1.0, 1.73205);
                    vec2 a = mod(p, span) - span * 0.5;
                    vec2 b = mod(p + span * 0.5, span) - span * 0.5;
                    vec2 k = abs(dot(a,a) < dot(b,b) ? a : b);
                    float d = max(k.x, dot(k, vec2(0.5,0.866025)));
                    return smoothstep(0.452 - min(fwidth(d), 0.06), 0.505, d);
                }
                vec2 waterSlope(vec2 w, float t, float detail) {
                    vec2 swell = cos(w * vec2(1.7, 2.3) + vec2(1.6, -1.3) * t);
                    vec2 p = w + 0.113 * swell.yx;
                    vec3 wave = sin(vec3(dot(p, vec2(3.4, 10.7)), dot(p, vec2(-5.3, 9.6)), dot(p, vec2(8.7, 18.3))) + vec3(-1.8, 1.2, 0.9) * t);
                    return vec2(0.0425, 0.046) * swell + detail * vec2(
                        dot(wave, vec3(0.014, -0.016, 0.011)), dot(wave, vec3(0.045, 0.03, 0.021))
                    );
                }
                #endif`,
            CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
                #if defined(WATER) && defined(DIFFUSE) && !defined(WATER_SURFACE)
                // Bend only the submerged mosaic. Athletes and ropes stay crisp.
                vec2 offset = waterSlope(vPositionW.xz, waterPhase.x, 0.72) / vec2(50.0, 21.0);
                baseColor.rgb = texture2D(diffuseSampler, vDiffuseUV + offset).rgb;
                #endif`,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef WATER
                {
                    float sunAmt = 1.0;
                    #ifdef TOON
                    sunAmt = toonShade;
                    #endif
                    vec2 w = vPositionW.xz;
                    float t = waterPhase.x;
                    float night = waterPhase.y;
                    float detail = 1.0 - smoothstep(0.06, 0.23, length(fwidth(w)));
                    float edge = max(smoothstep(8.5, 10.55, abs(w.y)), smoothstep(22.6, 25.1, abs(w.x)));
                    #ifdef WATER_SURFACE
                    vec3 V = normalize(vEyePosition.xyz - vPositionW);
                    vec2 slope = waterSlope(w, t, detail);
                    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
                    vec3 R = reflect(-V, N);
                    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.2);
                    float elevation = max(0.06, R.y);
                    vec2 direction = R.xz / elevation;
                    vec2 limits = vec2(${HALL.x}.0, ${HALL.z}.0);
                    vec2 wallDistance = (limits - w * sign(R.xz)) / max(abs(R.xz), vec2(0.001));
                    float reach = min(wallDistance.x, wallDistance.y);
                    float wallY = reach * elevation;

                    // Glazing over the terraces and the band of poolside signage.
                    vec2 wall = w + reach * R.xz;
                    float glazing = smoothstep(${HALL.baseTop}, 10.2, wallY) * (1.0 - smoothstep(21.0, ${HALL.ringBottom}, wallY));
                    float pane = abs(fract(wall.x / ${HALL.period}) - 0.5);
                    glazing *= 1.0 - 0.64 * smoothstep(0.37, 0.5, pane);
                    vec3 sky = mix(vec3(0.76, 1.0, 0.99), vec3(0.36, 0.49, 0.96), night);
                    vec3 reflected = mix(vec3(0.02, 0.21, 0.43), sky, glazing);
                    // The skylights and the ribs between them share the hall's pitch.
                    vec2 roof = w + direction * ${HALL.ridgeY};
                    float bay = abs(fract(roof.x / ${HALL.period}) - 0.5);
                    float slot = 1.0 - smoothstep(0.055, 0.097, bay);
                    vec3 soffit = mix(vec3(0.09, 0.48, 0.67), vec3(0.14, 0.12, 0.55), night);
                    vec3 strip = mix(soffit, sky, slot);
                    strip += vec3(0.14, 0.65, 0.82) * smoothstep(0.43, 0.482, bay) * (0.42 + night);
                    reflected = mix(reflected, strip, smoothstep(21.4, 25.0, wallY));

                    // Warm pendant glints, stretched by the short transverse ripples.
                    vec2 lamps = w + direction * 18.25;
                    vec2 lampOffset = vec2((fract(lamps.x / ${HALL.period} + 0.5) - 0.5) * ${HALL.period}, mod(lamps.y, 10.0) - 5.0);
                    float lamp = (1.0 - smoothstep(0.48, 1.48, length(lampOffset))) * (1.0 - smoothstep(15.5, 18.3, abs(lamps.y)));
                    lamp *= (1.0 - smoothstep(36.0, 39.0, abs(lamps.x))) * detail;
                    float contact = smoothstep(0.81, 1.0, edge);
                    float glint = smoothstep(0.106, 0.131, slope.y + slope.x * 0.55) * detail * (0.36 + sunAmt * 0.64);
                    float caustic = sin(1.6 * w.x + w.y - 1.4 * t) + sin(2.3 * w.y + t);
                    vec3 lagoon = mix(vec3(0.01, 0.35, 0.68), vec3(0.02, 0.79, 0.9), sunAmt);
                    lagoon = mix(lagoon, vec3(0.0, 0.27 + 0.31 * sunAmt, 0.75), night);
                    vec3 body = mix(color.rgb, lagoon, 0.84) + vec3(0.02, 0.046, 0.034) * caustic;
                    body += vec3(0.0, 0.27, 0.23) * edge * (0.35 + night);
                    float reflection = 0.32 + 0.52 * fres;
                    color.rgb = mix(body, reflected, reflection);
                    color.rgb += vec3(1.0, 0.9, 0.66) * lamp * (0.64 + 0.29 * night);
                    color.rgb += vec3(0.88, 1.0, 0.99) * (glint * 0.51 + contact * 0.21);
                    color.a = 0.39 + 0.26 * fres + 0.12 * lamp + 0.06 * glint;
                    #else
                    float net = waterNet(w * 0.77, t * 0.72);
                    float crossNet = waterNet(w * vec2(1.11, -1.25) - 0.08 * t, t * 0.48);
                    float caustic = net * 0.68 + crossNet * 0.19 + net * crossNet * 0.4;
                    vec3 body = color.rgb * mix(vec3(0.59, 0.87, 1.0), vec3(0.36, 0.81, 1.0), night);
                    body += vec3(0.0, 0.24, 0.25) * edge * (0.45 + night);
                    color.rgb = mix(body, vec3(0.76, 1.0, 0.93), caustic * (0.18 + 0.48 * sunAmt + 0.14 * edge) * (0.59 + detail * 0.41));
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
    private readonly _lighting: NightControl;
    private readonly _waterMaterials: WaterPlugin[] = [];

    constructor(private readonly _scene: Scene) {
        this.root = new TransformNode("pool", _scene);
        const lights = new VenueLights();
        this._buildTank(lights);
        this._buildWater();
        this._buildRopes();
        this._buildBlocks();
        this.tower = this._buildTower(lights);
        this.shadeCasters.push(this.tower);
        this._hall = buildNatatorium(_scene, lights);
        this._lighting = lights.build(_scene, "aquatic", (m) => this._add(m));
        for (const m of this._hall.meshes) this._add(m);
        for (const n of this._hall.nodes) this._add(n);
        this.shadeCasters.push(...this._hall.shadeCasters);
        this.crowd = new Crowd(_scene, this._hall.seats, { seatTop: 0.21 });
        for (const m of this.crowd.meshes) m.parent = this.root;
        this.scoreboard = this._buildScoreboard();
        this.drawBoard("50m FREESTYLE", "FINAL");
    }

    public setNight(value: number): void {
        this._lighting(value);
        for (const material of this._waterMaterials) material.night = value;
    }

    private _add<T extends TransformNode>(m: T): T {
        m.parent = this.root;
        return m;
    }

    private _buildTank(lights: VenueLights): void {
        const s = this._scene;
        const W = POOL.lanes * POOL.laneWidth + 1;
        const L = POOL.length;
        // A 50 cm grid of variegated ceramic tile under the racing stripes.
        const floor = CreateGround("poolFloor", { width: L, height: W, subdivisions: 1 }, s);
        floor.position.y = -POOL.depth;
        const unit = 20;
        const tex = new DynamicTexture("poolFloorTex", { width: L * unit, height: W * unit }, s, true);
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = "#a5e9e5";
        c.fillRect(0, 0, L * unit, W * unit);
        const mosaic = ["#75d4dd", "#76dbe2", "#6ed3e0", "#70d8da", "#6cd5e3"];
        for (let x = 0; x < L * unit; x += unit / 2) {
            for (let y = 0; y < W * unit; y += unit / 2) {
                c.fillStyle = mosaic[Math.floor(Math.abs(Math.sin(x * 7.2 - y * 3.1)) * 4.99)];
                c.fillRect(x, y, unit / 2 - 0.75, unit / 2 - 0.75);
            }
        }
        c.fillStyle = "#104572";
        for (let l = 1; l <= POOL.lanes; l++) {
            const y = (poolLaneZ(l) + W / 2) * unit;
            c.fillRect(2 * unit, y - 3, (L - 4) * unit, 6);
            for (const x of [2, L - 2]) c.fillRect(x * unit - 3, y - 11, 6, 22);
        }
        tex.update(true);
        const fm = toonMaterial(s, "poolFloor", { rim: 0, halftone: 0.2 });
        fm.diffuseTexture = tex;
        this._waterMaterials.push(new WaterPlugin(fm, false));
        floor.material = fm;
        this._add(floor);

        const g = new GeoBuilder();
        const wall = hex("#198da7");
        const pearl = hex("#c9fffe");
        const deck = hex(PALETTE.paper);
        const dw = 8;
        const lip = hex("#109797");
        const navy = hex("#18497a");
        const shell = hex("#f7edd7");
        const y = POOL.deckY;
        const edge = W / 2;
        const end = L / 2;
        // Four inset tile fields share a world-aligned UV grid. The surrounding
        // solids are a centimetre lower to leave the coping proud of the deck.
        const tiles = new GeoBuilder();
        const panel = (x0: number, z0: number, x1: number, z1: number) => {
            const vertex = (x: number, z: number) => tiles.vertex(x, y, z, shell, x / 4, z / 4);
            tiles.quad(vertex(x0, z0), vertex(x0, z1), vertex(x1, z1), vertex(x1, z0));
        };
        for (const side of [-1, 1]) {
            g.box(0, -POOL.depth / 2, side * (edge + 0.1), L, POOL.depth, 0.2, wall);
            g.box(side * (end + 0.1), -POOL.depth / 2, 0, 0.2, POOL.depth, W, wall);
            g.box(0, y / 2 - 0.12, side * (edge + dw / 2), L + 2 * dw, y + 0.2, dw, deck);
            g.box(side * (end + dw / 2), y / 2 - 0.12, 0, dw, y + 0.2, W, deck);
            const z = side > 0 ? edge : -edge - dw;
            panel(-end - dw, z, end + dw, z + dw);
            const x = side > 0 ? end : -end - dw;
            panel(x, -edge, x + dw, edge);
            g.box(0, y - 0.06, side * (edge + 0.13), L + 0.4, 0.145, 0.33, lip);
            g.box(0, y - 0.11, side * (edge - 0.03), L, 0.065, 0.045, navy);
            g.box(0, y - 0.005, side * (edge + 0.48), L + 0.4, 0.021, 0.22, navy);
            g.box(0, y - 0.005, side * (edge + 1.22), L + 0.4, 0.021, 0.12, lip);
            const lightZ = side * (edge - 0.07);
            const rim = y - 0.14;
            // A continuous illuminated gutter with discrete underwater light ports.
            lights.panel([-end, rim, lightZ], [end, rim, lightZ], [end, rim + 0.07, lightZ], [-end, rim + 0.07, lightZ], pearl);
            lights.wash([-end, rim, lightZ], [end, rim, lightZ], [end, -0.51, lightZ], [-end, -0.51, lightZ], pearl, 0.48);
            for (let i = -5; i <= 5; i++) {
                const lx = i * 4.5;
                lights.disc([lx, -0.45, lightZ], [0.19, 0, 0], [0, 0.19, 0], pearl);
                lights.disc([lx, -0.45, lightZ - side * 0.04], [1.65, 0, 0], [0, 1.05, 0], pearl, 0.43);
                lights.disc([lx, -POOL.depth + 0.04, side * 9.85], [1.45, 0, 0], [0, 0, 2.3], pearl, 0.21);
            }
            // Two ladder hoops on each side. The rectangular rail feet have
            // matching recesses along the tile margin.
            for (const cx of [-12, 12]) {
                for (const x of [cx - 0.36, cx + 0.36]) {
                    g.box(x, y + 0.025, side * (edge + 0.57), 0.17, 0.045, 0.17, navy);
                    let prev: [number, number, number] = [x, -0.7, side * (edge - 0.18)];
                    for (let j = 0; j <= 8; j++) {
                        const a = j * Math.PI / 8;
                        const p: [number, number, number] = [x, y + 0.38 + 0.38 * Math.sin(a), side * (edge + 0.2 - 0.38 * Math.cos(a))];
                        g.tube(prev, p, 0.04, shell);
                        prev = p;
                    }
                    g.tube(prev, [x, y, prev[2]], 0.04, shell);
                }
                for (const h of [-0.46, -0.17, 0.12]) g.box(cx, h, side * (edge - 0.18), 0.74, 0.045, 0.16, shell);
            }
            for (let l = 1; l <= POOL.lanes; l++) {
                const x = side * (end - 0.02);
                const z = poolLaneZ(l);
                g.box(x, -0.28, z, 0.05, 1, POOL.laneWidth - 0.18, hex(PALETTE.butter));
                g.box(x - side * 0.04, -0.28, z, 0.04, 1.01, 0.21, navy);
                g.box(x, y - 0.04, z, 0.16, 0.09, POOL.laneWidth - 0.18, lip);
            }
        }
        const grout = new DynamicTexture("deckGlaze", { width: 256, height: 256 }, s, true);
        const ctx = grout.getContext() as unknown as CanvasRenderingContext2D;
        ctx.fillStyle = "#c7cece";
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 64; i++) {
            ctx.fillStyle = i % 7 ? "#fffcf6" : "#f2f6f3";
            ctx.fillRect((i % 8) * 32, Math.floor(i / 8) * 32, 30.5, 30.5);
        }
        grout.wrapU = grout.wrapV = 1;
        grout.update(true);
        const tileMat = toonMaterial(s, "deckCeramic", { halftone: 0.27, gloss: 0.14, glossPower: 18 });
        tileMat.diffuseTexture = grout;
        this._add(tiles.build("deckTiles", s, tileMat)).receiveShadows = true;
        const m = g.build("poolTank", s, toonMaterial(s, "propVC", {}));
        m.receiveShadows = true;
        this._add(m);
    }

    private _buildWater(): void {
        const s = this._scene;
        const W = POOL.lanes * POOL.laneWidth + 1;
        const water = CreateGround("water", { width: POOL.length, height: W, subdivisions: 48 }, s);
        water.position.y = POOL.waterY;
        const mat = toonMaterial(s, "waterMat", { color: hex("#0b9fc5"), alpha: 0.49, backFaceCulling: false, rim: 0, halftone: 0.1 });
        mat.emissiveColor = hex("#0cbabe").scale(0.27);
        this._waterMaterials.push(new WaterPlugin(mat, true));
        water.material = mat;
        water.alphaIndex = 10;
        this._add(water);
    }

    private _buildRopes(): void {
        const s = this._scene;
        // a racing lane-line disc: a hub flaring to a finned rim (the fins kill the wake), on the
        // rope's axis (x). Thin-instanced; the shader floats each one on the swell and spins it.
        const g = new GeoBuilder();
        const seg = 6;
        const profile: [number, number][] = [
            [-0.071, 0.043],
            [-0.024, 0.078],
            [0.024, 0.078],
            [0.071, 0.043],
        ];
        for (const [x, r] of profile) {
            for (let j = 0; j <= seg; j++) {
                const a = (j / seg) * Math.PI * 2;
                const fin = r > 0.07 ? 1 + 0.1 * Math.cos(a * 4) : 1;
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
        // Adjacent floats meet at their hubs. End caps are hidden, saving
        // two fans on each of the 3,200 thin instances.
        const mat = toonMaterial(s, "laneFloat", { color: new Color3(1, 1, 1), gloss: 0.5, glossPower: 30 });
        new RopePlugin(mat);
        const float = g.build("laneFloats", s, mat);
        float.metadata = { inkWeight: INK_WEIGHT.hairline, noAO: true, clutter: true };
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
        const panels = new GeoBuilder();
        const paper = hex(PALETTE.paper);
        const metal = hex("#536984");
        const cobalt = hex(PALETTE.cobalt);
        const markings = new DynamicTexture("blockNumbers", { width: 1024, height: 96 }, s, true);
        const c = markings.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = "#124c80";
        c.fillRect(0, 0, 1024, 96);
        c.fillStyle = PALETTE.paper;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = `italic 900 92px ${FONT_DISPLAY}`;
        for (let l = 1; l <= POOL.lanes; l++) {
            const z = poolLaneZ(l);
            const x = POOL.startX - 0.45;
            g.box(x, 0.33, z, 0.72, 0.06, 0.68, metal);
            g.box(x, 0.53, z, 0.63, 0.36, 0.57, paper);
            g.box(x, 0.71, z, 0.79, 0.07, 0.73, hex(PALETTE.butter));
            g.box(x, 0.76, z, 0.8, 0.04, 0.74, cobalt);
            for (const side of [-1, 1]) g.box(x + 0.35, 0.39, z + side * 0.24, 0.055, 0.56, 0.05, metal);
            g.box(x + 0.35, 0.14, z, 0.06, 0.06, 0.53, metal);
            // Match the number on the side and front of each starting block.
            c.fillText(String(l), (l - 0.5) * 128, 48);
            for (const [dx, dz] of [[1, 0], [0, 1], [0, -1]]) {
                const px = x + dx * 0.32;
                const pz = z + dz * 0.29;
                const corner = (u: number, v: number) =>
                    panels.vertex(px + (u - 0.5) * dz * 0.4, 0.365 + 0.305 * v, pz - (u - 0.5) * dx * 0.4, paper, (l - 1 + u) / 8, v);
                panels.quad(corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1));
            }
        }
        markings.update(true);
        const numbers = toonMaterial(s, "startingLabels", { rim: 0, emissive: hex("#666666") });
        numbers.diffuseTexture = markings;
        this._add(panels.build("blockLabels", s, numbers)).metadata = { noInk: true };
        const m = g.build("blocks", s, toonMaterial(s, "propVC", {}));
        this._add(m);

        const pen = new GeoBuilder();
        const cols = [PALETTE.vermilion, PALETTE.paper, PALETTE.cobalt, PALETTE.butter].map(hex);
        for (const x of [POOL.startX + 5, POOL.endX - 5]) {
            const half = POOL.lanes * POOL.laneWidth / 2 + 1.5;
            for (const z of [-half, half]) pen.cylinder(x, 0.28, z, 0.048, 0.038, 2.18, metal);
            const height = (z: number) => 1.84 + 0.29 * (z / half) ** 2;
            for (let i = 0; i < 26; i++) {
                const z0 = -half + 2 * half * i / 26;
                const z1 = z0 + 2 * half / 26;
                const z = (z0 + z1) / 2;
                pen.tube([x, height(z0), z0], [x, height(z1), z1], 0.017, metal, 0.017, 4);
                const col = cols[i % cols.length];
                const a = pen.vertex(x, height(z - 0.34), z - 0.34, col);
                const b = pen.vertex(x, height(z + 0.34), z + 0.34, col);
                const d = pen.vertex(x + 0.05 * Math.sin(i), height(z) - 0.39, z, col);
                pen.tri(a, b, d);
            }
        }
        const pm = pen.build("pennants", s, toonMaterial(s, "propVC", { backFaceCulling: false }));
        pm.metadata = { inkWeight: INK_WEIGHT.thin };
        this._racing.push(this._add(pm));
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
    private _buildTower(lights: VenueLights): Mesh {
        const s = this._scene;
        const g = new GeoBuilder();
        const concrete = hex("#efe4cb");
        const under = hex("#d8cbb0");
        const mat = hex(PALETTE.teal);
        const steel = hex("#1b5f75");
        const { x: X, z: Z, edgeX, topY } = TOWER;
        // the column, with a recessed shadow groove up its face
        g.box(X, topY / 2, Z, 2.2, topY, 2.6, concrete);
        PALETTE.stripe.forEach((c, i) => g.box(X + 1.11, topY / 2, Z + (i - 2) * 0.41, 0.04, topY - 1, 0.41, hex(c)));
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
            const outer = z + side * 0.87;
            const back = X + 0.54;
            const front = X + reach - 0.22;
            g.tube([back, y + 0.89, outer], [front, y + 0.89, outer], 0.043, steel);
            for (let i = 0; i <= 3; i++) g.cylinder(back + i * (front - back) / 3, y, outer, 0.033, 0.033, y + 0.89, steel);
            g.box(cx + len / 2, y - 0.16, z, 0.04, 0.3, 1.9, hex(PALETTE.butter));
            const x = cx + len / 2 - 0.06;
            lights.panel([x, y - 0.37, z - 0.89], [x, y - 0.37, z + 0.89], [x - 0.12, y - 0.37, z + 0.89], [x - 0.12, y - 0.37, z - 0.89], hex("#ffc578"));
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
        for (const dir of [-1, 1]) {
            const side = (dx: number, dy: number): [number, number, number] => [X + dx, topY - dy, dir * 1.31];
            lights.panel(side(-0.8, 0.06), side(3.3, 0.06), side(3.3, 0.15), side(-0.8, 0.15), hex("#ffc577"));
            lights.wash(side(-0.8, 0.15), side(3.3, 0.15), side(3.3, 0.48), side(-0.8, 0.48), hex("#f77c30"), 0.57);
        }
        // Pair of swept concrete brackets shaped like the top half of a wave.
        for (const side of [-1, 1]) {
            const z = Z + 0.76 * side;
            const start = g.indices.length;
            const p = (i: number, top: boolean, edge: number) => {
                const a = (Math.PI / 2) * i / 10;
                const x = X + 1.06 + 3.74 * (1 - Math.cos(a));
                const y = topY - 0.5 - (top ? 0 : 0.08 + 3 * (1 - Math.sin(a)));
                return g.vertex(x, y, z + edge * 0.14, top ? concrete : under);
            };
            for (let i = 0; i < 10; i++) {
                for (const edge of [-1, 1]) g.quad(p(i, false, edge), p(i + 1, false, edge), p(i + 1, true, edge), p(i, true, edge));
                g.quad(p(i, false, 1), p(i + 1, false, 1), p(i + 1, false, -1), p(i, false, -1));
            }
            g.orient((_x, _y, pz) => [0.4, -1, (pz - z) * 10], start);
        }
        // The height reads from both sides of the top platform.
        const labels = new GeoBuilder();
        const sign = new DynamicTexture("platformHeight", { width: 512, height: 128 }, s, true);
        const ctx = sign.getContext() as unknown as CanvasRenderingContext2D;
        ctx.fillStyle = "#124c80";
        ctx.fillRect(0, 0, 512, 128);
        stripe(ctx, 8, 0, 114, 128, 32);
        ctx.fillStyle = PALETTE.paper;
        ctx.font = `italic 900 124px ${FONT_DISPLAY}`;
        ctx.textBaseline = "middle";
        ctx.fillText("10 M", 220, 62, 270);
        sign.update(true);
        const signMat = toonMaterial(s, "platformSign", { rim: 0, emissive: hex("#434346") });
        signMat.diffuseTexture = sign;
        for (const side of [-1, 1]) {
            const z = Z + side * 1.307;
            const x = edgeX - 1.02;
            labels.quad(
                labels.vertex(x - side, topY - 0.5, z, concrete, 0, 0), labels.vertex(x + side, topY - 0.5, z, concrete, 1, 0),
                labels.vertex(x + side, topY, z, concrete, 1, 1), labels.vertex(x - side, topY, z, concrete, 0, 1)
            );
        }
        this._add(labels.build("platformSigns", s, signMat)).metadata = { noInk: true };
        // Slim painted rails stop short of the take-off.
        for (const side of [-1, 1]) {
            const z = Z + side * 1.22;
            const start = X - 0.6;
            const end = edgeX - 1.25;
            for (let i = 0; i <= 4; i++) {
                const x = start + (end - start) * i / 4;
                g.cylinder(x, topY, z, 0.038, 0.038, topY + 1.02, steel);
            }
            g.tube([start, topY + 1, z], [end, topY + 1, z], 0.055, hex(PALETTE.tangerine));
            g.tube([start, topY + 0.51, z], [end, topY + 0.51, z], 0.026, steel);
        }
        // Alternate the direction of each flight and link the outside rails.
        const flights = 6;
        const rise = (topY - POOL.deckY) / flights;
        for (let f = 0; f < flights; f++) {
            const side = f % 2 ? 1 : -1;
            const y = POOL.deckY + f * rise;
            for (let k = 0; k < 9; k++) {
                const sy = y + ((k + 1) * rise) / 9;
                g.box(X - 1.6, sy - 0.08, Z + side * (1.1 - (k * 2.2) / 9), 0.9, 0.16, 0.27, under);
            }
            g.box(X - 1.6, y + rise - 0.08, Z - side * 1.27, 0.95, 0.16, 0.65, concrete);
            g.tube([X - 2.02, y + 0.86, Z + side * 1.1], [X - 2.02, y + rise + 0.86, Z - side * 1.1], 0.055, steel);
            g.tube([X - 2.02, y + rise, Z - side * 1.1], [X - 2.02, y + rise + 0.86, Z - side * 1.1], 0.045, steel);
        }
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
        mat.emissiveColor = new Color3(1, 1, 1);
        mat.disableLighting = true;
        const p = CreatePlane("poolBoard", { width: 20, height: 10 }, s);
        p.material = mat;
        p.position.set(HALL.x - 0.6, 14.2, 0);
        const frame = new GeoBuilder();
        frame.box(HALL.x - 0.32, 14.2, 0, 0.48, 10.6, 20.6, hex(PALETTE.ink));
        frame.box(HALL.x - 0.45, 19.6, 0, 1, 0.2, 21.4, hex(PALETTE.butter));
        this._add(frame.build("poolBoardFrame", s, toonMaterial(s, "propVC", {})));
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
        if (rows.length === 0) {
            gamesSun(c, 48, 80, 310);
            c.font = `italic 900 149px ${FONT_DISPLAY}`;
            c.fillText(title.toUpperCase(), 400, 206, 570);
            c.font = `600 78px ${FONT_BODY}`;
            c.fillStyle = PALETTE.butter;
            c.fillText(sub.toUpperCase(), 403, 329, 570);
            stripe(c, 0, 461, 1024, 51);
        } else {
            c.fillText(`${title} ${sub}`.toUpperCase(), 30, 60, 960);
        }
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
