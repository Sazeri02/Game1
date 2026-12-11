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
            ubo.updateFloat4("surfOval2", o.chuteStartX, 0, 0, 0);
        } else {
            ubo.updateFloat4("surfOval", 1e5, 1e5, 1, 1);
            ubo.updateFloat4("surfOval2", -1e5, 0, 0, 0);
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
                    float g1 = (surfHash(floor(w * 70.0)) - 0.5) * fine;
                    float g2 = surfNoise(w * 9.0) - 0.5;
                    float g3 = surfNoise(w * 0.35 + 17.0) - 0.5;
                    #endif
                    #if defined(SURF_TRACK) || defined(SURF_RUBBER)
                    float k = 1.0 + g1 * 0.17 + g2 * 0.07 + g3 * 0.07;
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
                        float wear = smoothstep(0.55, 0.8, surfNoise(w * 3.0) * 0.6 + surfHash(floor(w * 70.0)) * 0.4 * fine + 0.1);
                        baseColor.rgb *= 0.95 + g2 * 0.06;
                        baseColor.rgb = mix(baseColor.rgb, baseColor.rgb * vec3(0.92, 0.62, 0.55), wear * 0.45);
                    }
                    #endif
                    #ifdef SURF_GRASS
                    {
                        // the mown stripes (7 m bands) swap light and dark with the view
                        vec2 vd = normalize(viewDirectionW.xz + vec2(1e-4, 0.0));
                        float side = step(0.5, fract(w.x / 14.0)) * 2.0 - 1.0;
                        float side2 = step(0.5, fract(w.y / 14.0)) * 2.0 - 1.0;
                        float lean = side * vd.x * 0.085 + side2 * vd.y * 0.035;
                        float clump = surfNoise(w * 2.2) - 0.5;
                        float clump2 = surfNoise(w * 7.5 + 5.0) - 0.5;
                        float patchy = surfNoise(w * 0.16 + 3.0) - 0.5;
                        float blade = (surfHash(floor(w * 55.0)) - 0.5) * (1.0 - smoothstep(0.005, 0.025, px));
                        baseColor.rgb *= 1.0 + lean + clump * 0.1 + clump2 * 0.06 * (1.0 - smoothstep(0.02, 0.08, px)) + patchy * 0.08 + blade * 0.16;
                        // drier, straw-tinted patches
                        baseColor.rgb = mix(baseColor.rgb, baseColor.rgb * vec3(1.1, 1.05, 0.78), smoothstep(0.12, 0.42, patchy) * 0.55);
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
