import type { AbstractMesh, Camera, Mesh, ParticleSystem, Scene, ShadowGenerator } from "./babylon";
import type { GeometryBufferRenderer } from "core/Rendering/geometryBufferRenderer";

/**
 * Has every shader compiled before it is needed. The engine compiles one the first time something is
 * drawn with it, which on a real graphics driver is a hitch in the middle of the race: the first
 * puff of dust, the first shadow, the first medal. So while the wipe covers the screen everything in the
 * scene, seen or still hidden, is asked whether it is ready - and asking is what starts the compiler.
 */
export interface Passes {
    scene: Scene;
    camera: Camera;
    shadows: ShadowGenerator | null;
    casters: readonly AbstractMesh[];
    ink: GeometryBufferRenderer | null;
}

export async function readyEverything(p: Passes, patience = 6000): Promise<boolean> {
    const engine = p.scene.getEngine();
    const shadowMap = p.shadows?.getShadowMap();
    const casters = new Set(p.casters);
    const under = (pass: number, ask: () => boolean) => {
        const was = engine.currentRenderPassId;
        engine.currentRenderPassId = pass;
        // (a material that has answered once since the last picture does not look again, whatever has changed)
        p.scene.incrementRenderId();
        try {
            return ask();
        } finally {
            engine.currentRenderPassId = was;
        }
    };
    /** Asks about one mesh in every pass that will draw it. */
    const ready = (mesh: Mesh): boolean => {
        let all = true;
        const ways = mesh.hasThinInstances ? [true] : mesh.instances?.length ? [true, false] : [false];
        for (const sub of mesh.subMeshes ?? []) {
            const material = sub.getMaterial();
            if (!material) continue;
            for (const many of ways) {
                all = under(p.camera.renderPassId, () => material.isReadyForSubMesh(mesh, sub, many)) && all;
                if (mesh.renderOutline) all = !!(p.scene as any).getOutlineRenderer().isReady(sub, many) && all;
                if (p.ink && !mesh.metadata?.noInk && !material.needAlphaBlendingForMesh(mesh) && !material.disableDepthWrite)
                    all = under(p.ink.getGBuffer().renderPassId, () => p.ink!.isReady(sub, many)) && all;
                if (shadowMap && casters.has(mesh)) all = under(shadowMap.renderPassId, () => p.shadows!.isReady(sub, many, false)) && all;
            }
        }
        return all;
    };
    let waiting: (() => boolean)[] = [
        ...p.scene.meshes.filter((m) => (m as Mesh).geometry && m.subMeshes?.length).map((m) => () => ready(m as Mesh)),
        ...p.scene.particleSystems.map((s) => () => (s as ParticleSystem).isReady()),
    ];
    const until = performance.now() + patience;
    for (;;) {
        waiting = waiting.filter((ask) => !ask());
        if (!waiting.length) return true;
        if (performance.now() > until) return false;
        await new Promise((r) => setTimeout(r, 12));
    }
}

/**
 * For what is squashed and stretched as it moves. The engine would switch to another shader for as long as
 * a thing is out of proportion, and back again, to turn the light on it by a degree nobody sees.
 */
export function oneShader(mesh: AbstractMesh): void {
    mesh._updateNonUniformScalingState = () => false;
}
