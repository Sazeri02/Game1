// Every screen in every language: nothing cut off, nothing printed over anything, nothing off the edge,
// nothing too small to read, and (in the pretend language, which is two fifths longer than English and
// marks the ends of every sentence) nothing that never went through the translator.
//   node tools/langcheck.mjs                        the pretend language, menus and events
//   node tools/langcheck.mjs --lang de,ja [--menus | --events all | --events sprint,archery]
//   node tools/langcheck.mjs --lang all --shots tools/out/lang     a picture of every screen as well
//   ... [--size 1280x800] [--players 1,4] [--scenes settings,records] [--resume]
//   ... [--flat]                                    menus without the stadium behind them: twice as fast
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { SCENES } from "./uishots.mjs";
import { fakePads, launch, open, padDriver, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const CODES = readdirSync(new URL("../src/text/lang/", import.meta.url)).map((f) => f.replace(".json", "")).filter((c) => c !== "en");
const langs = opt("lang", "qps") === "all" ? CODES : opt("lang", "qps").split(",");
const [width, height] = opt("size", "1280x800").split("x").map(Number);
const seats = opt("players", "1,4").split(",").map(Number);
const only = opt("scenes", "")?.split(",").filter(Boolean);
const events = opt("events", "all");
const shots = opt("shots", "");
const { check, done } = scorer();
const browser = await launch();

/** People are called the same in every language, and so are the makers of pads. */
const NAMES = [...new Set([...readFileSync(new URL("../src/game/rivals.ts", import.meta.url), "utf8").matchAll(/\bname: "([^"]+)"/g)].flatMap(([, n]) => [n, n.split(" ").slice(1).join(" "), n.split(" ").slice(-1)[0]]).filter(Boolean)), "Xbox", "PlayStation", "DualSense", "DualShock", "Nintendo", "Switch", "Steam Deck", "Podium Party", "Summer Games"].sort((a, b) => b.length - a.length);

/** Looks at every word on the screen as it is now. Returns what is wrong with any of them. */
export const inspect = (page, marks) => page.evaluate(([marks, NAMES]) => {
    const out = [];
    const comma = new Intl.NumberFormat(document.documentElement.lang || "en").format(1.5).includes(",");
    const ui = document.getElementById("ui");
    // (the pictures on top let the mouse through: to know what covers what, they must not for a moment)
    const solid = document.head.appendChild(Object.assign(document.createElement("style"), { textContent: "#ui *{pointer-events:auto!important}" }));
    const named = (said) => NAMES.reduce((left, n) => left.split(n).join(""), said);
    /** What rides along a lane comes in at one end and goes out at the other: the lane is meant to cut it. */
    const RIDES = ".mk, .lp-lane .mark, .flop-strip em, .flop-strip .hold";
    /** What follows somebody about the stadium goes off the screen with them. */
    const FOLLOWS = ".seat-mark, .seat-tag, .ring .word, .word, .times";
    const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const kind = (el) => { for (let e = el; e && e !== ui; e = e.parentElement) if (e.classList.length) return `${e.tagName.toLowerCase()}.${[...e.classList].filter((c) => !/^(focus|selected|me|even|first|on|lit)$/.test(c)).join(".")}`; return el.tagName.toLowerCase(); };
    const screens = [...ui.querySelectorAll(":scope > .screen:not(.leaving)")];
    const top = screens[screens.length - 1];
    const texts = [];
    const walker = document.createTreeWalker(ui, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const said = node.textContent.trim();
        const el = node.parentElement;
        if (!said || !el || el.closest("style, .leaving, .out, [hidden], .licence-text") || !seen(el)) continue;
        const layer = el.closest(".screen, .toast, .hud") ?? ui;
        if (layer.classList.contains("screen") && layer !== top) continue;
        // faded all but out, itself or something round it
        let fade = 1;
        for (let e = el; e && e !== ui; e = e.parentElement) fade *= Number(getComputedStyle(e).opacity);
        if (fade < 0.25) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const boxes = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
        if (boxes.length) texts.push({ el, said, layer, boxes, kind: kind(el) });
    }
    const quote = (s) => `"${s.length > 46 ? `${s.slice(0, 44)}…` : s}"`;
    const scrolls = (e) => /auto|scroll/.test(getComputedStyle(e).overflowY + getComputedStyle(e).overflowX);
    for (const t of texts) {
        // a number with an English point in a language that writes a comma (0.6.1 is a version)
        if (comma && /(?<![\d.])(0|\d+(?=\.\d{1,2}(?!\d)))\.\d{1,3}(?![\d.]*\d)/.test(t.said) && !t.el.closest("[translate=no]")) out.push(["an English point", t.kind, t.said]);
        // a short label on two lines, broken where there is nothing to break it at
        // (the honours are named in phrases, and may turn the line between two of them)
        if (/^(ja|zh|ko)/.test(document.documentElement.lang) && !t.el.closest(".honour-slip") && /^[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}ー0-9]{2,9}$/u.test(t.said) && new Set(t.boxes.map((b) => Math.round(b.top / 4))).size > 1) out.push(["broken in two", t.kind, t.said]);
        // cut off by a box it is in, or gone over the edge of the screen
        let scroller = false;
        for (let e = t.el.closest(FOLLOWS) ? null : t.el; e && e !== document.body; e = e.parentElement) {
            const css = getComputedStyle(e);
            const r = e.getBoundingClientRect();
            const size = parseFloat(getComputedStyle(t.el).fontSize) || 16;
            // (a drawer that is shut has nothing to read in it)
            if (!scrolls(e) && css.overflow !== "visible" && (r.height < 2 || r.width < 2)) break;
            if (scrolls(e)) { scroller = true; if (/auto|scroll/.test(css.overflowX) ? false : t.boxes.some((b) => b.right > r.right + 3 || b.left < r.left - 3)) out.push(["cut off", t.kind, t.said]); break; }
            if (css.overflow === "visible" && (css.clipPath === "none" || /^inset\(-/.test(css.clipPath)) && css.overflowX !== "clip") continue;
            if (t.el.closest(RIDES) && !t.boxes.some((b) => b.bottom - size * 0.3 > r.bottom || b.top + size * 0.35 < r.top)) continue;
            // (the sides of a leaning box are measured by its corners)
            if (t.boxes.some((b) => b.right > r.right + 2 || b.left < r.left - 2 || b.bottom - size * 0.3 > r.bottom || b.top + size * 0.35 < r.top)) { out.push(["cut off", t.kind, t.said]); break; }
        }
        // gone out of the side of the panel it is printed on, with nothing there to cut it off
        for (let e = t.el.closest(FOLLOWS) || t.el.closest(RIDES) || t.el.closest(".popup, .stamp-big, .no-fit, .stamp:not(.flags .stamp)") ? null : t.el; e && e !== ui && e !== document.body; e = e.parentElement) {
            const css = getComputedStyle(e);
            const solid = css.display !== "inline" && (css.backgroundImage !== "none" || Number(/rgba?\(([^)]+)\)/.exec(css.backgroundColor)?.[1].split(/[ ,/]+/)[3] ?? 1) > 0.05);
            if (!solid) continue;
            const r = e.getBoundingClientRect();
            if (r.width > 8 && t.boxes.some((b) => b.right > r.right + 1 || b.left < r.left - 1)) out.push(["out of its box", `${t.kind} in ${kind(e)}`, t.said]);
            break;
        }
        if (!scroller && !t.el.closest(FOLLOWS) && t.boxes.some((b) => b.right > innerWidth + 1 || b.left < -1 || b.bottom > innerHeight + size(t) * 0.25 || b.top < -size(t) * 0.25)) out.push(["off the screen", t.kind, t.said]);
        if (scroller === false && t.el.scrollWidth > t.el.clientWidth + 2 && getComputedStyle(t.el).textOverflow === "ellipsis") out.push(["cut short", t.kind, t.said]);
        // (a date is written by the browser, in the language it is told; the pretend one has no way to write dates)
        if (marks && !/^\d{1,2} [A-Z][a-z]+( \d{4})?$/.test(t.said) && /\p{L}{2}/u.test(named(t.said)) && !t.el.closest(".keycap, .ico, [lang]:not(html), [translate=no], .seat-mark")) {
            // (a sentence with a button in it is in pieces, and only its ends are marked)
            const round = /^(B|STRONG|EM|I|Q)$/.test(t.el.tagName) ? t.el.parentElement : t.el;
            if (!/⟦/.test(t.said) && !/⟦/.test(round.textContent) && !/[à-öø-ÿ]/i.test(t.said)) out.push(["not translated", t.kind, t.said]);
        }
    }
    // a whole page that scrolls is a page that does not fit
    for (const e of [top, ...(top?.children ?? [])]) if (e && scrolls(e) && e.clientHeight > innerHeight * 0.9 && e.scrollHeight > e.clientHeight + 4 && !e.matches(".editor .panel, .panel")) out.push(["too long for the screen", kind(e), `${e.scrollHeight - e.clientHeight} px over`]);
    function size(t) { return parseFloat(getComputedStyle(t.el).fontSize) || 16; }
    // two of them in one place
    const thin = (t) => t.boxes.map((b) => ({ l: b.left + 1, r: b.right - 1, t: b.top + b.height * 0.24, b: b.bottom - b.height * 0.24 }));
    const flat = texts.map((t) => ({ ...t, thin: thin(t) }));
    /** Is one of them on a card of its own that lies over the other? Then it covers it, and is read. */
    const card = (e, other) => { for (let x = e; x && x !== ui && !x.contains(other); x = x.parentElement) { const c = getComputedStyle(x); const m = /rgba?\(([^)]+)\)/.exec(c.backgroundColor)?.[1].split(/[ ,/]+/).map(Number); if (c.backgroundImage !== "none" || (m && (m[3] ?? 1) > 0.85)) return x; } return null; };
    const covers = (a, b, hit) => { const c = card(a, b); if (!c) return false; const at = hit.findIndex((x) => c === x || c.contains(x)); const under = hit.findIndex((x) => x === b); return at >= 0 && (under < 0 || at < under); };
    for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) {
        const [a, b] = [flat[i], flat[j]];
        if (a.el === b.el || a.layer !== b.layer || a.layer.classList?.contains("toast")) continue;
        // (somebody's badge going by behind a stamp is a badge going by)
        if (a.el.closest(FOLLOWS) || b.el.closest(FOLLOWS)) continue;
        if (a.el.closest(".popup, .stamp-big, .confetti, .no-fit") || b.el.closest(".popup, .stamp-big, .confetti, .no-fit")) continue;
        for (const p of a.thin) for (const q of b.thin) {
            const w = Math.min(p.r, q.r) - Math.max(p.l, q.l);
            const h = Math.min(p.b, q.b) - Math.max(p.t, q.t);
            if (w > 4 && h > 3) {
                // (something scrolled out of sight behind the foot of its sheet is not in the way)
                const at = [Math.max(p.l, q.l) + w / 2, Math.max(p.t, q.t) + h / 2];
                const hit = document.elementsFromPoint(...at);
                const shown = (e) => { const s = (() => { for (let x = e; x && x !== ui; x = x.parentElement) if (scrolls(x)) return x; })(); if (!s) return true; const r = s.getBoundingClientRect(); return at[1] > r.top && at[1] < r.bottom; };
                if (hit.length && shown(a.el) && shown(b.el) && !covers(a.el, b.el, hit) && !covers(b.el, a.el, hit)) { out.push(["printed over each other", `${a.kind} and ${b.kind}`, `${a.said} / ${b.said}`]); }
            }
        }
    }
    solid.remove();
    return { n: texts.length, out: out.map(([what, where, said]) => [what, where, quote(said)]) };
}, [marks, NAMES]);

