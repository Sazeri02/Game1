// The bot plays a whole Season through its own buttons, from choosing a slot to the ending: every
// meeting, every letter, a reload in the middle and another during the Games. It reports how long each
// week lasts: what the game's own clock says for the playing, and an estimate for the reading (the
// sentences on each screen at 200 words a minute, the tables at 600, and three seconds to choose).
//   node tools/seasoncheck.mjs [--slot 1] [--seed 7] [--idle 0] [--grade small|proper|big|mix] [--weeks 10] [--shots dir --size 1920x1080]
// `--idle 0.4` sits on its hands for that share of the events, which is how a poor season looks.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { launch, open, scorer, settled } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const slot = Number(opt("slot", 1));
const seed = Number(opt("seed", 7));
const idle = Number(opt("idle", 0));
const grade = opt("grade", "mix");
const weeks = Number(opt("weeks", 10));
const shots = opt("shots", "");
const [width, height] = opt("size", "1280x800").split("x").map(Number);
if (shots) mkdirSync(resolve(shots), { recursive: true });
const { check, done } = scorer();
const browser = await launch();
const g = await open({ browser, query: "manual=1&bot=1&quality=low&steam=mock", viewport: { width, height } });
const { page } = g;

let roll = seed;
const luck = () => ((roll = (roll * 16807) % 2147483647) - 1) / 2147483646;
const season = () => page.evaluate(() => window.__game.save.data.season);
const shot = async (name) => {
    if (!shots) return;
    await g.step(0.1, true);
    await settled(page);
    await page.screenshot({ path: resolve(shots, `${name}.png`) });
};
const clock = { play: 0, read: 0 };
const log = [];
const read = async () => {
    // sentences are read; tables and labels are looked at
    const { said, seen } = await page.evaluate(() => {
        const at = [...document.querySelectorAll("#ui > .screen:not(.leaving)")].pop();
        const words = (s) => s.split(/\s+/).filter(Boolean).length;
        const said = [...(at?.querySelectorAll("p, q, .twist, .what, h1, li:not(.season-table li)") ?? [])].filter((e) => !e.parentElement.closest("p, q, .twist, .what, h1, li")).reduce((n, e) => n + words(e.innerText), 0);
        return { said, seen: words(at?.innerText ?? "") - said };
    });
    clock.read += (said / 200) * 60 + (Math.max(0, seen) / 600) * 60 + 3;
};
/** Works the page's own clock until the results are up, and says how long that was. */
const event = async () => {
    const off = luck() < idle;
    const took = await page.evaluate(async (off) => {
        const w = window.__game;
        w.input.bot = !off;
        let t = 0;
        while (!document.querySelector("#ui > .screen:not(.leaving) .results") && t < 400) {
            document.querySelector(".intro-card .bar.primary")?.click();
            await w.advance(1, 1 / 30, false);
            t++;
            if (!w.eventId && t > 5 && !document.querySelector("#ui > .screen:not(.leaving) .results")) await new Promise((r) => setTimeout(r, 60));
        }
        w.input.bot = true;
        return t;
    }, off);
    clock.play += took;
    if (took >= 400) check(false, `an event ended (${JSON.stringify((await season())?.meeting?.events)})`);
    await read();
};
/** Presses on through a ceremony to the next page of the season (or the Games). */
const onward = async (sel) => {
    await g.press(/^Continue$/);
    const t = await page.evaluate(async (sel) => {
        let t = 0;
        while (!document.querySelector(`#ui > .screen:not(.leaving)${sel}`) && t < 150) {
            await window.__game.advance(1, 1 / 30, false);
            await new Promise((r) => setTimeout(r, 25));
            t++;
        }
        return t;
    }, sel);
    // (nobody watches all of a ceremony twice)
    clock.play += sel === ".ending" ? t : Math.min(t, 14);
};
const where = () => page.evaluate(() => document.querySelector("#ui > .screen:not(.leaving)")?.className ?? "");
/** What is not the same in two saves, by its path (the order of the keys is nobody's business). */
const unlike = (a, b, at = "") => {
    if (a === b) return [];
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return [`${at}: ${JSON.stringify(a)} became ${JSON.stringify(b)}`];
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => unlike(a[k], b[k], at ? `${at}.${k}` : k));
};
const resume = async (what) => {
    const before = await season();
    await g.boot();
    await g.step(3);
    await page.keyboard.press("Enter");
    await g.step(2);
    check((await g.labels()).some((l) => /^Resume the Season/.test(l)), `${what}: the menu offers to carry on`);
    if (shots) await shot(`menu-${what.replace(/\W+/g, "-")}`);
    const lost = unlike(before, await season());
    check(!lost.length, `${what}: the season is as it was left${lost.length ? ` (${lost.slice(0, 4).join("; ")})` : ""}`);
    await g.press(/^Resume the Season/);
};

