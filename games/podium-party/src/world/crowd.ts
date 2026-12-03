import { Color3, MaterialPluginBase, Matrix, Mesh, Quaternion, StandardMaterial, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
import { ToonPlugin } from "../engine/toon";
import { PALETTE } from "../engine/look";
import { GeoBuilder } from "./geo";

/**
 * Animates thin-instanced spectators on the GPU: everyone bobs with a personal phase derived
 * from their seat position, raises their arms when the crowd gets excited, and joins a
 * Mexican wave that travels around the bowl.
 */
class CrowdPlugin extends MaterialPluginBase {
    public static time = 0;
    public static excite = 0.15;
    public static wave = 0;
    public arms = false;

    constructor(material: Material, arms: boolean) {
        super(material, "Crowd", 150, { CROWD: false, CROWD_ARMS: false }, true, true);
        this.arms = arms;
    }

    public override prepareDefines(defines: any): void {
        defines.CROWD = true;
        defines.CROWD_ARMS = this.arms;
    }

    public override getClassName(): string {
        return "CrowdPlugin";
    }

    public override getUniforms() {
        return {
            ubo: [{ name: "crowdParams", size: 4, type: "vec4" }],
            vertex: `#ifdef CROWD
                uniform vec4 crowdParams;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat4("crowdParams", CrowdPlugin.time, CrowdPlugin.excite, CrowdPlugin.wave, 0);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_DEFINITIONS: `
                #ifdef CROWD
                float crowdHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
                #endif`,
            CUSTOM_VERTEX_UPDATE_POSITION: `
                #if defined(CROWD) && defined(INSTANCES)
                {
                    float t = crowdParams.x;
                    float ph = crowdHash(world3.xz) * 6.2831;
                    float ang = atan(world3.z, world3.x);
                    float wave = crowdParams.z * smoothstep(0.82, 1.0, cos(ang - t * 1.4));
                    float ex = clamp(crowdParams.y * (0.45 + 0.55 * fract(ph * 7.3)) + wave, 0.0, 1.5);
                    float bob = 0.025 * sin(t * (1.3 + fract(ph) * 0.8) + ph) + ex * 0.2 * abs(sin(t * (5.5 + fract(ph * 3.1) * 2.5) + ph));
                    float y0 = position.y;
                    #ifdef CROWD_ARMS
                    float armMask = step(0.18, abs(position.x));
                    float raise = clamp(ex * 1.3 + wave, 0.0, 1.0) * (0.8 + 0.2 * sin(t * 9.0 + ph));
                    y0 = mix(y0, 2.0 * 0.74 - y0, raise * armMask);
                    positionUpdated.x *= 1.0 + 0.3 * raise * armMask;
                    #endif
                    positionUpdated.y = y0 + bob + wave * 0.35;
                }
                #endif`,
        };
    }
}

export interface Seat {
    x: number;
    y: number;
    z: number;
    /** yaw facing the field */
    yaw: number;
    /** stripe band of the seat row (0..4) - fans dress in their section's colour */
    band: number;
    /** seat row (0 = front) */
    row?: number;
    /** position along the row, 0..1 round the bowl */
    s?: number;
    /** curb parameter of the seat */
    u?: number;
}

/** Per band: the section colour plus tints - the stands read as one big printed stripe. */
const BAND_SHIRTS = PALETTE.stripe.map((c) => {
    const base = Color3.FromHexString(c);
    const paper = Color3.FromHexString(PALETTE.paper);
    const ink = Color3.FromHexString(PALETTE.ink);
    return [base, base, base, Color3.Lerp(base, paper, 0.35), Color3.Lerp(base, ink, 0.2), paper];
});
const SKINS = ["#ffe0c8", "#f7cfae", "#eab38f", "#d69a72", "#b97a55", "#97603f", "#744530"];
const HAIRS = ["#2b1d16", "#4a2c1c", "#7a4a26", "#b5703a", "#e0b25c", "#1d1d2a", "#8a8a96", "#c43a2a"];

function crowdMaterial(scene: Scene, name: string, arms: boolean): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = new Color3(1, 1, 1);
    m.specularColor = new Color3(0, 0, 0);
    new CrowdPlugin(m, arms);
    const toon = new ToonPlugin(m);
    toon.rimStrength = 0.05;
    return m;
}

export class Crowd {
    public readonly meshes: Mesh[] = [];
    private _t = 0;
    private _excite = 0.15;
    private _exciteTarget = 0.15;
    private _wave = 0;
    private _waveTarget = 0;

