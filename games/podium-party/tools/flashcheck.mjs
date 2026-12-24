// Flashing lights: the brightest moments in the game, frame by frame at 30 a second, counted the way
// WCAG 2.3.1 counts them. A flash is a pair of opposing changes in relative luminance of a tenth or
// more where the darker side is under 0.8 (or a pair of changes to or from saturated red). Three or
// more of them in any second, over a quarter of any 10 degree view (a third of the screen each way),
// fails. This is our own measurement, not a certificate: a Harding test needs their equipment.
//   node tools/flashcheck.mjs [--only showtime] [--reduced]
import { launch, open, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const reduced = args.includes("--reduced");
const FPS = 30;
const [GW, GH] = [48, 30];
const { check, done } = scorer();
const browser = await launch();

const inEvent = async (g, id, seconds) => {
    await g.page.evaluate((id) => { const w = window.__game; void w.runEvent(id, [w.playerCompetitor(), ...w.makeOpponents(7, 3)], { time: "night" }); }, id);
    await g.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
    await g.until(() => window.__game._event?._phase === "race" || window.__game._event?.time > 14, { seconds: 60 });
    await g.step(seconds);
};
/** What is measured: set the scene, then `go` in the page, then this many seconds of it. */
const SCENES = {
    showtime: { set: (g) => inEvent(g, "sprint", 2), go: () => { const h = window.__game.hype; h._seats[0].value = 5; h.trigger(0); }, seconds: 3 },
    "the stripe waiting": { set: (g) => inEvent(g, "sprint", 2), go: () => window.__game.hype.add(5), seconds: 2 },
    "camera flashes": { set: (g) => inEvent(g, "sprint", 2), go: () => window.__game.cameraFlashes(80, 2.5), seconds: 2.5 },
    "the gun and a record": { set: (g) => inEvent(g, "sprint", 1), go: () => { const w = window.__game; w.impact("heavy", { flash: true }); w.hud.banner("NEW RECORD", { sub: "9.51" }); w.stadium.crowd.cardStunt({ kind: "record" }, 6); }, seconds: 2 },
    "a run of perfect hits": { set: (g) => inEvent(g, "sprint", 1), go: () => { for (let i = 0; i < 8; i++) window.__game.fx.later(i * 0.25, () => { window.__game.impact("heavy", { flash: true, stop: false }); }); }, seconds: 2.4 },
    fireworks: { set: async (g) => { await g.page.evaluate(() => { const w = window.__game; w.setSessionTime("night"); w.ui.show(null); w.setAttractMode("orbit"); }); await g.step(2); }, go: () => { const w = window.__game; const c = w.cam.position.clone(); const d = w.cam.target.subtract(c).normalize(); c.addInPlace(d.scale(70)); c.y += 22; w.fx.fireworks(c, 12, 60); }, seconds: 5 },
    podium: { set: async (g) => { await g.page.evaluate(() => { const w = window.__game; w.setSessionTime("night"); const f = [w.playerCompetitor(), ...w.makeOpponents(7, 3)]; const rows = f.map((c, i) => ({ competitor: c, value: 9.5 + i / 10, display: String(9.5 + i / 10), rank: i + 1 })); void w.runCeremony({ eventId: "sprint", rows, playerRow: rows[0], newRecord: true, personalBest: true, stats: {} }); }); await g.until(() => !!window.__game._ceremony, { seconds: 10 }); await g.step(5); }, go: () => {}, seconds: 8 },
};

const eye = await (await browser.newContext()).newPage();
await eye.setContent("<canvas></canvas>");
/** A frame as a grid of [luminance, redness], each cell the average of what is in it. */
const read = (b64) => eye.evaluate(async ([b64, GW, GH]) => {
    const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
    const c = document.querySelector("canvas");
    c.width = GW * 8;
    c.height = GH * 8;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const lin = (window.lin ??= Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4)));
    const out = [];
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
        let [r, g, b] = [0, 0, 0];
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
            const i = ((gy * 8 + y) * c.width + gx * 8 + x) * 4;
            r += lin[d[i]];
            g += lin[d[i + 1]];
            b += lin[d[i + 2]];
        }
        r /= 64;
        g /= 64;
        b /= 64;
        out.push([0.2126 * r + 0.7152 * g + 0.0722 * b, r + g + b > 0.02 && r / (r + g + b) >= 0.8 ? Math.max(0, r - g - b) * 320 : 0]);
    }
    return out;
}, [b64, GW, GH]);

