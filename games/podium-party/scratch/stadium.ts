import { Vector3 } from "../src/engine/babylon";
import { Renderer } from "../src/core/renderer";
import { Sky } from "../src/world/sky";
import { Stadium } from "../src/world/stadium";
import { Athlete } from "../src/characters/athlete";
import { randomAppearance, rng } from "../src/characters/appearance";
import { laneZ, EVENTS_LAYOUT } from "../src/world/layout";

const q = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const r = new Renderer(canvas, { shadows: true, post: q.get("post") !== "0", resolution: 1 });
const sky = new Sky(r.scene, r.sunDir);
const t0 = performance.now();
const st = new Stadium(r.scene);
console.log("stadium built ms", Math.round(performance.now() - t0), "seats", st.crowd.meshes[0].thinInstanceCount);
const kits = ["#e63946", "#ffd23f", "#3a86ff", "#06d6a0", "#ff70a6", "#ff9f1c", "#9b5de5", "#ffffff"];
const ath: Athlete[] = [];
for (let i = 0; i < 8; i++) {
  const a = new Athlete(r.scene, randomAppearance(rng(50 + i * 13), { top: kits[i], accent: "#ffffff", shorts: "#1d3557" }), "ath" + i);
  a.teleport(new Vector3(EVENTS_LAYOUT.sprint.startX + 20 + (i % 3) * 0.6, 0, laneZ(i + 1)), Math.PI / 2);
  a.anim.params.speed = 0.9;
  a.play("run", { fade: 0 });
  for (const m of a.meshes) if (m.metadata?.body) r.addShadowCaster(m);
  ath.push(a);
}
const views: Record<string, [Vector3, Vector3]> = {
  side: [new Vector3(-28, 2.0, 49.5), new Vector3(-36, 1, 41)],
  wide: [new Vector3(75, 18, 28), new Vector3(-10, 0, 0)],
  top: [new Vector3(0, 220, 160), new Vector3(0, 0, 0)],
  field: [new Vector3(-50, 4, 20), new Vector3(20, 2, 0)],
  pit: [new Vector3(14, 3, 36), new Vector3(10, 0.5, 28)],
};
const v = views[q.get("view") ?? "side"];
r.camera.position.copyFrom(v[0]);
r.camera.setTarget(v[1]);
r.focus.copyFrom(v[1]);
r.shadowRadius = 30;
st.crowd.excitement = parseFloat(q.get("ex") ?? "0.3");
let last = performance.now();
let frames = 0;
r.engine.runRenderLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (const a of ath) { a.anim.params.phase += dt * 2.6; a.update(dt); }
  st.update(dt); sky.update(dt);
  r.updateShadows();
  r.scene.render();
  if (++frames === 60) console.log("fps", r.engine.getFps().toFixed(1));
});
