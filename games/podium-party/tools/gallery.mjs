// 1920x1080 broadcast gallery: Title, Menu, every event at a hero moment, a broadcast
// replay and the medal ceremony, captured from the real game with the test bot playing.
//
//   node tools/gallery.mjs [--out tools/out/gallery] [--only title,menu,sprint,...] [--low]
//
// Every shot is taken at HQ (shadows + ink) unless --low. The script also reports page errors
// and any HUD element whose box overlaps another one (a cheap automated overlap check), so a
// gallery run doubles as a smoke test.
import { gameURL, launch } from "./browser.mjs";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const out = resolve(opt("out", "tools/out/gallery"));
const base = opt("url", gameURL);
const only = opt("only", "")
    .split(",")
    .filter(Boolean);
const want = (k) => !only.length || only.includes(k);
const low = args.includes("--low");
mkdirSync(out, { recursive: true });

// The flag marshals (long jump, javelin, hammer, pole vault) raise their flag after the Retake offer, and the
// replay comes first, so no live camera holds them with it up. This check raises the white flag
// and frames the marshal from the event's intro camera (offset from the marshal), to show they
// face the field and the cameras with the cloth clear of the face.
const MARSHAL_CAM = { longJump: [8.4, 3.2, 14.5], javelin: [-12.5, 4, 16.6], hammer: [-12.5, 4.5, 13.5], poleVault: [5, 3, 13] };
const marshalShot = ([id, off]) => {
    const g = window.__game;
    const m = g.scene.getTransformNodeByName(`marshal-${id}`).position;
    g.stadium.marshals.flag(id, true);
    g.stadium.marshals.update(0.7); // the arm all the way up, without running the event on
    const V = m.constructor; // Vector3 (copyFrom reads its private fields, plain objects won't do)
    g.cam.shot({ position: new V(m.x + off[0], off[1], m.z + off[2]), target: new V(m.x, 1.3, m.z), fov: 0.42 }, true);
};
const marshal = (id, phase, off) => ({ phase, off, name: "marshal", setup: marshalShot, arg: [id, MARSHAL_CAM[id]] });

// per event: which moments make the shot (phase + seconds in it), "who" = the probe below;
// `setup` runs in the page just before the shot
const EVENTS = {
    sprint: [{ phase: "set", off: 0.6, name: "blocks" }, { phase: "race", off: 3.2, name: "race" }],
    hurdles: [{ phase: "race", off: 2.9, name: "race" }],
    longJump: [{ phase: "air", off: 0.25, name: "air" }, { phase: "land", off: 0.35, name: "land" }, marshal("longJump", "land", 2.0)],
    javelin: [{ phase: "rival", off: 5.6, name: "pip" }, { phase: "run", off: 2.2, name: "run" }, { phase: "run", off: 2.85, name: "cross" }, { phase: "flight", off: 0.9, name: "flight" }, marshal("javelin", "stuck", 1.2)],
    hammer: [{ phase: "spin", off: 1.5, name: "spin" }, { phase: "release1", off: 0.1, name: "greed" }, { phase: "release2", off: 0.1, name: "greed2" }, { phase: "release3", off: 0, name: "greed3" }, { phase: "landed", off: 0.4, name: "landed" }, marshal("hammer", "landed", 1.2)],
    swim: [{ phase: "race", off: 7, name: "race" }, { phase: "race", off: 9.1, name: "turn" }, { phase: "race", off: 9.75, name: "stream" }, { phase: "race", off: 17, name: "surge" }],
    poleVault: [{ phase: "name", off: 1, name: "height" }, { phase: "ride", off: 1, name: "bend" }, { phase: "fly", off: 0.75, name: "bar" }, marshal("poleVault", "land", 1.6)],
    highJump: [{ phase: "wait", off: 0.6, name: "claps" }, { phase: "run", off: 2.6, name: "bend" }, { phase: "fly", off: 0.7, name: "arch" }, { phase: "land", off: 1, name: "land" }],
    trampoline: [{ phase: "go", off: 6, name: "air" }, { phase: "go", off: 12.3, name: "bounce" }, { phase: "post", off: 1.2, name: "scores" }],
    clays: [{ phase: "go", off: 4, name: "single" }, { phase: "go", off: 9, name: "pair" }, { phase: "post", off: 1.2, name: "scores" }],
    weightlifting: [{ phase: "name", off: 1, name: "weight" }, { phase: "lift", off: 1.4, name: "pull" }, { phase: "lift", off: 3.1, name: "stand" }, { phase: "won", off: 1, name: "won" }],
    dive: [{ phase: "stand", off: 0.6, name: "board" }, { phase: "air", off: 0.45, name: "air" }, { phase: "under", off: 0.2, name: "entry" }],
    archery: [{ phase: "draw", off: 0.62, name: "draw" }, { phase: "aim", off: 1.4, name: "aim" }, { phase: "hit", off: 0.5, name: "hit" }],
};

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
    if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300));
});
await page.goto(`${base}/?manual=1&bot=1&greed=${opt("greed", "3")}${low ? "&quality=low" : ""}`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 240000 });
await page.evaluate(() => window.__game.audio.unlock());
const adv = (s, render = false) => page.evaluate(([s, r]) => window.__game.advance(s, 1 / 30, r), [s, render]);

