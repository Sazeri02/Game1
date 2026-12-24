// Every accessibility option, before and after, side by side: for looking at, and kept with the
// milestone as evidence that each one does something you can see.
//   node tools/accessshots.mjs [--only contrast,text] [--out dir]
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fakePads, launch, open } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const only = opt("only", null)?.split(",");
const out = resolve(opt("out", "tools/out/access"));
mkdirSync(out, { recursive: true });

const race = async (g, seconds = 1.5, bot = true) => {
    await g.page.evaluate(([bot]) => { const w = window.__game; w.input.bot = bot; void w.runEvent("sprint", [w.playerCompetitor(), ...w.makeOpponents(7, 3)]); }, [bot]);
    await g.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
    await g.step(0.4);
    await g.page.evaluate(() => document.querySelector(".intro-card .bar.primary")?.click());
    await g.until(() => window.__game._event?._phase === "race", { seconds: 60 });
    await g.step(seconds);
};
const results = (g) => g.page.evaluate(() => {
    const w = window.__game;
    const rows = [w.playerCompetitor(), ...w.makeOpponents(7, 3)].map((c, i) => ({ competitor: c, value: 9.7 + i / 20, display: (9.7 + i / 20).toFixed(2), rank: i + 1, ...(i === 0 && (w.save.data.settings.timing || w.save.data.settings.speed < 1) ? { assist: [w.save.data.settings.timing ? "Kinder timing" : "", w.save.data.settings.speed < 1 ? "Slower time" : ""].filter(Boolean).join(", ") } : {}) }));
    window.__screens.results(w, { eventId: "sprint", rows, playerRow: rows[0], newRecord: false, personalBest: false, stats: {} }, { onContinue: () => {} });
});
/** name: [the option, what to look at]. The same moment is photographed with it off and with it on. */
const OPTIONS = {
    timing: [{ timing: 3 }, (g) => race(g, 2)],
    "timing-on-results": [{ timing: 3 }, results],
    taps: [{ taps: true }, async (g) => { await race(g, 0, false); }, { set: true }],
    speed: [{ speed: 0.55 }, (g) => race(g, 4)],
    flashes: [{ flashes: false }, async (g) => { await race(g, 2); await g.page.evaluate(() => { const h = window.__game.hype; h._seats[0].value = 5; h.trigger(0); }); await g.step(0.4); }],
    motion: [{ motion: false }, async (g) => { await race(g, 5); await g.page.evaluate(() => window.__game.impact("heavy", { stop: false })); await g.step(0.07); }],
    text: [{ textSize: 1.3 }, (g) => g.page.evaluate(() => window.__screens.mainMenu(window.__game))],
    "text-in-play": [{ textSize: 1.3 }, (g) => race(g, 3)],
    contrast: [{ contrast: true }, (g) => race(g, 3)],
    "contrast-menu": [{ contrast: true }, (g) => g.page.evaluate(() => window.__screens.eventSelect(window.__game))],
    "sounds-in-words": [{ soundCues: true }, (g) => race(g, 0.3)],
};
const browser = await launch();
for (const [name, [settings, run, extra]] of Object.entries(OPTIONS)) {
    if (only && !only.includes(name)) continue;
    for (const on of [false, true]) {
        const g = await open({ browser, viewport: { width: 1280, height: 800 }, query: "manual=1", init: fakePads });
        // the same field, the same luck
        await g.page.evaluate(() => { let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); });
        if (on) await g.page.evaluate((s) => { const w = window.__game; Object.assign(w.save.data.settings, s); w.applySettings(); }, settings);
        if (extra?.set) {
            // the "set" prompt, before the gun
            await g.page.evaluate(() => { const w = window.__game; void w.runEvent("sprint", [w.playerCompetitor(), ...w.makeOpponents(7, 3)]); });
            await g.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
            await g.step(0.4);
            await g.page.evaluate(() => document.querySelector(".intro-card .bar.primary")?.click());
            await g.until(() => window.__game._event?._phase === "set", { seconds: 60 });
            await g.step(0.4);
        } else await run(g);
        await g.page.waitForTimeout(700);
        await g.step(1 / 30, true);
        await g.page.screenshot({ path: `${out}/${name}-${on ? "2-on" : "1-off"}.png` });
        if (g.errors.length) console.log(`${name}: ${g.errors[0]}`);
        await g.context.close();
    }
    console.log(name);
}
await browser.close();
