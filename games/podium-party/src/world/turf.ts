import { Color3, DynamicTexture, MaterialPluginBase, Mesh, Texture, VertexData, type BaseTexture, type Material, type Scene, type UniformBuffer, type Vector3 } from "../engine/babylon";
import { Ground, TURF_GLSL } from "../engine/surface";
import { toonMaterial } from "../engine/toon";
import { EVENTS_LAYOUT, TRACK, ovalAt, ovalSamples } from "./layout";

/**
 * The infield, grown: a square of real blades that travels with the camera. Every blade has a
 * home in a repeating tile; the vertex shader wraps the tile around the viewer, so nothing is
 * uploaded per frame, and shrinks blades away towards the edge, over anything that isn't grass
 * and wherever a line is chalked (chalk sits on the blades, so there they print white).
 *
 * The blades take their colour from the same function as the ground under them and the same sun,
 * shade and shadows, so the turf simply gains depth as the camera comes down to it.
 */

/** Side of the travelling square (m), tufts along it, blades per tuft. */
const SIZE = 33;
const GRID = 158;
const BLADES = 4;
/** Blade height (m): a competition cut, short enough for a shoe or a javelin to sit on top. */
const HEIGHT = 0.052;

const MASK = { w: 2048, h: 1024, x0: -80, x1: 80, z0: -38, z1: 38 };

class BladePlugin extends MaterialPluginBase {
    public readonly centre = { x: 0, z: 0 };
    public time = 0;
    public wind = 1;
    public mask: BaseTexture | null = null;

