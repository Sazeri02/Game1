import { MaterialPluginBase, type Material, type UniformBuffer } from "./babylon";

/**
 * Cloth that moves in the wind: flags on poles, bunting on lanyards. The vertex shader sends two
 * travelling waves from the hoist (uv.x = 0) to the fly (uv.x = 1), growing with the distance
 * from the pole, so the hoist stays pinned to its pole or line and the fly snaps. A per-material
 * phase keeps neighbouring flags out of step. Time is advanced by the stadium (`ClothWave.time`).
 */
export class ClothWave extends MaterialPluginBase {
    public static time = 0;
    /** Swing (m) at the fly. */
    public amplitude = 0.16;
    /** Phase offset (radians). */
    public phase = 0;
    /** Pin both ends (bunting hung between two points) instead of just the hoist. */
    public pinned = false;

    /** Read the hoist->fly parameter from vertex colour alpha instead of uv.x (atlased cloth). */
    public kFromAlpha = false;

    constructor(material: Material, amplitude = 0.16, phase = 0, pinned = false, kFromAlpha = false) {
        super(material, "ClothWave", 120, { CLOTHWAVE: false, CLOTHPIN: false, CLOTHALPHA: false }, true, true);
        this.amplitude = amplitude;
        this.phase = phase;
        this.pinned = pinned;
        this.kFromAlpha = kFromAlpha;
    }

    public override prepareDefines(defines: any): void {
        defines.CLOTHWAVE = true;
        defines.CLOTHPIN = this.pinned;
        defines.CLOTHALPHA = this.kFromAlpha;
    }

    public override getClassName(): string {
        return "ClothWave";
    }

    public override getUniforms() {
        return { ubo: [{ name: "clothWave", size: 4, type: "vec4" }], vertex: `#ifdef CLOTHWAVE\nuniform vec4 clothWave;\n#endif` };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat4("clothWave", ClothWave.time, this.amplitude, this.phase, 0);
    }

    public override getCustomCode(shaderType: string): { [k: string]: string } | null {
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_UPDATE_POSITION: `
                #ifdef CLOTHWAVE
                {
                    float t = clothWave.x;
                    #ifdef CLOTHALPHA
                    float k = color.a;
                    float ph0 = position.x * 0.9;
                    #else
                    float k = uv.x;
                    float ph0 = 0.;
                    #endif
                    #ifdef CLOTHPIN
                    float env = sin(k * 3.14159);
                    #else
                    float env = k;
                    #endif
                    float ph = clothWave.z + uv.y * 0.6 + ph0;
                    float w = sin(k * 6.0 - t * 6.2 + ph) * 0.75 + sin(k * 11.0 - t * 9.3 + ph * 1.7) * 0.25;
                    positionUpdated.z += w * clothWave.y * env;
                    positionUpdated.y += sin(k * 4.0 - t * 4.6 + ph) * clothWave.y * 0.25 * env;
                    #ifndef CLOTHPIN
                    // the fly droops a touch between gusts
                    positionUpdated.y -= clothWave.y * 0.35 * k * k * (0.6 + 0.4 * sin(t * 0.7 + ph));
                    #endif
                }
                #endif`,
        };
    }
}
