// The buttons as each device prints them: the title, the card before an event and the prompt during
// it, for a keyboard, Xbox, PlayStation, Switch and Deck pads. Checks what is drawn, and photographs it.
//   node tools/glyphshots.mjs [--out dir] [--size 1280x800]
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fakePads, launch, open, padDriver, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const out = resolve(opt("out", "tools/out/glyphs"));
const [width, height] = opt("size", "1280x800").split("x").map(Number);
mkdirSync(out, { recursive: true });
const DEVICES = {
    keyboard: null,
    xbox: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",
    playstation: "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)",
    switch: "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)",
    deck: "Steam Deck Controller (STANDARD GAMEPAD Vendor: 28de Product: 1205)",
};
const { check, done } = scorer();
const browser = await launch();
const said = {};
for (const [name, id] of Object.entries(DEVICES)) {
    const g = await open({ browser, viewport: { width, height }, query: "manual=1", init: fakePads });
    const pad = padDriver(g);
    const snap = async (where) => { await g.step(1 / 30, true); await g.page.screenshot({ path: `${out}/${name}-${where}.png` }); };
    if (id) {
        await pad.plug(0, id);
        // any press says whose hands these are; this one does nothing on the title
        await pad.tap("LEFT");
    }
    await g.step(0.3);
    await snap("1-title");
    await g.page.evaluate(() => { const w = window.__game; void w.runEvent("sprint", [w.playerCompetitor(), ...w.makeOpponents(7, 3)]); });
    await g.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
    await g.page.waitForFunction(() => !document.querySelector(".wipe.on"), null, { timeout: 20000 });
    await g.step(1);
    await snap("2-card");
    await g.page.evaluate(() => document.querySelector(".intro-card .bar.primary")?.click());
    await g.until(() => window.__game._event?._phase === "set", { seconds: 60 });
    await g.step(0.4);
    await snap("3-set");
    said[name] = await g.page.evaluate(() => [...document.querySelectorAll(".prompt .keycap")].map((e) => ({ pad: e.classList.contains("pad"), says: e.getAttribute("aria-label") || e.textContent.trim() })));
    check(said[name].length > 0 && said[name].every((c) => c.pad === !!id), `${name}: ${said[name].map((c) => c.says).join(", ")}`);
    await g.context.close();
}
const action = Object.fromEntries(Object.entries(said).map(([k, v]) => [k, v.at(-1)?.says]));
check(new Set([action.keyboard, action.xbox, action.playstation, action.switch]).size === 4, `the action button is ${JSON.stringify(action)}`);
// Steam on a Deck: its own controls come in looking like an Xbox pad, until there is a second pad to tell them from
{
    const g = await open({ browser, viewport: { width: 1280, height: 800 }, query: "manual=1&steam=deck", init: fakePads });
    const pad = padDriver(g);
    const shoulder = () => g.page.evaluate(() => { window.__screens.settings(window.__game); document.querySelector("[role=tab][data-page=controls]").click(); return [...document.querySelectorAll(".set-body .pad")].map((e) => e.getAttribute("aria-label") || e.textContent.trim()); });
    await pad.plug(0, "Xbox 360 Controller (XInput STANDARD GAMEPAD)");
    await pad.tap("LEFT");
    const own = await shoulder();
    check(own.some((n) => /^[LR][1-3]$/.test(n)) && !own.some((n) => /^([LR][BT]|LS|RS)$/.test(n)), `on a Deck, its own controls: ${[...new Set(own)].join(" ")}`);
    await g.step(0.2, true);
    await g.page.screenshot({ path: `${out}/deck-controls.png` });
    await pad.plug(1, "Xbox 360 Controller (XInput STANDARD GAMEPAD)");
    await pad.tap("LEFT", 1);
    const other = await shoulder();
    check(other.some((n) => /^([LR][BT]|LS|RS)$/.test(n)), `with an Xbox pad plugged in as well: ${[...new Set(other)].join(" ")}`);
    await g.context.close();
}
// a French keyboard has Z where the American one has W: the names printed are the ones on the keys
{
    const g = await open({
        browser,
        viewport: { width, height },
        query: "manual=1",
        init: () => {
            const map = new Map([["KeyA", "q"], ["KeyW", "z"], ["KeyQ", "a"], ["KeyS", "s"], ["KeyD", "d"]]);
            Object.defineProperty(navigator, "keyboard", { value: { getLayoutMap: async () => map }, configurable: true });
        },
    });
    await g.page.evaluate(() => window.__screens.settings(window.__game));
    await g.page.evaluate(() => document.querySelector("[role=tab][data-page=controls]").click());
    await g.step(0.2);
    const caps = await g.page.evaluate(() => [...document.querySelectorAll(".set-body button, .set-body .keycap")].map((e) => e.textContent.trim()));
    check(caps.includes("Z") && caps.includes("Q") && !caps.includes("W"), `a French keyboard: ${[...new Set(caps)].filter((c) => c.length < 3).join(" ")}`);
    await g.page.screenshot({ path: `${out}/french-controls.png` });
    await g.context.close();
}
await done(browser);