    constructor(material: Material) {
        super(material, "Blades", 130, { BLADES: false }, true, true);
    }
    public override prepareDefines(defines: any): void {
        defines.BLADES = true;
    }
    public override getClassName(): string {
        return "BladePlugin";
    }
    public override getAttributes(attributes: string[]): void {
        attributes.push("bladeHome");
    }
    public override getSamplers(samplers: string[]): void {
        samplers.push("bladeMask");
    }
    public override getUniforms() {
        return {
            ubo: [
                { name: "bladeCentre", size: 4, type: "vec4" },
                { name: "bladeState", size: 4, type: "vec4" },
            ],
            vertex: `#ifdef BLADES
                uniform vec4 bladeCentre;
                uniform vec4 bladeState;
            #endif`,
            fragment: `#ifdef BLADES
                uniform vec4 bladeState;
            #endif`,
        };
    }
    public override bindForSubMesh(ubo: UniformBuffer): void {
        const cam = this._material.getScene().activeCamera!.globalPosition;
        ubo.updateFloat4("bladeCentre", this.centre.x, this.centre.z, cam.x, cam.z);
        ubo.updateFloat4("bladeState", this.time, this.wind, Ground.wet, 0);
        if (this.mask) ubo.setTexture("bladeMask", this.mask);
    }
    public override getCustomCode(shaderType: string): { [k: string]: string } | null {
        if (shaderType === "vertex") {
            return {
                CUSTOM_VERTEX_DEFINITIONS: `
                    #ifdef BLADES
                    attribute vec4 bladeHome;
                    uniform sampler2D bladeMask;
                    varying vec4 vBlade;
                    #endif`,
                CUSTOM_VERTEX_UPDATE_POSITION: `
                    #ifdef BLADES
                    {
                        vec2 c = bladeCentre.xy;
                        vec2 home = c + mod(bladeHome.xy - c + ${(SIZE / 2).toFixed(1)}, ${SIZE.toFixed(1)}) - ${(SIZE / 2).toFixed(1)};
                        vec2 mk = (home - vec2(${MASK.x0.toFixed(1)}, ${MASK.z0.toFixed(1)})) / vec2(${(MASK.x1 - MASK.x0).toFixed(1)}, ${(MASK.z1 - MASK.z0).toFixed(1)});
                        vec4 ground = texture2D(bladeMask, mk);
                        float edge = max(abs(home.x - c.x), abs(home.y - c.y)) / ${(SIZE / 2).toFixed(1)};
                        float seen = distance(home, bladeCentre.zw);
                        float grow = ground.r * (1.0 - smoothstep(0.8, 1.0, edge)) * smoothstep(0.5, 1.2, seen);
                        float rnd = bladeHome.w;
                        float y = position.y;
                        float tall = ${HEIGHT} * (0.62 + 0.76 * rnd) * grow;
                        // far blades widen a little so the sward keeps its cover
                        float wide = 0.0088 * (1.0 + min(seen, 24.0) * 0.12);
                        float ang = bladeHome.z;
                        vec2 across = vec2(cos(ang), sin(ang));
                        vec2 toCam = normalize(bladeCentre.zw - home + vec2(1e-3));
                        across = normalize(mix(across, vec2(-toCam.y, toCam.x), clamp(seen * 0.06, 0.25, 0.8)));
                        vec2 bend = vec2(cos(ang * 7.0), sin(ang * 7.0)) * (0.25 + 0.5 * fract(rnd * 9.7));
                        // gusts roll across the field as slow bright waves
                        float gust = sin(home.x * 0.42 + home.y * 0.2 - bladeState.x * 1.9) * 0.5 + 0.5;
                        bend += vec2(0.55, 0.16) * (gust * 0.55 + 0.18 * sin(bladeState.x * 6.0 + ang * 5.0)) * bladeState.y;
                        positionUpdated.x = home.x + across.x * position.x * wide + bend.x * tall * y * y * 0.8;
                        positionUpdated.z = home.y + across.y * position.x * wide + bend.y * tall * y * y * 0.8;
                        positionUpdated.y = -0.004 + tall * y;
                        vBlade = vec4(home, y, 0.05 + 0.9 * ground.g + 2.0 * floor(gust * 8.0));
                    }
                    #endif`,
            };
        }
        if (shaderType === "fragment") {
            return {
                CUSTOM_FRAGMENT_DEFINITIONS: `
                    #ifdef BLADES
                    varying vec4 vBlade;
                    ${TURF_GLSL}
                    #endif`,
                CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
                    #ifdef BLADES
                    {
                        vec2 vd = normalize(viewDirectionW.xz + vec2(1e-4, 0.0));
                        float chalk = mod(vBlade.w, 2.0);
                        float gust = floor(vBlade.w / 2.0) / 8.0;
                        vec3 c = turfTint(vBlade.xy, vd, 0.01, bladeState.z);
                        // dark at the root, sunlit at the tip; both settle into the tone of the
                        // field where the square ends, so its edge never shows
                        float near = 1.0 - smoothstep(5.0, 14.0, distance(vEyePosition.xz, vBlade.xy));
                        c *= mix(mix(0.95, 0.82, near), mix(1.03, 1.16, near) + 0.09 * gust, vBlade.z);
                        c = mix(c, c * vec3(1.18, 1.1, 0.72), vBlade.z * 0.45 * near);
                        baseColor.rgb = mix(c, vec3(0.94, 0.93, 0.87) * mix(0.8, 1.0, vBlade.z), smoothstep(0.35, 0.65, chalk));
                    }
                    #endif`,
            };
        }
        return null;
    }
}

export class Turf {
    public readonly mesh: Mesh;
    private readonly _plugin: BladePlugin;
    private readonly _mask: DynamicTexture;
    private _event: string | null = null;

