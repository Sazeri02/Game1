import { MaterialPluginBase, type Material, type UniformBuffer } from "./babylon";

/**
 * Procedural ground surfaces, worked out per pixel in world space so they never tile:
 *
 * - "track": polyurethane rubber crumb at three scales, sun-bleached patches, the inside lanes
 *   worn darker and a polished footpath down the middle of every lane on the straights (and the
 *   100 m chute), with a soft sheen at grazing angles.
 * - "rubber": the same crumb without the wear (aprons, run-ups).
 * - "grass": mown stripes that swap light and dark with the viewing direction (the blades lean
 *   one way or the other), a fainter cross-cut, clumps, drier patches and blade-level speckle.
 * - "paint": line paint worn thin, the crumb showing through.
 *
 * The fine layers fade out by pixel footprint before they could shimmer.
 */
export type SurfaceKind = "track" | "rubber" | "grass" | "paint";

/** The running track's oval, for the lane wear: straights along x, bends at +-straight/2. */
export interface SurfaceOval {
    straight: number;
    radius: number;
    laneWidth: number;
    lanes: number;
    /** where the 100 m chute starts (x, on the home straight at +z) */
    chuteStartX: number;
}

/** The state of the ground, shared by every surface. */
export const Ground = {
    /** Rain on it: 0 dry .. 1 soaked. Wet ground prints darker and richer. */
    wet: 0,
};

/**
 * The colour of the turf at a point of the infield, shared by the ground and by the blades that
 * grow out of it (world/turf.ts) so the two never part: mown bands that swap light and dark with
 * the viewing direction, a fainter cross-cut, clumps and drier patches.
 */
export const TURF_GLSL = `
float turfHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
float turfNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(turfHash(i), turfHash(i + vec2(1.0, 0.0)), u.x), mix(turfHash(i + vec2(0.0, 1.0)), turfHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float turfBand(float v, float width, float px) {
    float t = abs(fract(v / width) - 0.5) * 2.0;
    float e = clamp(px / width * 2.0, 0.012, 0.5);
    return smoothstep(0.5 - e, 0.5 + e, t);
}
vec3 turfTint(vec2 w, vec2 view, float px, float wet) {
    float band = turfBand(w.x, 11.0, px) * 2.0 - 1.0;
    float cross = turfBand(w.y + 2.0, 14.6, px) * 2.0 - 1.0;
    // blades lean away from the mower: the same band is pale from one end and deep from the other
    float lean = band * (0.62 + 0.38 * view.x) * 0.5 + cross * 0.17;
    vec3 col = mix(vec3(0.185, 0.47, 0.255), vec3(0.37, 0.68, 0.29), 0.5 + lean * 0.72);
    float clump = turfNoise(w * 1.7) * 0.6 + turfNoise(w * 6.3 + 5.0) * 0.4 - 0.5;
    float patchy = turfNoise(w * 0.13 + 3.0) - 0.5;
    col *= 1.0 + clump * 0.17 + patchy * 0.12;
    col = mix(col, col * vec3(1.22, 1.07, 0.72), smoothstep(0.08, 0.42, patchy) * 0.5);
    return col * mix(vec3(1.0), vec3(0.72, 0.84, 0.86), wet);
}`;

export class SurfacePlugin extends MaterialPluginBase {
    constructor(
        material: Material,
        private readonly _kind: SurfaceKind,
        private readonly _oval: SurfaceOval | null = null
    ) {
        super(material, "Surface", 240, { SURF: false, SURF_TRACK: false, SURF_RUBBER: false, SURF_GRASS: false, SURF_PAINT: false }, true, true);
    }

    public override prepareDefines(defines: any): void {
        defines.SURF = true;
        defines.SURF_TRACK = this._kind === "track";
        defines.SURF_RUBBER = this._kind === "rubber";
        defines.SURF_GRASS = this._kind === "grass";
        defines.SURF_PAINT = this._kind === "paint";
    }

    public override getClassName(): string {
        return "SurfacePlugin";
    }

