import { Engine, Scene, Vector3, Color3, Color4, DirectionalLight, FreeCamera, CreateGround } from "../src/engine/babylon";
import { toonMaterial } from "../src/engine/toon";
import { Athlete } from "../src/characters/athlete";
import { randomAppearance, rng } from "../src/characters/appearance";
import type { ClipName } from "../src/anim/clips";

const q = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
scene.clearColor = new Color4(0.6, 0.8, 1, 1);
new DirectionalLight("sun", new Vector3(-0.45, -1, -0.62), scene);
const ground = CreateGround("g", { width: 60, height: 20 }, scene);
ground.material = toonMaterial(scene, "ground", { color: Color3.FromHexString("#7cc26a") });
const specs = (q.get("set") ?? "hurdle:0:0.5,jumpAir:0:0.3,jumpAir:0:0.85,sandLand:0.25:0,javelinThrow:0.22:0,hammerSpin:1:0.5,swim:0.3:0.6,dive:0:0.1,bowDraw:1:1,celebrateJump:0.25:0,tired:1:0,sadHands:1:0").split(",");
const ath: Athlete[] = [];
specs.forEach((sp, i) => {
  const [clip, t, amt] = sp.split(":");
  const a = new Athlete(scene, randomAppearance(rng(77 + i * 9), { top: "#ff4d6d", accent: "#fff", shorts: "#1d3557" }), "p" + i);
  const col = i % 6, row = Math.floor(i / 6);
  a.teleport(new Vector3((col - 2.5) * 2.2, clip === "swim" ? 0.6 : 0, row * -3), parseFloat(q.get("heading") ?? "1.5708"));
  a.anim.params.amount = parseFloat(amt);
  a.anim.params.speed = 1;
  a.anim.params.phase = parseFloat(t);
  a.play(clip as ClipName, { fade: 0 });
  const dt = 1 / 60;
  for (let k = 0; k < Math.max(2, Math.round(parseFloat(t) / dt)); k++) a.update(dt);
  ath.push(a);
});
const cam = new FreeCamera("cam", new Vector3(0, 3.2, 12), scene);
cam.setTarget(new Vector3(0, 0.2, -1.5));
cam.fov = 0.9;
(window as unknown as { __ath: Athlete[] }).__ath = ath; // for probes
engine.runRenderLoop(() => scene.render());