    constructor(scene: Scene) {
        const verts = GRID * GRID * BLADES * 5;
        const pos = new Float32Array(verts * 3);
        const nor = new Float32Array(verts * 3);
        const home = new Float32Array(verts * 4);
        const idx = new Uint32Array(GRID * GRID * BLADES * 9);
        // a blade: two verts at the root, two at the shoulder, one at the tip
        const shape = [
            [-1, 0],
            [1, 0],
            [-0.72, 0.55],
            [0.72, 0.55],
            [0, 1],
        ];
        const tris = [0, 1, 2, 1, 3, 2, 2, 3, 4];
        let seed = 7;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        const cell = SIZE / GRID;
        let v = 0;
        for (let i = 0; i < GRID; i++) {
            for (let j = 0; j < GRID; j++) {
                const cx = (i + rnd()) * cell;
                const cz = (j + rnd()) * cell;
                for (let b = 0; b < BLADES; b++) {
                    const x = cx + (rnd() - 0.5) * cell * 1.1;
                    const z = cz + (rnd() - 0.5) * cell * 1.1;
                    const yaw = rnd() * Math.PI * 2;
                    const r = rnd();
                    // first every tuft's first blade, then every second one: a shorter draw is a thinner lawn
                    const at = ((b * GRID + i) * GRID + j) * 9;
                    for (const [t, corner] of tris.entries()) idx[at + t] = v + corner;
                    for (const [sx, sy] of shape) {
                        pos.set([sx, sy, 0], v * 3);
                        nor.set([0, 1, 0], v * 3);
                        home.set([x, z, yaw, r], v * 4);
                        v++;
                    }
                }
            }
        }
        const mesh = new Mesh("turf", scene);
        const data = new VertexData();
        data.positions = pos;
        data.normals = nor;
        data.indices = idx;
        data.applyToMesh(mesh);
        mesh.setVerticesData("bladeHome", home, false, 4);
        const mat = toonMaterial(scene, "turfBlades", { color: new Color3(1, 1, 1), rim: 0, halftone: 0, backFaceCulling: false });
        this._plugin = new BladePlugin(mat);
        this._mask = new DynamicTexture("turfMask", { width: MASK.w, height: MASK.h }, scene, false, Texture.BILINEAR_SAMPLINGMODE);
        this._plugin.mask = this._mask;
        this._paint();
        mesh.material = mat;
        mesh.receiveShadows = true;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.doNotSyncBoundingInfo = true;
        mesh.isPickable = false;
        mesh.metadata = { noInk: true };
        this.mesh = mesh;
        this.thin(0);
    }

    /** Sows fewer blades for machines that need the time elsewhere: 0 a full lawn .. 3 one in four. */
    public thin(level: number): void {
        // a phone's screen can't tell the full lawn from half of it
        const full = matchMedia("(pointer: coarse)").matches ? BLADES / 2 : BLADES;
        this.mesh.subMeshes[0].indexCount = GRID * GRID * 9 * Math.max(1, full - Math.max(0, level - 1));
    }

    /** Chalks the sector of the event being contested onto the blades. */
    public setEvent(id: string | null): void {
        if (id === this._event) return;
        this._event = id;
        this._paint();
    }

    /** Keeps the square of blades in front of the camera. */
    public follow(camera: Vector3, target: Vector3, dt: number, wind = 1): void {
        const dx = target.x - camera.x;
        const dz = target.z - camera.z;
        const l = Math.hypot(dx, dz) || 1;
        const lead = SIZE * 0.4;
        const c = this._plugin.centre;
        c.x = camera.x + (dx / l) * lead;
        c.z = camera.z + (dz / l) * lead;
        this._plugin.time += dt;
        this._plugin.wind = wind;
        // from up in the stands (or outside the oval) there is nothing to see
        this.mesh.setEnabled(camera.y < 14 && Math.abs(c.z) < TRACK.radius + SIZE / 2 && Math.abs(c.x) < TRACK.straight / 2 + TRACK.radius + SIZE / 2);
    }