    public override getUniforms() {
        return {
            ubo: [
                { name: "surfOval", size: 4, type: "vec4" },
                { name: "surfOval2", size: 4, type: "vec4" },
            ],
            fragment: `#ifdef SURF
                uniform vec4 surfOval;
                uniform vec4 surfOval2;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        const o = this._oval;
        if (o) {
            ubo.updateFloat4("surfOval", o.straight / 2, o.radius, o.laneWidth, o.lanes * o.laneWidth);
            ubo.updateFloat4("surfOval2", o.chuteStartX, Ground.wet, 0, 0);
        } else {
            ubo.updateFloat4("surfOval", 1e5, 1e5, 1, 1);
            ubo.updateFloat4("surfOval2", -1e5, Ground.wet, 0, 0);
        }
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType !== "fragment") return null;
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef SURF
                float surfHash(vec2 p) {
                    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
                    p3 += dot(p3, p3.yzx + 33.33);
                    return fract((p3.x + p3.y) * p3.z);
                }
                float surfNoise(vec2 p) {
                    vec2 i = floor(p);
                    vec2 f = fract(p);
                    vec2 u = f * f * (3.0 - 2.0 * f);
                    return mix(mix(surfHash(i), surfHash(i + vec2(1.0, 0.0)), u.x), mix(surfHash(i + vec2(0.0, 1.0)), surfHash(i + vec2(1.0, 1.0)), u.x), u.y);
                }
                #ifdef SURF_GRASS
                ${TURF_GLSL}
                #endif
                float surfPath(float lane) {
                    return pow(0.5 + 0.5 * cos(6.2832 * (lane - 0.5)), 6.0);
                }
                #endif`,
            CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
                #ifdef SURF
                {
                    vec2 w = vPositionW.xz;
                    float px = length(fwidth(w));
                    #if defined(SURF_TRACK) || defined(SURF_RUBBER) || defined(SURF_PAINT)
                    // rubber crumb: grains, mottling, broad sun-bleached patches
                    float fine = 1.0 - smoothstep(0.004, 0.022, px);
                    float g1 = (surfNoise(w * 95.0) * 0.55 + surfNoise(w.yx * 173.0 + 9.0) * 0.45 - 0.5) * fine;
                    float g2 = surfNoise(w * 9.0) - 0.5;
                    float g3 = surfNoise(w * 0.35 + 17.0) - 0.5;
                    #endif
                    #if defined(SURF_TRACK) || defined(SURF_RUBBER)
                    float k = 1.0 + g1 * 0.34 + g2 * 0.05 + g3 * 0.08;
                    #endif
                    #ifdef SURF_TRACK
                    {
                        // distance from the inner curb round the oval
                        float ax = abs(w.x) - surfOval.x;
                        float d = (ax <= 0.0 ? abs(w.y) : length(vec2(ax, w.y))) - surfOval.y;
                        float onTrack = step(0.0, d) * step(d, surfOval.w);
                        // lane 1 and 2 take the most spikes
                        float inside = exp(-max(d, 0.0) / 2.6) * onTrack;
                        // polished footpaths down each lane on the straights, fading round the bends
                        float path = surfPath(d / surfOval.z) * onTrack * (1.0 - smoothstep(0.0, 5.0, ax));
                        if (w.x < -surfOval.x && w.x > surfOval2.x && w.y > surfOval.y && w.y < surfOval.y + surfOval.w) {
                            path = max(path, surfPath((w.y - surfOval.y) / surfOval.z) * smoothstep(surfOval2.x, surfOval2.x + 3.0, w.x));
                        }
                        float streak = 0.7 + 0.6 * surfNoise(w * vec2(0.6, 2.4));
                        k *= 1.0 - inside * 0.1 - path * 0.06 * streak;
                    }
                    #endif
                    #if defined(SURF_TRACK) || defined(SURF_RUBBER)
                    baseColor.rgb *= k;
                    #endif
                    #ifdef SURF_PAINT
                    {
                        // thin, scuffed paint: the red crumb shows through in specks
                        float wear = smoothstep(0.55, 0.8, surfNoise(w * 3.0) * 0.6 + surfNoise(w * 95.0) * 0.4 * fine + 0.1);
                        baseColor.rgb *= 0.95 + g2 * 0.06;
                        baseColor.rgb = mix(baseColor.rgb, baseColor.rgb * vec3(0.92, 0.62, 0.55), wear * 0.45);
                    }
                    #endif
                    #ifdef SURF_GRASS
                    {
                        vec2 vd = normalize(viewDirectionW.xz + vec2(1e-4, 0.0));
                        baseColor.rgb = turfTint(w, vd, px, surfOval2.y);
                        // blade-level speckle, until it would shimmer: long dashes of light and dark
                        float near = 1.0 - smoothstep(0.004, 0.03, px);
                        float blade = turfHash(floor(w * vec2(46.0, 60.0))) - 0.5;
                        float tuft = turfNoise(w * vec2(19.0, 27.0)) - 0.5;
                        baseColor.rgb *= 1.0 + near * (blade * 0.2 + tuft * 0.3);
                    }
                    #endif
                }
                #endif`,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef SURF
                {
                    float surfFres = pow(1.0 - clamp(dot(normalW, viewDirectionW), 0.0, 1.0), 5.0);
                    #if defined(SURF_TRACK) || defined(SURF_RUBBER)
                    color.rgb = mix(color.rgb, vec3(0.99, 0.9, 0.85), surfFres * 0.2);
                    #endif
                    #ifdef SURF_GRASS
                    color.rgb = mix(color.rgb, vec3(0.84, 0.95, 0.88), surfFres * 0.16);
                    #endif
                }
                #endif`,
        };
    }
}