const settle = (page) => page.evaluate(() => { for (const a of document.getAnimations()) if (a.effect.getComputedTiming().endTime !== Infinity) a.finish(); });

for (const lang of langs) {
    const wrong = new Map();
    const marks = lang === "qps";
    let looked = 0;
    const look = async (page, where) => {
        const { n, out } = await inspect(page, marks);
        looked += n;
        for (const [what, kind, said] of out) {
            const key = `${what}: ${kind}`;
            const e = wrong.get(key) ?? { where, said: new Set(), n: 0 };
            e.n++;
            if (e.said.size < 6) e.said.add(said);
            // (said at once as well: a walk of an hour may not get to its last line)
            if (e.n === 1) console.log(`       ${lang} ${key}  (${where})  ${said}`);
            wrong.set(key, e);
        }
    };
    const dir = shots && resolve(shots, lang);
    if (dir) mkdirSync(dir, { recursive: true });
    const snap = async (page, name) => dir && (await page.screenshot({ path: resolve(dir, `${name}.jpg`), type: "jpeg", quality: 82 }));
    let errors = [];
    /** One event from its introduction to its results, looked at all the way. */
    const walk = async (g, id, players, where) => {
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
        let t = 0;
        for (; t < 900 && !(await g.page.evaluate(() => window.__out)); t++) {
            await settle(g.page);
            await look(g.page, `${where}, look ${t}`);
            if (dir && (t === 2 || t % 25 === 12)) { await g.step(0.034, true); await snap(g.page, `${id}-${players}-${String(t).padStart(3, "0")}`); }
            if (t % 4 === 3) await g.page.evaluate(() => { document.querySelector(".intro-card .bar.primary")?.click(); });
            if (t % 5 === 4) await g.page.keyboard.press("Space");
            await g.step(0.8);
        }
        await g.step(0.4, !!dir);
        await settle(g.page);
        await look(g.page, `${where}, results`);
        await snap(g.page, `${id}-${players}-results`);
        if (t >= 900) check(false, `${lang}: ${where} never ended`);
        await g.page.evaluate(() => { window.__game.endEvent(); window.__game.enterMenus(); });
        await g.step(0.5);
    };
    if (!args.includes("--events") || only.length) {
        for (const [name, run] of Object.entries(SCENES)) {
            if (only.length && !only.includes(name)) continue;
            if (args.includes("--resume") && dir && existsSync(resolve(dir, `${name}.jpg`))) continue;
            const g = await open({ browser, viewport: { width, height }, query: `manual=1&quality=low&steam=mock&lang=${lang}`, init: fakePads });
            g.pad = padDriver(g);
            try {
                await run(g);
                await g.page.waitForFunction(() => !document.querySelector(".wipe.on"), null, { timeout: 20000 }).catch(() => {});
                await g.step(0.5, !!dir && !args.includes("--flat"));
                await settle(g.page);
                await look(g.page, name);
                // and what is further down the page
                if (await g.page.evaluate(() => { const s = [...document.querySelectorAll("#ui > .screen:not(.leaving) *")].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 8); if (s) s.scrollTop = s.scrollHeight; return !!s; })) await look(g.page, `${name}, further down`);
                await snap(g.page, name);
            } catch (e) {
                check(false, `${lang}: ${name} could not be reached: ${e.message.split("\n")[0]}`);
            }
            errors.push(...g.errors.map((e) => `${name}: ${e}`));
            await g.context.close();
        }
    }
    if (!args.includes("--menus") && !only.length) {
        const begin = () => open({ browser, viewport: { width, height }, query: `manual=1&bot=4&quality=low&maxdt=0.25&steam=mock&lang=${lang}` });
        let g = await begin();
        const all = [...(await g.page.evaluate(() => window.__game.eventIds())), "halfTime"];
        for (const id of events === "all" ? all : events.split(",")) for (const players of seats) {
            if (id === "halfTime" && players < 2) continue;
            if (args.includes("--resume") && dir && existsSync(resolve(dir, `${id}-${players}-results.jpg`))) continue;
            const where = `${id}${players > 1 ? `, ${players} players` : ""}`;
            try {
                await walk(g, id, players, where);
            } catch (e) {
                check(false, `${lang}: ${where} was not finished: ${e.message.split("\n")[0]}`);
                errors.push(...g.errors);
                await g.context.close();
                g = await begin();
            }
        }
        errors.push(...g.errors);
        await g.context.close();
    }
    if (args.includes("--places")) for (const [key, e] of wrong) console.log(key, e.where);
    for (const [key, { where, said, n }] of [...wrong].sort()) console.log(`       ${lang} ${key}  (${where}${n > 1 ? `, ${n} times` : ""})  ${[...said].join("  ")}`);
    check(wrong.size === 0 && looked > 0, `${lang}: ${looked} pieces of text looked at, ${wrong.size} kinds of thing wrong`);
    check(!errors.length, `${lang}: no page errors${errors.length ? `: ${errors[0]}` : ""}`);
}
await done(browser);
