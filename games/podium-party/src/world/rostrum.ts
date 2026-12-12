import { Constants, ShaderMaterial, type Scene, type TransformNode } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex, type Point3 } from "./geo";

const WING_X = 3.28;

/** The two flower beds frame the medal steps. Keep the whole centre aisle clear
 * so the athletes can step up from the field and land on the original plinths. */
function flowerBeds(g: GeoBuilder, side: number): void {
    const ink = hex(PALETTE.ink);
    const gold = hex(PALETTE.gold);
    const blooms = [PALETTE.butter, PALETTE.rose, PALETTE.paper, PALETTE.tangerine, PALETTE.vermilion].map(hex);
    const leaves = ["#439875", "#156c5d", "#9cba46", "#389985"].map(hex);
    const x = WING_X * side;
    g.box(x, 0.13, 0.09, 1.63, 0.26, 1.6, ink);
    g.box(x, 0.213, 0.09, 1.65, 0.032, 1.62, gold);
    g.box(x, 0.278, 0.09, 1.67, 0.042, 1.64, hex(PALETTE.paper));
    // Creased, pointed leaves in two-tone green, taller at the back.
    for (let j = 0; j < 50; j++) {
        const t = j * 2.39;
        const px = x + 0.64 * Math.sin(t * 1.7);
        const pz = 0.07 + 0.56 * Math.cos(t * 0.84);
        const y = 0.62 + 0.21 * Math.cos(t * 1.2) - pz * 0.15;
        const dx = 0.41 * Math.cos(t);
        const dz = 0.38 * Math.sin(t);
        const c = leaves[j % leaves.length];
        const a = g.vertex(px, 0.28, pz, c);
        const b = g.vertex(px + dx, y, pz + dz, c);
        const centre = g.vertex(px + dx * 0.39, y * 0.71 + 0.155, pz + dz * 0.39, c);
        for (const s of [-1, 1]) {
            const edge = g.vertex(px + dx * 0.36 + s * dz * 0.27, y * 0.66 + 0.086, pz + dz * 0.36 - s * dx * 0.27, c.scale(s > 0 ? 0.72 : 1.13));
            if (s > 0) g.quad(a, edge, b, centre);
            else g.quad(a, centre, b, edge);
        }
    }
    // Alternating rows of daisies and marigolds. The petals tip toward the audience.
    for (let j = 0; j < 16; j++) {
        const row = Math.floor(j / 6);
        const x0 = x + (j % 6 - 2.5) * 0.263 + 0.093 * row;
        const y = 0.51 + 0.109 * row + 0.082 * Math.cos(j * 2.61);
        const z = 0.7 - 0.37 * row + 0.04 * Math.sin(j * 1.71);
        const c = blooms[(j * 3 + row + (side > 0 ? 0 : 3)) % blooms.length];
        for (let i = 0; i < 6; i++) {
            const a = 1.0472 * i + j;
            g.ellipsoid(x0 + 0.073 * Math.cos(a), y + 0.064 * Math.sin(a), z - 0.04 * Math.sin(a), 0.062, 0.062, 0.052, c, 6, 4);
        }
        g.ellipsoid(x0, y + 0.025, z + 0.037, 0.059, 0.051, 0.046, gold, 7, 4);
    }
}

// One indexed batch for both fountains. The seed, launch speed and spread are
// packed into the three vertex colour channels. A shared clock keeps the effect
// deterministic when a broadcast replay steps over a few frames.
const sparkVertex = `
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute vec2 uv;
uniform mat4 worldViewProjection;
uniform float flagTime;
varying vec2 local;
varying vec3 tint;
varying float alpha;
void main() {
    float life = 1.02 + 0.61 * color.y;
    float phase = fract(flagTime / life + color.x);
    float launch = flagTime - phase * life;
    float on = smoothstep(0.0, 0.47, launch) * (1.0 - smoothstep(3.8, 4.6, launch));
    float height = 0.5 * 9.81 * life * life;
    float outward = sign(position.x) * (2.94 * color.z - 0.58);
    vec3 p = position;
    p.y += height * phase * (1. - phase);
    p.x += outward * phase;
    p.z -= phase * (0.2 + color.y);
    vec2 travel = vec2(outward, height * (1.0 - phase * 2.0));
    vec2 along = travel / max(0.001, length(travel));
    float size = mix(0.012, 0.033, color.x);
    float trail = size * 1.7 + length(travel) * 0.017;
    p.xy += along * (uv.y * trail) + vec2(-along.y, along.x) * (uv.x * size);
    tint = mix(vec3(1., 0.49, 0.16), vec3(1., 0.96, 0.73), color.x);
    alpha = on * (1. - smoothstep(0.43, 0.93, phase));
    local = uv;
    gl_Position = worldViewProjection * vec4(p, 1.);
}`;

