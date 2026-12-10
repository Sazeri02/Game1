// Character lineup rendered through the game's real renderer (print pass, toon materials, sun).
// ?n=6&view=front|close|three|side&clip=idle&expr=neutral&seed=1&heading=0&seat&goggles
import { Color3, CreateGround, Vector3 } from "../src/engine/babylon";
import { toonMaterial } from "../src/engine/toon";
import { Renderer } from "../src/core/renderer";
import { Athlete } from "../src/characters/athlete";
import { HAIR_STYLES, SKIN_TONES, randomAppearance, rng } from "../src/characters/appearance";
import { NATIONS } from "../src/game/nations";
import type { ClipName } from "../src/anim/clips";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const r = new Renderer(canvas, { shadows: true, post: params.get("post") !== "0", resolution: 1 });
const scene = r.scene;
const ground = CreateGround("g", { width: 60, height: 60 }, scene);
ground.material = toonMaterial(scene, "ground", { color: Color3.FromHexString(params.get("ground") ? "#" + params.get("ground") : "#d2553b") });
ground.receiveShadows = true;
const n = parseInt(params.get("n") ?? "6");
const seed = parseInt(params.get("seed") ?? "1");
const clip = (params.get("clip") ?? "idle") as ClipName;
const athletes: Athlete[] = [];
for (let i = 0; i < n; i++) {
    const nation = NATIONS[(seed * 7 + i * 5) % NATIONS.length];
    const app = randomAppearance(rng(seed * 1000 + i * 77), nation.kit);
    app.skin = SKIN_TONES[(i * 3 + seed) % SKIN_TONES.length];
    app.hairStyle = HAIR_STYLES[(i + seed) % HAIR_STYLES.length];
    if (params.get("hair")) app.hairStyle = params.get("hair")!.split(",")[i % params.get("hair")!.split(",").length] as typeof app.hairStyle;
    const accs = (params.get("acc") ?? "").split(",").filter(Boolean);
    if (accs.length) app.accessory = accs[i % accs.length] as typeof app.accessory;
    const a = new Athlete(scene, app, "a" + i);
    for (const m of a.meshes) if (m.metadata?.body) r.addShadowCaster(m);
    a.teleport(new Vector3((i - (n - 1) / 2) * 1.05, 0, 0), parseFloat(params.get("heading") ?? "0"));
    a.anim.params.amount = parseFloat(params.get("amount") ?? "0.5");
    a.anim.params.speed = parseFloat(params.get("speed") ?? "1");
    a.play(clip, { fade: 0 });
    a.setExpression((params.get("expr") as any) ?? "neutral");
    const kit = params.get("kit");
    if (kit) a.setKit(kit as any, { glove: params.has("glove"), chalk: params.has("chalk"), cap: !params.has("nocap") });
    const hands = (params.get("hands") ?? "").split(",").filter(Boolean);
    if (hands.length) a.setHands(hands[i % hands.length] as any);
    // &seat: alternate P1 / P2 seat marks; &goggles: race goggles down (aquatic kit with a cap)
    if (params.has("seat")) a.setSeat(((i % 2) + 1) as 1 | 2);
    if (params.has("goggles")) a.setGoggles(true);
    if (!kit || kit === "track") a.setBib(String(100 + i * 37));
    const exprs = (params.get("exprs") ?? "").split(",").filter(Boolean);
    if (exprs.length) a.setExpression(exprs[i % exprs.length] as any);
    athletes.push(a);
}
const view = params.get("view") ?? "front";
const cam = r.camera;
const span = n * 1.05;
cam.position = new Vector3(0, 1.3, span * 0.95 + 1.5);
let target = new Vector3(0, 0.85, 0);
if (view === "close") {
    cam.position = new Vector3(params.get("cx") ? +params.get("cx")! : 0.6, params.get("cy") ? +params.get("cy")! : 1.5, params.get("cz") ? +params.get("cz")! : 2.3);
    target = new Vector3(params.get("tx") ? +params.get("tx")! : 0, params.get("ty") ? +params.get("ty")! : 1.3, 0);
}
if (view === "three") cam.position = new Vector3(span * 0.6, 2.4, span * 0.8 + 1);
if (view === "side") cam.position = new Vector3(span + 2, 1.1, 0);
cam.setTarget(target);
cam.fov = 0.7;
r.focus.copyFrom(target);
let time = 0;
const step = (dt: number) => {
    time += dt;
    for (const a of athletes) {
        a.anim.params.phase = time * 1.6;
        a.update(dt);
    }
    r.updateShadows();
};
for (let k = 0; k < 60; k++) step(1 / 60);
scene.executeWhenReady(() => {
    r.engine.runRenderLoop(() => scene.render());
    (window as any).__athletes = athletes;
    (window as any).__ready = true;
});
