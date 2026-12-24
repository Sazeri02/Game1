// Every gauge in the game as a person with full colour sight, red-green blindness, and no colour at
// all sees it (Chrome's own vision models), one row each: nothing may be told by colour alone.
//   node tools/eyeshots.mjs [--only lean,air] [--out dir]
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { launch, open } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const only = opt("only", null)?.split(",");
const out = resolve(opt("out", "tools/out/eyes"));
mkdirSync(out, { recursive: true });
/** name: [event, what has to be on screen, seconds later] */
const GAUGES = {
    coil: ["sprint", ".st-gauge", 0.8],
    lean: ["sprint", ".stride .st-lean .sweet", 1.6],
    beat: ["hurdles", ".stride .zone.perfect", 4],
    board: ["longJump", ".st-gauge .sweet", 2.5],
    angle: ["longJump", ".gauge", 0.1],
    air: ["javelin", ".aero.live", 0.4],
    turns: ["hammer", ".ring-meter", 1.5],
    bend: ["poleVault", ".st-gauge .sweet", 1],
    breath: ["swim", ".oxygen", 1.2],
    entry: ["dive", ".ring-meter, .gauge, .st-gauge", 0.6],
    draw: ["archery", ".hud .prompt", 6],
};
const browser = await launch();
for (const [name, [id, sel, later]] of Object.entries(GAUGES)) {
    if (only && !only.includes(name)) continue;
    const g = await open({ browser, viewport: { width: 1280, height: 800 }, query: "manual=1&bot=1&quality=low" });
    await g.page.evaluate((id) => { const w = window.__game; void w.runEvent(id, [w.playerCompetitor(), ...w.makeOpponents(7, 3)]); }, id);
    await g.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
    let found = false;
    for (let i = 0; i < 900 && !found; i++) {
        await g.step(0.1);
        if (i % 20 === 5) await g.page.evaluate(() => document.querySelector(".intro-card .bar.primary")?.click());
        found = await g.page.evaluate((sel) => [...document.querySelectorAll(sel)].some((e) => e.checkVisibility()), sel);
    }
    if (later) await g.step(later);
    await g.step(1 / 30, true);
    const cdp = await g.context.newCDPSession(g.page);
    for (const type of ["none", "deuteranopia", "protanopia", "achromatopsia"]) {
        await cdp.send("Emulation.setEmulatedVisionDeficiency", { type });
        await g.page.screenshot({ path: `${out}/${name}-${type}.png` });
    }
    console.log(name, found ? "" : `: nothing matched ${sel}`, g.errors[0] ?? "");
    await g.context.close();
}
await browser.close();