    constructor(scene: Scene, seats: Seat[]) {
        // --- body: torso + lap + arms (arms are |x| > 0.18 so the shader can lift them) ---
        const body = new GeoBuilder();
        body.box(0, 0.48, 0.03, 0.34, 0.52, 0.26, [1, 1, 1]);
        body.box(0.235, 0.56, 0.02, 0.1, 0.34, 0.11, [1, 1, 1]);
        body.box(-0.235, 0.56, 0.02, 0.1, 0.34, 0.11, [1, 1, 1]);
        const bodyMesh = body.build("crowdBody", scene, crowdMaterial(scene, "crowdBodyMat", true), { flat: true });
        // --- head ---
        const head = new GeoBuilder();
        const seg = 6;
        const rings = 4;
        const r = 0.17;
        const cy = 0.93;
        for (let i = 0; i <= rings; i++) {
            const th = (i / rings) * Math.PI;
            for (let j = 0; j <= seg; j++) {
                const ph = (j / seg) * Math.PI * 2;
                head.vertex(r * Math.sin(th) * Math.sin(ph), cy + r * Math.cos(th), r * Math.sin(th) * Math.cos(ph));
            }
        }
        for (let i = 0; i < rings; i++) {
            for (let j = 0; j < seg; j++) {
                const a = i * (seg + 1) + j;
                head.quad(a, a + seg + 1, a + seg + 2, a + 1);
            }
        }
        head.orient((x, y, z) => [x, y - cy, z]);
        const headMesh = head.build("crowdHead", scene, crowdMaterial(scene, "crowdHeadMat", false));
        // --- hair cap ---
        const hair = new GeoBuilder();
        const hr = 0.18;
        for (let i = 0; i <= 2; i++) {
            const th = (i / 2) * Math.PI * 0.55;
            for (let j = 0; j <= seg; j++) {
                const ph = (j / seg) * Math.PI * 2;
                hair.vertex(hr * Math.sin(th) * Math.sin(ph), cy + 0.01 + hr * Math.cos(th), -0.015 + hr * Math.sin(th) * Math.cos(ph));
            }
        }
        for (let i = 0; i < 2; i++) {
            for (let j = 0; j < seg; j++) {
                const a = i * (seg + 1) + j;
                hair.quad(a, a + seg + 1, a + seg + 2, a + 1);
            }
        }
        hair.orient((x, y, z) => [x, y - cy, z + 0.015]);
        const hairMesh = hair.build("crowdHair", scene, crowdMaterial(scene, "crowdHairMat", false));

        const n = seats.length;
        const matrices = new Float32Array(n * 16);
        const shirt = new Float32Array(n * 4);
        const skin = new Float32Array(n * 4);
        const hairC = new Float32Array(n * 4);
        const m = new Matrix();
        const q = new Quaternion();
        const scale = new Vector3();
        let seed = 99;
        const rnd = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        for (let i = 0; i < n; i++) {
            const s = seats[i];
            Quaternion.RotationYawPitchRollToRef(s.yaw + (rnd() - 0.5) * 0.4, 0, 0, q);
            const sc = 0.9 + rnd() * 0.25;
            scale.set(sc, sc, sc);
            Matrix.ComposeToRef(scale, q, new Vector3(s.x + (rnd() - 0.5) * 0.12, s.y, s.z), m);
            m.copyToArray(matrices, i * 16);
            const opts = BAND_SHIRTS[s.band] ?? BAND_SHIRTS[0];
            const c1 = opts[Math.floor(rnd() * opts.length)];
            shirt.set([c1.r, c1.g, c1.b, 1], i * 4);
            const c2 = Color3.FromHexString(SKINS[Math.floor(rnd() * SKINS.length)]);
            skin.set([c2.r, c2.g, c2.b, 1], i * 4);
            const c3 = Color3.FromHexString(HAIRS[Math.floor(rnd() * HAIRS.length)]);
            hairC.set([c3.r, c3.g, c3.b, 1], i * 4);
        }
        for (const [mesh, colors] of [
            [bodyMesh, shirt],
            [headMesh, skin],
            [hairMesh, hairC],
        ] as [Mesh, Float32Array][]) {
            mesh.thinInstanceSetBuffer("matrix", matrices.slice(), 16, true);
            mesh.thinInstanceSetBuffer("color", colors, 4, true);
            mesh.alwaysSelectAsActiveMesh = true;
            mesh.metadata = { noInk: true };
            mesh.doNotSyncBoundingInfo = true;
            this.meshes.push(mesh);
        }
    }

    /** 0 = calm, 1 = going wild. */
    public set excitement(v: number) {
        this._exciteTarget = v;
    }

    public get excitement(): number {
        return this._exciteTarget;
    }

    public set waving(on: boolean) {
        this._waveTarget = on ? 1 : 0;
    }

    /** Short burst of cheering that decays back to `base`. */
    public cheer(level = 1, base = 0.2): void {
        this._excite = Math.max(this._excite, level);
        this._exciteTarget = base;
    }

    public update(dt: number): void {
        this._t += dt;
        this._excite += (this._exciteTarget - this._excite) * (1 - Math.exp(-dt * 0.9));
        this._wave += (this._waveTarget - this._wave) * (1 - Math.exp(-dt * 0.6));
        CrowdPlugin.time = this._t;
        CrowdPlugin.excite = this._excite;
        CrowdPlugin.wave = this._wave;
    }
}
