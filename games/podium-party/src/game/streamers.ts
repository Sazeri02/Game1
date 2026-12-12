import { Color3, Mesh, ShaderMaterial, type Scene, type Vector3 } from "../engine/babylon";
import { rng } from "../characters/appearance";

// Foil falls in the wake of the lead runner. Every scrap turns around its own
// long axis and catches the lights on the way down. One draw, no per-frame
// particle allocations, with a deterministic phase even on the first frame.
const vertexSource = `
precision highp float;
attribute vec3 position;
attribute vec3 tint;
attribute vec2 uv;
uniform float time;
uniform mat4 worldViewProjection;
varying vec3 foil;
void main() {
    float i = position.y * 110.;
    float spin = i + time * (1.7 + fract(i)*2.);
    float age = fract(position.y + time * (.14 + .08 * fract(i*.34)));
    float size = (.024 + .039 * fract(i*3.4)) * smoothstep(0.,.16,age) * (1.-smoothstep(.86,1.,age));
    vec3 p = vec3(position.x + .24*sin(spin*1.4), 5.*(1.-age), position.z - 1.5*age);
    vec3 axis = vec3(sin(spin), cos(spin), .45*sin(i+time));
    vec3 corner = uv.y * axis + uv.x * .45 * vec3(axis.y*cos(2.*spin), -axis.x*cos(2.*spin), sin(2.*spin));
    foil = mix(tint * (.65+.35*abs(cos(spin))), vec3(1.), .72*pow(abs(sin(1.3*spin)),18.));
    gl_Position = worldViewProjection * vec4(p + size * corner, 1.);
}`;

const fragmentSource = `
precision highp float;
varying vec3 foil;
void main() { gl_FragColor = vec4(foil, 1.); }`;

export class Streamers {
    private readonly _mesh: Mesh;
    private readonly _material: ShaderMaterial;

    constructor(scene: Scene) {
        const mesh = this._mesh = new Mesh("opening-foil", scene);
        const material = this._material = new ShaderMaterial("foil", scene, { vertexSource, fragmentSource }, {
            attributes: ["position", "tint", "uv"],
            uniforms: ["worldViewProjection", "time"],
        });
        const palette = ["#ffc021", "#fff8d1", "#ed385f", "#1ddefb", "#ffc731"].map((hex) => Color3.FromHexString(hex));
        const random = rng(284);
        const points: number[] = [], tints: number[] = [], corners: number[] = [], indices: number[] = [];
        for (let i = 0; i < 225; i++) {
            const { r, g, b } = palette[i % palette.length];
            const x = random() * 11 - 6, y = random(), z = -0.55 - random() * 6.1;
            for (let k = 0; k < 4; k++) {
                points.push(x, y, z);
                tints.push(r, g, b);
            }
            const a = i * 4;
            corners.push(-1, -1, 1, -1, 1, 1, -1, 1);
            indices.push(a, a + 1, a + 2, a + 2, a + 3, a);
        }
        mesh.setVerticesData("position", points);
        mesh.setVerticesData("tint", tints, false, 3);
        mesh.setVerticesData("uv", corners);
        mesh.setIndices(indices);
        mesh.material = material;
        mesh.metadata = { noInk: true };
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
        material.backFaceCulling = false;
        this.hide();
    }

    public follow(position: Vector3, heading: number, time: number): void {
        this._mesh.setEnabled(true);
        this._mesh.position.copyFrom(position);
        this._mesh.rotation.y = heading;
        this._material.setFloat("time", time);
    }

    public hide(): void {
        this._mesh.setEnabled(false);
    }
}
