// Every screen with a pad alone: can the focus reach each control, does each control answer, and do
// the prompts name the pad's buttons rather than a keyboard's keys?
//   node tools/padcheck.mjs
import { fakePads, open, padDriver, scorer } from "./lib/harness.mjs";

const { check, done } = scorer();
const g = await open({ query: "manual=1&quality=low", init: fakePads });
const { page } = g;
const pad = padDriver(g);
const title = () => page.evaluate(() => document.querySelector(".press-start")?.innerText ?? "");

await pad.plug(0);
await g.step(0.3);
await pad.tap("DOWN");
await g.step(0.3);
check(/press\s*a\b/i.test((await title()).replace(/\s+/g, " ")) && !/space/i.test(await title()), `the title names the pad's button once a pad is touched ("${(await title()).trim()}")`);
await pad.tap("A");
await g.step(0.5);
check(/summer games/i.test(await g.text()), "A on the title opens the main menu");

/** Every visible control, and which of them the D-pad can get to from where the focus starts. */
const reach = () => page.evaluate(() => {
    const ui = window.__game.ui;
    const root = [...document.querySelectorAll("#ui > .screen:not(.leaving)")].pop();
    const seen = (e) => e.offsetParent !== null && !e.closest("[inert]") && getComputedStyle(e).visibility !== "hidden";
    const all = [...root.querySelectorAll("button, input, select, textarea, [data-nav], [role=button]")].filter((e) => seen(e) && !e.disabled);
    const start = ui.focused;
    const got = new Set([start]);
    const queue = [start];
    while (queue.length) {
        const from = queue.shift();
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            ui.setFocus(from, false);
            ui.move(dx, dy);
            if (ui.focused && !got.has(ui.focused)) {
                got.add(ui.focused);
                queue.push(ui.focused);
            }
        }
    }
    ui.setFocus(start, false);
    const name = (e) => e.getAttribute("aria-label") ?? e.title ?? e.textContent.trim().slice(0, 30);
    return { total: all.length, missing: all.filter((e) => !got.has(e)).map((e) => name(e) || e.outerHTML.slice(0, 60)) };
});
const screens = await page.evaluate(() => Object.keys(window.__screens));
for (const s of ["mainMenu", "athleteEditor", "eventSelect", "championshipStart", "records", "howToPlay", "settings"].filter((x) => screens.includes(x))) {
    await page.evaluate((s) => window.__screens[s](window.__game), s);
    await g.step(0.4);
    const r = await reach();
    check(r.missing.length === 0, `${s}: the D-pad reaches ${r.total - r.missing.length} of ${r.total} controls${r.missing.length ? ` (not: ${r.missing.slice(0, 5).join(", ")})` : ""}`);
}
const sticks = await page.evaluate(async () => {
    window.__screens.eventSelect(window.__game);
    await window.__game.advance(0.4, 1 / 30, false);
    return window.__game.ui.focused.textContent;
});
await pad.axis(0, 0.95);
await g.step(0.1);
await pad.axis(0, 0);
await g.step(0.1);
check((await page.evaluate(() => window.__game.ui.focused.textContent)) !== sticks, "the stick moves the focus sideways");

// pulling the plug in the middle of an event
await page.evaluate(() => { const g = window.__game; g.runEvent("sprint", [g.playerCompetitor(), ...g.makeOpponents(7, 3)]); });
await page.waitForFunction(() => !!window.__game._event);
await g.step(1);
await pad.tap("X");
await g.step(1);
await pad.unplug(0);
await g.step(0.3);
check(/controller|pad|unplugged|disconnected/i.test(await g.text()), "unplugging the pad pauses the event and says why");
check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await done(g.browser);
