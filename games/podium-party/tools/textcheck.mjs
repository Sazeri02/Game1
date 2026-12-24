// No text smaller than 12 px on a Steam Deck (1280 x 800), and nothing printed over anything else on
// the broadcast at any of the sizes people play at: every menu, and every event from the intro card
// to the results, looked at once a second while the bot plays it.
//   node tools/textcheck.mjs [--min 12] [--size 1280x800] [--events sprint,archery] [--menus]
import { SCENES } from "./uishots.mjs";
import { fakePads, launch, open, padDriver, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const min = Number(opt("min", 12));
const [width, height] = opt("size", "1280x800").split("x").map(Number);
const { check, done } = scorer();
const browser = await launch();
const small = new Map();
let looked = 0;
let pieces = 0;

/** Every word on screen that is printed smaller than it should be, with its size as the eye gets it. */
const scan = (page) => page.evaluate((min) => {
    const found = [];
    let n = 0;
    const scaleOf = (el) => {
        let k = 1;
        for (let e = el; e instanceof HTMLElement; e = e.parentElement) {
            const s = getComputedStyle(e);
            if (s.transform !== "none") {
                const m = new DOMMatrix(s.transform);
                k *= Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
            }
            if (s.scale !== "none") k *= Number(s.scale.split(" ")[0]);
        }
        return k;
    };
    const walker = document.createTreeWalker(document.getElementById("ui"), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const t = walker.currentNode;
        const text = t.textContent.trim();
        const el = t.parentElement;
        if (!text || !el || el.closest(".leaving, .out, [hidden], [aria-hidden=true]") || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
        n++;
        const size = el instanceof SVGElement ? parseFloat(getComputedStyle(el).fontSize) * Math.abs(el.getScreenCTM()?.a ?? 1) : parseFloat(getComputedStyle(el).fontSize) * scaleOf(el);
        if (size < min - 0.05) found.push([`${el.tagName.toLowerCase()}.${[...el.classList].join(".") || [...(el.parentElement?.classList ?? [])].join(".")}`, Math.round(size * 10) / 10, text.slice(0, 30)]);
    }
    return { n, found };
}, min);
/** The broadcast's lasting pieces, any two of which are printed over each other at each window size. */
const SIZES = [[1280, 800], [1280, 720], [1920, 1080], [2560, 1080], [3840, 2160]];
const PARTS = ".hud-badge, .hud-clock, .hud-hype, .caption, .prompt, .stride, .racepos, .leaderboard, .gauge, .ring-meter, .aero, .oxygen, .sounds, .lower-third, .warm-chip, .skip, .toast, .meter, .cutaway, .pole-gauge, .dive-card, .arch-panel";
const clash = (page) => page.evaluate((PARTS) => {
    const parts = [...document.querySelectorAll(PARTS)].filter((e) => !e.closest(".out, .leaving, .replaying") && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && Number(getComputedStyle(e).opacity) > 0.3);
    const found = [];
    const nameOf = (e) => `.${[...e.classList].join(".")}`;
    parts.forEach((a, i) => {
        for (const b of parts.slice(i + 1)) {
            if (a.contains(b) || b.contains(a)) continue;
            const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
            const w = Math.min(p.right, q.right) - Math.max(p.left, q.left);
            const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
            // (slanted boxes are measured by their corners, so a sliver does not count)
            const slack = innerHeight * 0.012;
            if (w > slack && h > slack) found.push([[nameOf(a), nameOf(b)].sort().join(" and "), Math.round(w), Math.round(h)]);
        }
    });
    for (const a of parts) {
        const r = a.getBoundingClientRect();
        if (r.width && (r.left < -6 || r.right > innerWidth + 6 || r.top < -6 || r.bottom > innerHeight + 6) && !a.matches(".toast")) found.push([`${nameOf(a)} and the edge of the screen`, Math.round(r.left), Math.round(r.right)]);
    }
    return { n: parts.length, found };
}, PARTS);
const clashes = new Map();
/** The checker, on a page whose answer is known: two pieces printed over each other, and one that is not. */
{
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage();
    await p.setContent('<div style="position:fixed;inset:0"><p class="prompt" style="position:absolute;margin:0;left:100px;top:100px;width:200px;height:60px">a</p><p class="caption" style="position:absolute;margin:0;left:250px;top:120px;width:200px;height:60px">b</p><p class="gauge" style="position:absolute;margin:0;left:600px;top:120px;width:100px;height:60px">c</p></div>');
    const { found } = await clash(p);
    check(found.length === 1 && found[0][0] === ".caption and .prompt", `the checker finds a planted overlap (${found.map((f) => f[0]).join("; ")})`);
    await p.context().close();
}
const lay = async (page, where) => {
    let n = 0;
    for (const [w, h] of SIZES) {
        await page.setViewportSize({ width: w, height: h });
        const { n: seen, found } = await clash(page);
        pieces += seen;
        for (const [what, dw, dh] of found) {
            const key = `${what} at ${w}x${h}`;
            if (!clashes.has(key)) clashes.set(key, `${where}: ${key} (${dw} by ${dh})`);
            n++;
        }
    }
    await page.setViewportSize({ width, height });
    return n;
};
const look = async (page, where) => {
    const { n, found } = await scan(page);
    looked += n;
    for (const [what, size, text] of found) if (!small.has(what)) small.set(what, `${where}: ${what} is ${size} px ("${text}")`);
    return found.length;
};
/** Every button of a menu is on the screen, at each window size, or in a list that scrolls to it. */
const lost = new Map();
const reach = async (page, where) => {
    let n = 0;
    for (const [w, h] of SIZES) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(60);
        const found = await page.evaluate(() => {
            const out = [];
            for (const b of document.querySelectorAll("#ui button")) {
                if (b.closest(".leaving, .out, [hidden], .hud") || !b.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
                const r = b.getBoundingClientRect();
                if (r.top >= -2 && r.left >= -2 && r.bottom <= innerHeight + 2 && r.right <= innerWidth + 2) continue;
                let p = b.parentElement;
                while (p && !(/auto|scroll/.test(getComputedStyle(p).overflowY + getComputedStyle(p).overflowX) && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1))) p = p.parentElement;
                // (a whole page that scrolls is a page that does not fit)
                if (!p || p.id === "ui" || p.clientHeight > innerHeight * 0.96) out.push(b.textContent.trim().slice(0, 24));
            }
            return out;
        });
        if (found.length) lost.set(`${where} at ${w}x${h}`, found.join(", "));
        n += found.length;
    }
    await page.setViewportSize({ width, height });
    return n;
};
/** Animations over: a word that is still growing into place is not small. */
const still = (page) => page.evaluate(() => { for (const a of document.getAnimations()) if (a.effect.getComputedTiming().endTime !== Infinity) a.finish(); });

if (!opt("events", "")) {
    let bad = 0;
    for (const [name, run] of Object.entries(SCENES)) {
        const g = await open({ browser, viewport: { width, height }, query: "manual=1&quality=low&steam=mock", init: fakePads });
        g.pad = padDriver(g);
        await run(g);
        await g.step(0.3);
        await still(g.page);
        bad += await look(g.page, name);
        bad += await reach(g.page, name);
        await g.context.close();
    }
    check(!bad, `${Object.keys(SCENES).length} menu screens`);
}
const g = await open({ browser, viewport: { width, height }, query: "manual=1&bot=4&quality=low&maxdt=0.25" });
const all = [...(await g.page.evaluate(() => window.__game.eventIds())), "halfTime"];
const events = opt("events", "")?.split(",").filter(Boolean);
for (const id of args.includes("--menus") ? [] : events.length ? events : all) {
    for (const players of [1, 2, 4]) {
        if (id === "halfTime" && players < 2) continue;
        const who = players > 1 ? ` (${players} players)` : "";
        await g.page.evaluate(([id, players]) => {
            const w = window.__game;
            w.players = players;
            w.input.seat(["keysLeft", "keysRight", "pad0", "pad1"].slice(0, players));
            window.__out = null;
            void (id === "halfTime" ? w.runShow() : w.runEvent(id, w.makeField())).then((o) => {
                window.__out = o ?? "none";
                if (o?.rows) window.__screens.results(w, o, { onContinue: () => {}, onRetry: () => {} });
            });
        }, [id, players]);
        await g.page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
        let bad = 0;
        let t = 0;
        for (; t < 700 && !(await g.page.evaluate(() => window.__out)); t++) {
            await still(g.page);
            bad += await look(g.page, id + who);
            bad += await lay(g.page, `${id}${who} at ${t} s`);
            // past the intro card, and past whatever is waiting for a press
            if (t % 3 === 2) await g.page.evaluate(() => { document.querySelector(".intro-card .bar.primary")?.click(); });
            if (t % 4 === 3) await g.page.keyboard.press("Space");
            await g.step(1);
        }
        await g.step(0.4);
        await still(g.page);
        bad += await look(g.page, `${id} results`);
        check(!bad && t < 700, `${id}${who}: ${t} looks`);
        await g.page.evaluate(() => { window.__game.endEvent(); window.__game.enterMenus(); });
        await g.step(0.5);
    }
}
for (const [where, what] of lost) console.log(`       ${where}: off the screen: ${what}`);
for (const line of small.values()) console.log(`       ${line}`);
for (const line of clashes.values()) console.log(`       ${line}`);
check(clashes.size === 0, `${pieces} pieces of the broadcast looked at, ${clashes.size} pairs printed over each other at ${SIZES.map((x) => x.join("x")).join(", ")}`);
check(looked > 200 && small.size === 0, `${looked} pieces of text looked at, ${small.size} kinds under ${min} px`);
check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await done(browser);
