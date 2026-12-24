import { discMaterial, dotMaterial } from "../events/fieldBase";
import { Color3, CreateBox, CreatePlane, DynamicTexture, Matrix, Mesh, type Scene } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import { TONE } from "../ui/tone";
import { PaceLine } from "./broadcast";

/**
 * One of each thing the events make while they are being played: flags in the turf, record lines, a rival's
 * ghost. They hang in the wings all evening, never seen, so that the shaders they share with the real
 * ones are compiled while the game loads and stay compiled when an event clears its own away.
 */
export function hangSamples(scene: Scene): void {
    const put = (m: Mesh) => {
        m.isPickable = false;
        m.metadata = { noInk: true };
        m.setEnabled(false);
    };
    const flag = CreatePlane("sampleFlag", { size: 0.1, sideOrientation: Mesh.DOUBLESIDE }, scene);
    flag.material = toonMaterial(scene, "sampleFlag", { color: Color3.FromHexString(TONE.great), backFaceCulling: false });
    put(flag);
    const streamer = CreateBox("sampleStreamer", { size: 0.1 }, scene);
    streamer.material = toonMaterial(scene, "sampleStreamer", { color: Color3.White(), alpha: 0.5, unlit: true, backFaceCulling: false });
    put(streamer);
    const ghost = CreatePlane("sampleGhost", { size: 0.1 }, scene);
    const blank = new DynamicTexture("sampleGhost", { width: 4, height: 4 }, scene, false);
    blank.update();
    ghost.material = discMaterial(scene, blank);
    put(ghost);
    const dots = CreateBox("sampleDots", { size: 0.1 }, scene);
    dots.material = dotMaterial(scene);
    dots.thinInstanceSetBuffer("matrix", new Float32Array(Matrix.Identity().asArray()), 16, true);
    put(dots);
    new PaceLine(scene, { id: "sample", label: "", value: "", at: 0, color: "#ffffff" }, 0, 1, 0).setVisible(false);
}