async function shot(name) {
    await adv(0.04, true);
    await page.waitForTimeout(120);
    const file = `${out}/${name}.jpg`;
    await page.screenshot({ path: file, type: "jpeg", quality: 90 });
    const overlaps = await page.evaluate(() => {
        // visible HUD/menu blocks that intrude on each other
        const els = Array.from(document.querySelectorAll(".hud > *, .screen > *, .menu, .callout, .lower-third, .scorebug, .prompt, .skip"))
            .filter((e) => {
                // full-frame print overlays (speed/focus lines, flashes) sit under everything by design
                if (e.matches(".speedlines, .showtime-lines, .flash, .vignette")) return false;
                // cards on their way out run on wall-clock timers, which the stepped clock outlasts
                if (e.matches(".out")) return false;
                const r = e.getBoundingClientRect();
                const cs = getComputedStyle(e);
                return r.width > 8 && r.height > 8 && cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05;
            })
            .map((e) => ({ e, r: e.getBoundingClientRect() }));
        const hits = [];
        for (let i = 0; i < els.length; i++)
            for (let j = i + 1; j < els.length; j++) {
                const a = els[i];
                const b = els[j];
                if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
                const ix = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
                const iy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
                if (ix > 6 && iy > 6) hits.push(`${a.e.className || a.e.tagName} x ${b.e.className || b.e.tagName}`);
            }
        return hits.slice(0, 4);
    });
    console.log("shot", file, overlaps.length ? `OVERLAP: ${overlaps.join("; ")}` : "");
}

// ------------------------------------------------------------------ title and menu
if (want("title")) {
    await adv(3.5, true);
    await shot("title");
}
if (want("menu")) {
    await page.keyboard.press("Enter");
    await adv(2.2, true);
    await shot("menu");
}

// ------------------------------------------------------------------ events
const probe = () =>
    page.evaluate(() => {
        const g = window.__game;
        const e = g._event;
        if (!e) return { phase: "none" };
        if (e.offering) return { phase: "retake" };
        if (e.naming) return { phase: "name" };
        if (e._runners || e._riders || e._shooters) return { phase: e._phase };
        if (e._state && e.constructor.name === "Swimming") return { phase: e._state };
        const cands = [e._jump, e._throw, e._spin, e._dive, e._shot, e._vault].filter((x) => x && typeof x === "object");
        const j = cands[0];
        if (!j) return { phase: "none" };
        const mine = j.c ? j.c.isPlayer : !!j.p1;
        // the hammer's release loops are split by greedy turn taken (release1..3)
        return { phase: mine ? (j.phase === "release" && j.extra ? `release${j.extra}` : j.phase) : "rival" };
    });

