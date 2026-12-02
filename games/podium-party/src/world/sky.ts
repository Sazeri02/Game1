import { Color3, CreateSphere, Mesh, ShaderMaterial, Vector3, type Scene } from "../engine/babylon";
import { ShaderStore } from "core/Engines/shaderStore";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder } from "./geo";

ShaderStore.ShadersStore["ppSkyVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(void) {
    vDir = position;
    gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

ShaderStore.ShadersStore["ppSkyFragmentShader"] = `
precision highp float;
varying vec3 vDir;
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 bottomColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
void main(void) {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55));
    col = mix(col, bottomColor, clamp(-h * 4.0, 0.0, 1.0));
    float s = max(dot(d, normalize(sunDir)), 0.0);
    col += sunColor * (pow(s, 600.0) * 1.2 + pow(s, 24.0) * 0.18);
    // soft band near the horizon
    col += vec3(1.0, 0.95, 0.85) * exp(-abs(h) * 18.0) * 0.08;
    gl_FragColor = vec4(col, 1.0);
}`;

export interface SkyPalette {
    top: Color3;
    horizon: Color3;
    bottom: Color3;
}

export const SKY_DAY: SkyPalette = {
    top: Color3.FromHexString("#2f86e8"),
    horizon: Color3.FromHexString("#bfe7ff"),
    bottom: Color3.FromHexString("#9fd3a0"),
};

export class Sky {
    public readonly dome: Mesh;
    public readonly material: ShaderMaterial;
    public readonly clouds: Mesh[] = [];
    private _t = 0;

    constructor(
        private readonly _scene: Scene,
        sunDir: Vector3
    ) {
        this.dome = CreateSphere("sky", { diameter: 1800, segments: 24, sideOrientation: Mesh.BACKSIDE }, _scene);
        this.dome.infiniteDistance = true;
        this.dome.isPickable = false;
        const mat = new ShaderMaterial("skyMat", _scene, "ppSky", {
            attributes: ["position"],
            uniforms: ["worldViewProjection", "topColor", "horizonColor", "bottomColor", "sunDir", "sunColor"],
        });
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        this.material = mat;
        this.dome.material = mat;
        this.dome.renderingGroupId = 0;
        this.setPalette(SKY_DAY);
        mat.setVector3("sunDir", sunDir.scale(-1));
        mat.setColor3("sunColor", new Color3(1, 0.95, 0.8));
        this._buildClouds();
    }

    public setPalette(p: SkyPalette): void {
        this.material.setColor3("topColor", p.top);
        this.material.setColor3("horizonColor", p.horizon);
        this.material.setColor3("bottomColor", p.bottom);
    }

    private _buildClouds(): void {
        const mat = toonMaterial(this._scene, "cloud", { color: new Color3(1, 1, 1), emissive: new Color3(0.28, 0.3, 0.36), rim: 0.1, threshold: 0.2 });
        mat.fogEnabled = false;
        let seed = 7;
        const rnd = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        for (let i = 0; i < 26; i++) {
            const g = new GeoBuilder();
            const puffs = 5 + Math.floor(rnd() * 5);
            const base = CreateSphere("tmp", { diameter: 2, segments: 8 }, this._scene);
            const pos = base.getVerticesData("position")!;
            const idx = base.getIndices()!;
            for (let p = 0; p < puffs; p++) {
                const r = 9 + rnd() * 10;
                const cx = (p - puffs / 2) * 10 + (rnd() - 0.5) * 6;
                const cy = Math.max(0, r * 0.3 - Math.abs(p - puffs / 2) * 2) + rnd() * 3;
                const cz = (rnd() - 0.5) * 10;
                const start = g.vertexCount;
                for (let v = 0; v < pos.length; v += 3) {
                    g.vertex(cx + pos[v] * r, cy + Math.max(pos[v + 1] * r, -r * 0.35), cz + pos[v + 2] * r);
                }
                // babylon builder winding is clockwise -> reverse into our CCW authoring
                for (let k = 0; k < idx.length; k += 3) g.tri(start + idx[k], start + idx[k + 2], start + idx[k + 1]);
            }
            base.dispose();
            const m = g.build(`cloud${i}`, this._scene, mat);
            const ang = (i / 26) * Math.PI * 2 + rnd() * 0.2;
            const dist = 420 + rnd() * 260;
            m.position.set(Math.cos(ang) * dist, 70 + rnd() * 110, Math.sin(ang) * dist);
            m.rotation.y = -ang + Math.PI / 2;
            m.scaling.setAll(0.8 + rnd() * 0.9);
            this.clouds.push(m);
        }
    }

    public update(dt: number): void {
        this._t += dt;
        for (let i = 0; i < this.clouds.length; i++) {
            const c = this.clouds[i];
            const a = Math.atan2(c.position.z, c.position.x) + dt * 0.002;
            const r = Math.hypot(c.position.x, c.position.z);
            c.position.x = Math.cos(a) * r;
            c.position.z = Math.sin(a) * r;
        }
    }
}