await page.evaluate(() => window.__screens.mainMenu(window.__game));
await g.step(0.5);
check(await g.press(/^The Season$/), "the menu has a Season in it");
await shot("0-slots");
await read();
if (slot > 1) await page.evaluate((slot) => { const b = window.__game.save.data.seasons; b.finished[1] = 1; if (slot > 2) b.won[2] = 1; window.__screens.mainMenu(window.__game); }, slot);
if (slot > 1) await g.press(/^The Season$/);
await g.press([/^After the farming news$/, /^Saturday teatime$/, /^Prime time$/, /^Live by satellite$/][slot]);
check((await season())?.week === 1, "week one");
// the same season every time this is run
await page.evaluate(([seed, slot]) => window.__season(window.__game, slot, seed), [seed, slot]);
await g.step(0.4);

const tones = [".kind", ".cheeky", ".plain"];
while ((await season()).week < Math.min(10, weeks + 1)) {
    const s = await season();
    clock.play = clock.read = 0;
    if (s.offer) {
        await shot(`w${s.week}-telephone`);
        await read();
        await g.press(luck() < 0.7 ? /^Put them on the vest$/ : /^Hang up$/);
    }
    await shot(`w${s.week}-desk`);
    await read();
    const pick = grade === "mix" ? (s.week - 1) % 3 : ["small", "proper", "big"].indexOf(grade);
    await page.evaluate((i) => document.querySelectorAll("#ui > .screen:not(.leaving) .meeting")[i].click(), pick);
    await g.step(0.4);
    const m = (await season()).meeting;
    if (!check(!!m, `week ${s.week}: entered ${m?.grade} meeting (${m?.twist}: ${m?.events.join(", ")})`)) break;
    if (s.week === 3) await resume("in a meeting");
    for (let k = 0; k < 6 && (await season()).step === "meeting"; k++) {
        await shot(`w${s.week}-meeting-${k}`);
        await read();
        await g.press(/^(Next: |Open the envelope)/);
        await event();
        await shot(`w${s.week}-results-${k}`);
        await onward(".season");
    }
    const week = (await season()).weeks.at(-1);
    await shot(`w${s.week}-paper`);
    await read();
    if ((await season()).question) await page.evaluate((c) => document.querySelector(`#ui > .screen:not(.leaving) .answer${c}`).click(), tones[Math.floor(luck() * 3)]);
    await g.step(0.3);
    await shot(`w${s.week}-paper-said`);
    await g.press(/^Open the post$/);
    if (s.week === 5) await resume("at the door");
    for (let k = 0; k < 9; k++) {
        const now = await season();
        const parcel = now.post.find((id) => now.letters[id] === 2);
        // letters first, the coach now and then
        const id = parcel ?? (now.time > 0 ? now.post.find((x) => (luck() < 0.35 ? x === "coach" || x === "fete" : now.letters[x] !== undefined)) ?? now.post[0] : null);
        if (!id) break;
        await page.evaluate((i) => document.querySelectorAll("#ui > .screen:not(.leaving) .envelope")[i]?.click(), await page.evaluate((id) => [...document.querySelectorAll("#ui > .screen:not(.leaving) .envelope")].findIndex((e) => e.dataset.id === id), id));
        await g.step(0.3);
        await shot(`w${s.week}-post-${k}`);
        await read();
        const button = (await g.labels()).find((l) => /^(Say yes|Accept|Open the parcel|Train on Tuesday|Open the fête|Have the week off)$/.test(l));
        if (!check(!!button, `week ${s.week}: ${id} can be answered`)) break;
        await g.press(new RegExp(`^${button === "Say yes" && luck() < 0.4 ? "Say no" : button}$`));
        if (/Accept|Train/.test(button)) {
            await event();
            await shot(`w${s.week}-evening-${k}`);
            await onward(".season");
        }
        await shot(`w${s.week}-post-${k}-answered`);
    }
    const after = await season();
    check(after.time === 0 && !after.post.some((id) => after.letters[id] === 2), `week ${s.week}: the evenings are spent and the parcels opened`);
    log.push({ week: s.week, grade: m.grade, twist: m.twist, events: after.legs.length, place: week.place, interest: week.interest, play: clock.play, read: clock.read });
    console.log(`       week ${s.week}: ${(clock.play / 60).toFixed(1)} min playing, ${(clock.read / 60).toFixed(1)} reading; place ${week.place} of 8, viewers ${week.interest}`);
    await g.press(/^On to week/);
}
if (weeks >= 10) {
    clock.play = clock.read = 0;
    const s = await season();
    check(s.week === 10 && s.step === "games", "week ten is the Games");
    await shot("w10-invite");
    await read();
    if (await g.press(/^There (is a|are)/, 2)) for (let i = 0; i < 12 && (await g.press(/^Thank you$/, 2)); i++);
    await g.press(/^To the Summer Games$/);
    const n = await page.evaluate(() => window.__game.championship.events.length);
    for (let k = 0; k < n; k++) {
        await shot(`w10-games-${k}`);
        await read();
        if (k === 2) {
            await resume("during the Games");
            check((await page.evaluate(() => window.__game.championship?.index)) === 2, "during the Games: the third event is next");
        }
        await g.press(/^Next: /);
        await event();
        await onward(k === n - 1 ? ".ending" : ".schedule");
    }
    const end = await season();
    check(end?.step === "over" && !!end.ending, `the season has an ending (${end?.ending}, ${end?.final} at the Games)`);
    check(/ending/.test(await where()), "and shows it");
    await shot("w10-ending");
    await read();
    log.push({ week: 10, grade: "Games", twist: "", events: n, place: end?.final, interest: "", play: clock.play, read: clock.read });
    const book = await page.evaluate(() => window.__game.save.data.seasons);
    check(book.weeks === 10 && book.finished[slot] >= 1, `it is in the book (${JSON.stringify(book)})`);
    await g.press(/^Good night$/);
    check((await season()) === null, "and nothing is left on the air");
}
console.log("\n week  meeting  twist       events  place  viewers  playing  reading  total (min)");
const f = (n) => (n / 60).toFixed(1).padStart(7);
for (const w of log) console.log(`${String(w.week).padStart(5)}  ${w.grade.padEnd(7)}  ${w.twist.padEnd(10)}  ${String(w.events).padStart(6)}  ${String(w.place).padStart(5)}  ${String(w.interest).padStart(7)}  ${f(w.play)}  ${f(w.read)}  ${f(w.play + w.read)}`);
const sum = (k) => log.reduce((a, w) => a + w[k], 0);
console.log(`        the whole season: ${f(sum("play"))} playing, ${f(sum("read"))} reading, ${((sum("play") + sum("read")) / 3600).toFixed(1)} hours`);
check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors.slice(0, 3).join(" | ")}` : ""}`);
await done(browser);