    /** red: where grass grows; green: chalk */
    private _paint(): void {
        const c = this._mask.getContext() as unknown as CanvasRenderingContext2D;
        const sx = MASK.w / (MASK.x1 - MASK.x0);
        const sz = MASK.h / (MASK.z1 - MASK.z0);
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.fillStyle = "#000";
        c.fillRect(0, 0, MASK.w, MASK.h);
        // canvas rows run from the top; the texture is flipped on upload, so draw z upwards
        c.setTransform(sx, 0, 0, -sz, -MASK.x0 * sx, MASK.h + MASK.z0 * sz);
        c.fillStyle = "#f00";
        c.beginPath();
        for (const [i, u] of ovalSamples(60, 6).entries()) {
            const p = ovalAt(u);
            const x = p.x - p.nx * 2.05;
            const z = p.z - p.nz * 2.05;
            if (i) c.lineTo(x, z);
            else c.moveTo(x, z);
        }
        c.fill();
        c.fillStyle = "#000";
        const L = EVENTS_LAYOUT;
        const cut = (x0: number, x1: number, z0: number, z1: number, m = 0.06) => c.fillRect(x0 - m, z0 - m, x1 - x0 + 2 * m, z1 - z0 + 2 * m);
        const round = (x: number, z: number, r: number) => {
            c.beginPath();
            c.arc(x, z, r, 0, Math.PI * 2);
            c.fill();
        };
        const lj = L.longJump;
        cut(lj.runwayStartX, lj.pitStartX, lj.z - 0.62, lj.z + 0.62);
        cut(lj.pitStartX, lj.pitStartX + lj.pitLength + 0.2, lj.z - lj.pitWidth / 2 - 0.2, lj.z + lj.pitWidth / 2 + 0.2);
        const jv = L.javelin;
        cut(jv.runwayStartX, jv.lineX + 0.12, jv.z - 2, jv.z + 2);
        round(L.hammer.x, L.hammer.z, L.hammer.circleRadius + 0.12);
        // the high-jump fan and bed, the shot circle, the vault, the water jump (see infield.ts)
        const hj = L.highJump;
        const hx = hj.barX + 0.1;
        c.beginPath();
        c.moveTo(hx, hj.z);
        c.arc(hx, hj.z, hj.fan + 0.05, Math.PI * 0.55, Math.PI * 1.45);
        c.fill();
        cut(hj.barX + hj.tongue.from, hj.barX + hj.tongue.to, hj.z + hj.tongue.z0, hj.z + hj.tongue.z1);
        cut(hx, hx + 4.3, hj.z - 3.1, hj.z + 3.1);
        round(TRACK.straight / 2 + 8, -17, 1.25);
        const pv = L.poleVault;
        cut(pv.runwayStartX, pv.boxX + 0.6, pv.z - 0.62, pv.z + 0.62);
        cut(pv.boxX - 0.2, pv.boxX + 6.7, pv.z - 3.1, pv.z + 3.1);
        const u = TRACK.straight + Math.PI * TRACK.radius * 0.3;
        const p = ovalAt(u);
        round(p.x - p.nx * 3.2, p.z - p.nz * 3.2, 3.1);

        const sector = (x: number, z: number, degrees: number, from: number, to: number, origin = 0) => {
            c.strokeStyle = "#ff0";
            c.lineWidth = 0.15;
            const half = (degrees * Math.PI) / 360;
            for (const s of [1, -1]) {
                c.beginPath();
                c.moveTo(x + Math.cos(half * s) * from, z + Math.sin(half * s) * from);
                c.lineTo(x + Math.cos(half * s) * to, z + Math.sin(half * s) * to);
                c.stroke();
            }
            for (let r = 10 + origin; r <= to; r += 10) {
                if (r < from + 5) continue;
                c.beginPath();
                c.arc(x, z, r, -half, half);
                c.stroke();
            }
        };
        if (this._event === "javelin") sector(jv.lineX - jv.arcRadius, jv.z, 28.96, jv.arcRadius, 108, jv.arcRadius);
        if (this._event === "hammer") sector(L.hammer.x, L.hammer.z, 34.92, L.hammer.cageRadius + 1, 92);
        if (this._event === "mascotDash" || this._event === "sackRace") {
            const { startX, finishX, z, lane } = this._event === "mascotDash" ? L.halfTime.dash : L.halfTime.sack;
            c.fillStyle = "#ff0";
            for (const x of [startX, finishX]) c.fillRect(x - 0.09, z - 2 * lane, 0.18, 4 * lane);
            for (let i = -2; i <= 2; i++) c.fillRect(startX, z + i * lane - 0.05, finishX - startX, 0.1);
        }
        if (this._event === "tugOfWar") {
            const { x, z } = L.halfTime.tug;
            c.fillStyle = "#ff0";
            for (const dx of [-2.1, 2.1]) c.fillRect(x + dx - 0.06, z - 1.5, 0.12, 3);
        }
        this._mask.update(true);
    }
}
