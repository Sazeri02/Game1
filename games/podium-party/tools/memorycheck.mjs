// Leaks: laps of every event, one after another in one page, counting what the engine still holds.
//   node tools/memorycheck.mjs [--laps 4]        four laps of every event by default
import { open, scorer } from "./lib/harness.mjs";

const laps = Number(process.argv.includes("--laps") ? process.argv[process.argv.indexOf("--laps") + 1] : 4);
const { check, done } = scorer();
const g = await open({ query: "manual=1&bot=1&greed=2&quality=low", args: ["--js-flags=--expose-gc", "--enable-precise-memory-info"] });
const { page } = g;
const ids = await page.evaluate(() => window.__game.eventIds());

const measure = () => page.evaluate(async () => {
    const g = window.__game;
    const s = g.scene;
    for (let i = 0; i < 3; i++) {
        window.gc?.();
        await new Promise((r) => setTimeout(r, 60));
    }
    // observers removed during a notification are swept up on a timer, so count the live ones
    const live = (o) => o.observers.filter((x) => !x._willBeUnregistered).length;
    return { callbacks: live(s.onBeforeRenderObservable) + live(s.onAfterRenderObservable) + live(s.onBeforeAnimationsObservable) + g.frameHooks.size, meshes: s.meshes.length, materials: s.materials.length, textures: s.textures.length, particles: s.particleSystems.length, nodes: s.transformNodes.length, dom: document.querySelectorAll("*").length, heap: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) };
});

const start = (id) => page.evaluate(async (id) => {
    const g = window.__game;
    const field = [g.playerCompetitor(), ...g.makeOpponents(7, 11)];
    g.pruneAthletes(new Set([...field.map((c) => c.id), "player", "player2"]));
    window.__out = undefined;
    g.runEvent(id, field).then((o) => (window.__out = o ?? "none"), (e) => (window.__out = String(e)));
    // the wipe runs on the wall clock: nothing is up to be pressed until it has passed
    while (!g._event && window.__out === undefined) await new Promise((r) => setTimeout(r, 20));
}, id);
const clear = () => page.evaluate(async () => {
    const g = window.__game;
    g.endEvent();
    g.hideAllAthletes();
    await g.setVenue("stadium");
    g.enterMenus();
    window.__screens.eventSelect(g);
    await g.advance(4, 1 / 30, true, true);
});

const rows = [];
let n = 0;
for (let lap = 1; lap <= laps; lap++) {
    for (const id of ids) {
        await start(id);
        const ok = await page.evaluate(async () => {
            const g = window.__game;
            for (let i = 0; i < 2400 && window.__out === undefined; i++) {
                await g.advance(0.25, 1 / 30, false, true);
                // through the intro card and past the rivals' attempts
                if (i % 5 === 0) {
                    g.input.virtual("confirm", true, "mem");
                    await g.advance(0.05, 1 / 30, false, true);
                    g.input.virtual("confirm", false, "mem");
                }
            }
            return typeof window.__out === "object" ? "ok" : String(window.__out);
        });
        await clear();
        n++;
        if (ok !== "ok") check(false, `${id} finished (${ok})`);
    }
    await report();
}
// a lap of quitting: every event left at three different moments, wherever that catches it
for (const at of [7, 19, 43]) {
    for (const id of ids) {
        await start(id);
        await page.evaluate(async (at) => {
            const g = window.__game;
            for (let t = 0; t < at; t += 0.5) {
                g.input.virtual("confirm", true, "mem");
                await g.advance(0.05, 1 / 30, false, true);
                g.input.virtual("confirm", false, "mem");
                await g.advance(0.45, 1 / 30, false, true);
            }
        }, at);
        await clear();
        n++;
    }
}
await report("and 27 quits, ");
async function report(what = "") {
    const m = await measure();
    rows.push({ events: n, ...m });
    console.log(`${what}after ${String(n).padStart(3)} events: ${Object.entries(m).map(([k, v]) => `${k} ${v}`).join(", ")}`);
}
// the first lap builds what is kept for the session; from then on nothing may grow
const [first, last] = [rows[0], rows.at(-1)];
for (const k of ["callbacks", "meshes", "materials", "textures", "nodes"]) check(last[k] <= first[k], `${k}: ${first[k]} after ${first.events} events, ${last[k]} after ${last.events}`);
const limit = await page.evaluate(() => window.__game.fx.limit);
check(last.particles <= limit, `particles: ${last.particles} systems, from a pool of at most ${limit}`);
check(last.dom <= first.dom * 1.05, `page elements: ${first.dom}, then ${last.dom}`);
check(last.heap <= first.heap * 1.1, `JavaScript memory: ${first.heap} MB, then ${last.heap} MB`);
check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await done(g.browser);