let outcome = null;
for (const [ev, targets] of Object.entries(EVENTS)) {
    if (!want(ev) && !(ev === "longJump" && want("replay")) && !(ev === "sprint" && want("ceremony"))) continue;
    await page.evaluate((ev) => {
        const g = window.__game;
        g.__outcome = null;
        const field = [g.playerCompetitor(), ...g.makeOpponents(7, 1234)];
        g.runEvent(ev, field).then((o) => (g.__outcome = o ?? "none"));
    }, ev);
    await page.waitForFunction(() => !!window.__game._event, null, { timeout: 60000 });
    const todo = want(ev) ? targets.map((t) => ({ ...t, done: false })) : [];
    let cur = "";
    let inPhase = 0;
    let simT = 0;
    let tap = 0;
    let replayDone = !(ev === "longJump" && want("replay"));
    while (simT < 160 && (todo.some((t) => !t.done) || !replayDone)) {
        if (!replayDone && (await page.evaluate(() => window.__game.replay.playing))) {
            await adv(1.6);
            await shot("replay");
            replayDone = true;
            await page.keyboard.press("Space");
            continue;
        }
        const st = await probe();
        if (st.phase !== cur) {
            cur = st.phase;
            inPhase = 0;
        }
        for (const t of todo) {
            if (!t.done && t.phase === cur && inPhase >= t.off) {
                t.done = true;
                if (t.setup) await page.evaluate(t.setup, t.arg);
                await shot(`${ev}-${t.name}`);
            }
        }
        if (cur === "none" || cur === "wait" || cur === "pre" || cur === "retake" || cur === "done") {
            const k = tap++ % 2 ? "Space" : "Enter";
            await page.keyboard.down(k);
            await adv(0.05);
            await page.keyboard.up(k);
        }
        // the PiP inset is cut from rendered frames: render while a rival shot is still to come
        await adv(0.1, cur === "rival" && todo.some((t) => !t.done && t.phase === "rival"));
        simT += 0.1;
        inPhase += 0.1;
    }
    const missing = todo.filter((t) => !t.done).map((t) => t.name);
    if (missing.length) console.log(ev, "MISSED", missing.join(","), "last phase", cur);
    if (ev === "sprint" && want("ceremony")) {
        // run on to the result, then the ceremony for this outcome
        for (let i = 0; i < 400 && !(await page.evaluate(() => window.__game.__outcome)); i++) {
            await page.keyboard.down("Space");
            await adv(0.05);
            await page.keyboard.up("Space");
            await adv(0.3);
        }
        outcome = true;
    }
    await page.evaluate(() => window.__game.endEvent());
}

if (want("ceremony")) {
    await page.evaluate(() => {
        const g = window.__game;
        const o = g.__outcome && g.__outcome !== "none" ? g.__outcome : null;
        const field = [g.playerCompetitor(), ...g.makeOpponents(2, 77)];
        const rows = o ? o.rows : field.map((c, i) => ({ competitor: c, value: 10 + i, display: "", rank: i + 1 }));
        window.__cer = false;
        g.runCeremony({ eventId: "sprint", rows, newRecord: false, personalBest: false, stats: {} }).then(() => (window.__cer = true));
    });
    const at = [
        [5.4, "ceremony-gold"],
        [10.5, "ceremony-anthem"],
        [15.5, "ceremony-confetti"],
    ];
    let t = 0;
    for (const [s, name] of at) {
        while (t < s) {
            await adv(0.1);
            await page.waitForTimeout(18);
            t += 0.1;
        }
        await shot(name);
    }
}

console.log(errors.length ? `PAGE ERRORS (${errors.length}):\n  ${errors.slice(0, 8).join("\n  ")}` : "no page errors");
await browser.close();
