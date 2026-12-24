// Four players without their colours: photographs a race, the pool, the relay, a field event, the
// Half-time Show and the boards with four of them playing, in colour and in greyscale, for a person
// to look at and say who is who.
//   node tools/greyshots.mjs [--sizes 1280x800,1920x1080] [--only sprint,swim] [--out folder]
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { launch, open } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const sizes = opt("sizes", "1280x800,1920x1080").split(",").map((s) => s.split("x").map(Number));
const only = opt("only", "")?.split(",").filter(Boolean);
const out = resolve(opt("out", "tools/out/grey"));
mkdirSync(out, { recursive: true });

/** What to photograph: seconds after the start, or a test to wait for. */
const SHOTS = {
    sprint: [["race", (e) => e._phase === "race" && e._raceTime > 3.2]],
    hurdles: [["race", (e) => e._phase === "race" && e._raceTime > 4.2]],
    swim: [["race", () => window.__game.replay.recording && window.__game.replay.time > 9]],
    relay: [["race", (e) => e._phase === "race" && e._raceTime > 6]],
    longJump: [["wait", () => window.__game.replay.recording && window.__game.replay.time > 1.2]],
    halfTime: [["dash", (e) => e._round?.id === "mascotDash" && window.__game.replay.recording && window.__game.replay.time > 2.5], ["tug", (e) => e._round?.id === "tugOfWar" && window.__game.replay.recording && window.__game.replay.time > 5], ["sack", (e) => e._round?.id === "sackRace" && window.__game.replay.recording && window.__game.replay.time > 4]],
};

const browser = await launch();
const errors = [];
for (const [width, height] of sizes) {
    const it = await open({ query: "manual=1&bot=4&quality=low", viewport: { width, height }, browser });
    const { page, until, step } = it;
    const shoot = async (name) => {
        // (a few pictures first: what has not been drawn for a while takes one to catch up)
        for (let i = 0; i < 4; i++) await step(0.02, true);
        await page.waitForTimeout(350);
        for (const grey of [false, true]) {
            await page.evaluate((on) => (document.documentElement.style.filter = on ? "grayscale(1)" : ""), grey);
            await page.screenshot({ path: resolve(out, `${name}-${width}${grey ? "-grey" : ""}.png`) });
        }
        await page.evaluate(() => (document.documentElement.style.filter = ""));
        console.log(`${name} ${width}×${height}`);
    };
    for (const [id, shots] of Object.entries(SHOTS)) {
        if (only.length && !only.includes(id)) continue;
        await page.evaluate((id) => {
            const g = window.__game;
            g.brisk = "all";
            g.input.seat(["keysLeft", "keysRight", "pad0", "pad1"]);
            g.players = 4;
            window.__out = null;
            const board = (o) => { window.__out = o; if (o && id !== "halfTime") window.__screens.results(g, o, { onContinue() {}, onRetry() {} }); };
            void (id === "halfTime" ? g.runShow({ luck: 1976 }) : g.runEvent(id, g.makeField(), { luck: 1976 })).then(board);
        }, id);
        await until(() => !!window.__game._event, { seconds: 30 });
        for (const [name, when] of shots) {
            const met = await until(new Function(`const e = window.__game._event; return !!e && (${when})(e);`), { seconds: 260, each: 0.1 });
            if (met) await shoot(`${id}-${name}`);
            else (console.log(`${id}: never got to ${name}`), (process.exitCode = 1));
        }
        if (id === "sprint" || id === "relay") {
            await until(() => !!window.__out, { seconds: 200, each: 0.5 });
            await step(1.5);
            await shoot(`${id}-results`);
        }
        await page.evaluate(() => { void window.__game.quitEvent(); });
        await until(() => !window.__game._event && !window.__game.ui.wiping, { seconds: 30 });
        await page.waitForTimeout(500);
    }
    errors.push(...it.errors);
    await it.context.close();
}
if (errors.length) (console.log(errors.slice(0, 3)), (process.exitCode = 1));
await browser.close();
