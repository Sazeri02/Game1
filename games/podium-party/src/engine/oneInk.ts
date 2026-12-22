import { Color3, MaterialPluginBase, StandardMaterial, type Scene, type UniformBuffer } from "./babylon";

/**
 * Somebody printed in one ink: a flat colour laid down in dots, solid towards the edges and thin in
 * the middle, so that the track shows through. The outline still comes from the ink pass, which draws
 * the whole figure whatever has been left out of it here.
 */
class OneInkPlugin extends MaterialPluginBase {
    public ink = new Color3(1, 1, 1);
    /** 0 = not there, 1 = as solid as it gets */
    public weight = 1;

    constructor(material: StandardMaterial) {
        super(material, "OneInk", 280, { ONEINK: false }, true, true);
    }

    public override getClassName(): string {
        return "OneInkPlugin";
    }

    public override prepareDefines(defines: any): void {
        defines.ONEINK = true;
    }

    public override getUniforms() {
        return {
            ubo: [{ name: "oneInk", size: 4, type: "vec4" }],
            fragment: `#ifdef ONEINK
                uniform vec4 oneInk;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat4("oneInk", this.ink.r, this.ink.g, this.ink.b, this.weight);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "vertex") return null;
        return {
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef ONEINK
                {
                    vec3 inkV = normalize(vEyePosition.xyz - vPositionW);
                    float edge = 1.0 - clamp(abs(dot(normalize(normalW), inkV)), 0.0, 1.0);
                    vec2 p = gl_FragCoord.xy / 7.0;
                    p = vec2(p.x + p.y, p.y - p.x) * 0.7071;
                    float dot_ = length(fract(p) - 0.5);
                    float size = mix(0.4, 0.78, smoothstep(0.12, 0.72, edge)) * oneInk.a;
                    if (dot_ > size) discard;
                    color = vec4(mix(oneInk.rgb, vec3(1.0, 0.96, 0.86), 0.45 * smoothstep(0.62, 0.9, edge)), 1.0);
                }
                #endif
            `,
        };
    }
}

export interface OneInk {
    material: StandardMaterial;
    weight: (v: number) => void;
}

export function oneInk(scene: Scene, name: string, ink: string): OneInk {
    const material = new StandardMaterial(name, scene);
    material.disableLighting = true;
    material.emissiveColor = new Color3(1, 1, 1);
    const plugin = new OneInkPlugin(material);
    plugin.ink = Color3.FromHexString(ink);
    return { material, weight: (v) => (plugin.weight = v) };
}
