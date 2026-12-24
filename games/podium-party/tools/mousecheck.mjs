// Every screen with a mouse alone: real pointer moves and clicks at real places on the screen, not
// one key. A new name typed on the letters, a volume dragged, a key changed, a Games begun and left.
//   node tools/mousecheck.mjs
import { open, scorer, settled } from "./lib/harness.mjs";

const { check, done } = scorer();
const g = await open({ query: "manual=1&notes=1&quality=low", viewport: { width: 1280, height: 800 } });
const { page } = g;
await page.evaluate(() => addEventListener("keydown", () => (window.__keys = (window.__keys ?? 0) + 1), true));
/** Where a control is, and whether a click there would reach it. */
const spot = (re, sel = "button, [role=button], a, input, [data-nav]") => page.evaluate(([src, flags, sel]) => {
    const r = new RegExp(src, flags);
    const all = [...document.querySelectorAll(sel)].filter((e) => !e.closest(".leaving, [hidden]") && !e.disabled && e.checkVisibility() && r.test((e.getAttribute("aria-label") ?? e.textContent).replace(/\s+/g, " ").trim()));
    for (const el of all) {
        el.scrollIntoView({ block: "nearest" });
        const b = el.getBoundingClientRect();
        const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
        const top = document.elementFromPoint(x, y);
        if (top && (el === top || el.contains(top) || top.contains(el))) return { x, y, w: b.width, h: b.height, left: b.left };
    }
    return all.length ? "covered" : null;
}, [re.source, re.flags, sel]);
const click = async (re, sel) => {
    await settled(page);
    const s = await spot(re, sel);
    if (!s || s === "covered") {
        check(false, `clicking ${re}: ${s ?? "not on screen"} (${(await g.text()).slice(0, 100)})`);
        return false;
    }
    await page.mouse.move(s.x, s.y, { steps: 3 });
    await g.step(0.05);
    await page.mouse.down();
    await g.step(0.05);
    await page.mouse.up();
    await g.step(0.3);
    await page.waitForFunction(() => !document.querySelector(".wipe.on"), null, { timeout: 20000 });
    await g.step(0.2);
    return true;
};
const has = async (re) => re.test(await g.text());

check(await has(/Before the gates open/i), "the note about flashing lights is up at the first launch");
await click(/^Leave them on$/);
check(!(await has(/Before the gates open/i)), "and closes with a click");
await click(/start/i);
check(await has(/quick play/i), "a click on the title opens the menu");

await click(/^My athlete/i);
await click(/^Athlete name|Player One/i);
for (let i = 0; i < 12 && (await page.evaluate(() => document.querySelector("input.name-input").value)); i++) await click(/^Rub out$/, ".typewriter button");
for (const l of "MO") await click(new RegExp(`^${l}$`, "i"), ".typewriter button");
await click(/^That.s the one$/);
const name = await page.evaluate(() => window.__game.save.data.athlete?.name ?? window.__game.playerCompetitor().name);
check(/^mo$/i.test(name), `renamed with the mouse: "${name}"`);
await click(/^Done$/i);

await click(/^Settings/i);
for (const tab of ["Display", "Audio", "Controls", "Accessibility", "Game"]) {
    await click(new RegExp(`^${tab}$`));
    check(await page.evaluate((t) => [...document.querySelectorAll('[role="tab"]')].some((e) => e.getAttribute("aria-selected") === "true" && e.textContent.trim() === t), tab), `${tab} opens`);
}
await click(/^Audio$/);
const before = await page.evaluate(() => ({ ...window.__game.save.data.settings }));
const bar = await page.evaluate(() => { const e = [...document.querySelectorAll("input[type=range], [role=slider]")].find((x) => x.checkVisibility()); const b = e?.getBoundingClientRect(); return b && { x: b.left, y: b.top + b.height / 2, w: b.width }; });
await page.mouse.move(bar.x + bar.w * 0.8, bar.y);
await page.mouse.down();
await page.mouse.move(bar.x + bar.w * 0.3, bar.y, { steps: 6 });
await page.mouse.up();
await g.step(0.2);
const after = await page.evaluate(() => ({ ...window.__game.save.data.settings }));
const moved = Object.keys(after).filter((k) => typeof after[k] === "number" && after[k] !== before[k]);
check(moved.length === 1 && after[moved[0]] > 0.15 && after[moved[0]] < 0.45, `a volume dragged with the mouse: ${moved.map((k) => `${k} ${before[k]} to ${after[k]}`).join()}`);
await click(/^Back$/i);

await click(/^Quick play/i);
await click(/^Night$/i);
await click(/^Hard$/i);
await click(/100m Dash/i);
await page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
await g.step(0.6);
await click(/^Step up/i);
await g.step(1);
await click(/pause/i);
check(await has(/resume/i), "the pause button pauses");
await click(/^Quit event$/);
await g.step(1);
check(await page.evaluate(() => !window.__game._event), "and an event can be left");
await click(/^Back$/i);
await click(/^Summer Games/i);
await click(/^Begin the Games/i);
check(await has(/Event 1 of/i), "a Summer Games begins");
await click(/^Leave the Games/i);
await click(/^Save and leave$/);
check(await has(/Resume the Games/i), "and can be saved and left");
check(!(await page.evaluate(() => window.__keys)), "and not one key was pressed");
check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await done(g.browser);
