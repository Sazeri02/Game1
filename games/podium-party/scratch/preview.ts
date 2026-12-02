import { Engine, Scene, Vector3, Color3, Color4, DirectionalLight, ShadowGenerator, FreeCamera, CreateGround } from "../src/engine/babylon";
import { toonMaterial } from "../src/engine/toon";
import { Athlete } from "../src/characters/athlete";
import { randomAppearance, rng, HAIR_STYLES } from "../src/characters/appearance";
import type { ClipName } from "../src/anim/clips";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
scene.clearColor = new Color4(0.55, 0.78, 0.98, 1);
const sun = new DirectionalLight("sun", new Vector3(-0.4, -1, -0.5), scene);
sun.position = new Vector3(8, 16, 10);
const sg = new ShadowGenerator(2048, sun);
sg.useBlurExponentialShadowMap = false;
sg.usePercentageCloserFiltering = true;
sg.bias = 0.002;
const ground = CreateGround("g", { width: 40, height: 40 }, scene);
ground.material = toonMaterial(scene, "ground", { color: Color3.FromHexString("#7cc26a") });
ground.receiveShadows = true;

const clip = (params.get("clip") ?? "idle") as ClipName;
const t = parseFloat(params.get("t") ?? "1");
const amount = parseFloat(params.get("amount") ?? "0.5");
const n = parseInt(params.get("n") ?? "5");
const view = params.get("view") ?? "front";
const kits = [
  { top: "#e63946", accent: "#ffffff", shorts: "#1d3557" },
  { top: "#ffd23f", accent: "#2a9d8f", shorts: "#264653" },
  { top: "#3a86ff", accent: "#ffbe0b", shorts: "#ffffff" },
  { top: "#06d6a0", accent: "#ffffff", shorts: "#118ab2" },
  { top: "#ff70a6", accent: "#ffffff", shorts: "#6a4c93" },
];
const athletes: Athlete[] = [];
for (let i = 0; i < n; i++) {
  const r = rng(1234 + i * 77);
  const app = randomAppearance(r, kits[i % kits.length]);
  app.hairStyle = HAIR_STYLES[(i + parseInt(params.get("h") ?? "0")) % HAIR_STYLES.length];
  if (i === 0) app.accessory = "headband";
  const a = new Athlete(scene, app, "a" + i);
  a.teleport(new Vector3((i - (n - 1) / 2) * 1.1, 0, 0), parseFloat(params.get("heading") ?? "0"));
  a.setShadows(sg, false);
  a.anim.params.amount = amount;
  a.anim.params.speed = parseFloat(params.get("speed") ?? "1");
  a.play(clip, { fade: 0 });
  a.setExpression((params.get("expr") as any) ?? "neutral");
  athletes.push(a);
}
const cam = new FreeCamera("cam", new Vector3(0, 1.2, 6), scene);
if (view === "side") cam.position = new Vector3(6, 1.0, 0.0);
if (view === "close") cam.position = new Vector3(-0.5, 1.45, 1.9);
if (view === "three") cam.position = new Vector3(4, 2.2, 4.5);
cam.setTarget(view === "close" ? new Vector3(-0.5, 1.35, 0) : new Vector3(0, 0.8, 0));
cam.fov = 0.8;
let time = 0;
// simulate up to time t
const dt = 1 / 60;
for (let k = 0; k < Math.round(t / dt); k++) {
  time += dt;
  for (const a of athletes) {
    a.anim.params.phase = time * 1.6;
    a.update(dt);
  }
}
engine.runRenderLoop(() => scene.render());
(window as any).__ready = true;