const sparkFragment = `
precision highp float;
varying vec2 local;
varying vec3 tint;
varying float alpha;
void main() {
    float strength = 1. - smoothstep(0.11, 1., length(local));
    gl_FragColor = vec4(tint, strength * alpha);
}`;

/** Enamel wings, marquee bulbs and twin fountains, all parented to the podium. */
export function dressRostrum(scene: Scene, root: TransformNode): (flagTime: number) => void {
    const trim = new GeoBuilder();
    const bulbs = new GeoBuilder();
    const trails = new GeoBuilder();
    const ivory = hex(PALETTE.paper);
    const gold = hex(PALETTE.gold);
    for (const side of [-1, 1]) {
        flowerBeds(trim, side);
        const x = WING_X * side;
        trim.cylinder(x, 0.015, -1.32, 0.28, 0.24, 0.42, hex(PALETTE.ink), 14);
        trim.cylinder(x, 0.413, -1.32, 0.25, 0.25, 0.49, gold, 14);
        for (let j = -4; j <= 4; j++) bulbs.ellipsoid(x + j * 0.17, 0.13, 0.914, 0.043, 0.043, 0.028, ivory, 8, 4);
        for (let j = 0; j < 168; j++) {
            const seed: Point3 = [(j * 0.618034 + side * 0.17 + 1) % 1, (j * 0.33483) % 1, (j * 0.21784) % 1];
            const spark = (u: number, v: number) => trails.vertex(x + (seed[0] - 0.5) * 0.13, 0.47, -1.32, seed, u, v);
            trails.quad(spark(-1, -1), spark(1, -1), spark(1, 1), spark(-1, 1));
        }
    }
    // Pin lights at the lip of the runner and polished flagpole finials.
    for (let i = -17; i <= 17; i++) bulbs.ellipsoid(i * 0.166, 0.063, 1.205, 0.024, 0.019, 0.024, ivory, 6, 3);
    [0, -2.4, 2.4].forEach((offset, i) => {
        const x = offset - 0.8;
        const y = 7 - i * 0.6;
        trim.cylinder(x, y - 0.086, -3.5, 0.055, 0.06, y + 0.015, gold, 10);
        trim.ellipsoid(x, y + 0.073, -3.5, 0.094, 0.094, 0.094, gold, 11, 8);
    });
    const wings = trim.build("ceremonyWings", scene, toonMaterial(scene, "ceremonyEnamel", { rim: 0.14, gloss: 0.17, backFaceCulling: false }));
    wings.parent = root;
    const lamps = bulbs.build("ceremonyFootlights", scene, toonMaterial(scene, "ceremonyFootlights", { unlit: true, color: hex("#ffebbc") }));
    lamps.parent = root;
    lamps.metadata = { noInk: true };
    const material = new ShaderMaterial("sparkFountains", scene, { vertexSource: sparkVertex, fragmentSource: sparkFragment }, {
        attributes: ["position", "color", "uv"],
        uniforms: ["worldViewProjection", "flagTime"],
        needAlphaBlending: true,
    });
    material.disableDepthWrite = true;
    material.alphaMode = Constants.ALPHA_ADD;
    material.backFaceCulling = false;
    const sparks = trails.build("ceremonyFountains", scene, material);
    sparks.parent = root;
    sparks.metadata = { noInk: true };
    sparks.alwaysSelectAsActiveMesh = true;
    sparks.setEnabled(false);
    return (clock) => {
        const active = clock >= 0 && clock < 6.2;
        if (active !== sparks.isEnabled()) sparks.setEnabled(active);
        if (active) material.setFloat("flagTime", clock);
    };
}