/** When each cell finishes a change of at least `step`: turning points, small wobbles ignored. */
function changes(series, step, darkest) {
    const at = [];
    let from = series[0];
    let far = series[0];
    let dir = 0;
    series.forEach((v, i) => {
        if (dir >= 0 ? v > far : v < far) far = v;
        if (dir === 0) {
            if (Math.abs(v - from) >= step && Math.min(v, from) < darkest) [dir, far] = [Math.sign(v - from), v], at.push(i);
        } else if (Math.abs(v - far) >= step && Math.sign(v - far) !== dir && Math.min(v, far) < darkest) {
            dir = -dir;
            far = v;
            at.push(i);
        }
    });
    return at;
}
/** The most flashes in any one second that cover a quarter of any third-of-the-screen window. */
function worst(frames) {
    let most = 0;
    const cells = GW * GH;
    const all = [[0, 0.1, 0.8], [1, 20, Infinity]].map(([k, step, dark]) => Array.from({ length: cells }, (_, c) => changes(frames.map((f) => f[c][k]), step, dark)));
    const [ww, wh] = [GW / 3, GH / 3];
    for (const kind of all) for (let s = 0; s + FPS <= Math.max(FPS, frames.length); s += 3) {
        const n = kind.map((at) => Math.floor(at.filter((i) => i >= s && i < s + FPS).length / 2));
        for (let y = 0; y + wh <= GH; y += 5) for (let x = 0; x + ww <= GW; x += 4) {
            const inside = [];
            for (let j = 0; j < wh; j++) for (let i = 0; i < ww; i++) inside.push(n[(y + j) * GW + x + i]);
            inside.sort((a, b) => b - a);
            most = Math.max(most, inside[Math.floor(inside.length / 4)]);
        }
    }
    return most;
}

// the counter itself, on pictures whose answer is known
{
    const blink = (hz) => Array.from({ length: 60 }, (_, i) => Array.from({ length: GW * GH }, () => [Math.floor((i / FPS) * hz * 2) % 2 ? 0.7 : 0.1, 0]));
    const small = blink(10).map((f) => f.map((c, i) => (i % GW < 5 && i < GW * 5 ? c : [0.1, 0])));
    check(worst(blink(2)) <= 2 && worst(blink(6)) >= 5 && worst(small) === 0, `the counter counts: 2 Hz is ${worst(blink(2))}, 6 Hz is ${worst(blink(6))}, 10 Hz in a corner is ${worst(small)}`);
}

for (const [name, s] of Object.entries(SCENES)) {
    if (only && !only.includes(name)) continue;
    const g = await open({ browser, viewport: { width: 640, height: 400 }, query: "manual=1&bot=1" });
    if (reduced) await g.page.evaluate(() => { const w = window.__game; w.save.data.settings.flashes = false; w.applySettings(); });
    await s.set(g);
    await g.page.evaluate(() => {
        // the page's own animations, stepped with the game
        const seen = new Map();
        window.__tick = (ms) => {
            for (const a of document.getAnimations()) {
                const t = seen.has(a) ? seen.get(a) + ms : 0;
                seen.set(a, t);
                a.pause();
                a.currentTime = t;
            }
        };
    });
    await g.page.evaluate(s.go);
    const frames = [];
    for (let i = 0; i < s.seconds * FPS; i++) {
        await g.page.evaluate(async (dt) => { await window.__game.advance(dt, dt, true); window.__tick(dt * 1000); }, 1 / FPS);
        frames.push(await read((await g.page.screenshot({ type: "jpeg", quality: 80 })).toString("base64")));
    }
    const n = worst(frames);
    check(n < 3, `${name}${reduced ? ", reduced" : ""}: at most ${n} a second`);
    await g.context.close();
}
await done(browser);
