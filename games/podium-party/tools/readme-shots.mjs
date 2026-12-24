// Retakes the screenshots used by the repository README (docs/screenshots) from the running dev
// server, at 1920x1080 with shadows, ink and the print pass. Use --dpr 2 for supersampling.
//
//   node tools/readme-shots.mjs [--only menus,sprint] [--out <dir>] [--dpr 2] [--url http://127.0.0.1:5173]
//
// Scenes: menus, sprint, javelin, longJump, hammer, hurdles, archery, swim, dive, vault, highJump,
// weightlifting, clays, rain, pages. Start the
// dev server first (npm run dev). Set CHROME to override the auto-detected Chrome/Chromium path.
//
// Scenes run in one browser context, so the save (records, medals) fills up as events are played
// and the Records page at the end has something to show. Each scene boots a fresh page with
// ?manual=1 (deterministic stepping) and ?bot=1 (the built-in bot plays the player's part).
import { gameURL, launch } from "./browser.mjs";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const out = resolve(opt("out", resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/screenshots")));
const base = opt("url", gameURL);
const dpr = Number(opt("dpr", "1"));
const only = opt("only", "")
    .split(",")
    .filter(Boolean);
mkdirSync(out, { recursive: true });

const browser = await launch();
let failed = false;
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });

context.setDefaultTimeout(120000);

async function boot() {
    const page = await context.newPage();
    page.on("pageerror", (e) => {
        failed = true;
        console.error("[pageerror]", e.message);
    });
    page.on("console", (m) => {
        const t = m.text();
        if (m.type() === "error" && !t.includes("404") && !t.includes("ReadPixels")) console.log("[page error]", t.slice(0, 200));
    });
    await page.goto(`${base}/?manual=1&bot=1`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 600000 });
    await page.evaluate(() => window.__game.audio.unlock());
    return page;
}

/** Steps the simulation (no rendering until the shot). */
const step = (page, s) => page.evaluate((s) => window.__game.advance(s, 1 / 30, false), s);
const press = async (page, key) => {
    await page.keyboard.down(key);
    await step(page, 0.05);
    await page.keyboard.up(key);
};
async function shot(page, name) {
    await page.evaluate(() => window.__game.advance(0.04));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(name === "results-board" ? 1100 : 450);
    await page.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 90, scale: "css" });
    console.log("wrote", `${out}/${name}.jpg`);
}
/** Steps until `fn` (run in the page) returns true; `tap` presses through cards while it waits. */
async function until(page, fn, { max = 60, tap = null, arg = null } = {}) {
    for (let t = 0, i = 0; t < max; t += 0.1, i++) {
        if (await page.evaluate(fn, arg)) return true;
        if (tap && i % 3 === 0 && (await page.evaluate(tap))) await press(page, i % 6 ? "Space" : "Enter");
        await step(page, 0.1);
    }
    throw new Error(`Timed out after ${max}s waiting for ${fn}`);
}
async function startEvent(page, id, { time = null, rain = false } = {}) {
    await page.evaluate(([id, time, rain]) => {
        const g = window.__game;
        g.__outcome = null;
        const lighting = {
            sprint: "night", hurdles: "dusk", javelin: "dusk", longJump: "day",
            hammer: "night", archery: "day", swim: "night", dive: "day", poleVault: "dusk", highJump: "day", trampoline: "dusk", clays: "day", weightlifting: "night",
        };
        g.runEvent(id, [g.playerCompetitor(), ...g.makeOpponents(7, 1234)], { time: time ?? lighting[id], rain }).then((o) => (g.__outcome = o ?? "none"));
    }, [id, time, rain]);
    await until(page, () => !!window.__game._event, { max: 20 });
}
/** The player's current attempt phase in a field / pool event ("none" between attempts). */
const attemptPhase = () => {
    const e = window.__game._event;
    if (e?.offering) return "retake";
    if (e?.naming) return "name";
    const j = [e?._jump, e?._throw, e?._shot, e?._dive, e?._spin, e?._vault].find((x) => x && typeof x === "object");
    return j && (j.c?.isPlayer ?? j.p1) ? j.phase : "none";
};
const betweenAttempts = `(${attemptPhase})() === "none" || (${attemptPhase})() === "wait" || (${attemptPhase})() === "retake"`;
const tapBetween = new Function(`return ${betweenAttempts};`);

/** Field events: wait for the player's attempt to reach `phase`, then `off` seconds more. */
async function atPhase(page, phase, off, max = 120) {
    const ok = await until(page, new Function("p", `return (${attemptPhase})() === p;`), { max, tap: tapBetween, arg: phase });
    if (ok && off > 0) await step(page, off);
    return ok;
}

const scenes = {
    async menus() {
        const page = await boot();
        // The home straight, just as the flags and cards go up.
        await step(page, 3.7);
        await shot(page, "title");
        await page.evaluate(() => window.__screens.mainMenu(window.__game));
        await step(page, 2.5);
        await shot(page, "main-menu");
        await page.getByRole("button", { name: "Rival tour" }).click();
        await step(page, 0.65);
        await shot(page, "rival-tour");
        await page.evaluate(() => window.__screens.mainMenu(window.__game));
        await step(page, 0.5);
        await page.getByRole("button", { name: "Sunset Circuit", exact: true }).click();
        await step(page, 1.2);
        await shot(page, "sunset-circuit");
        await page.evaluate(() => window.__screens.eventSelect(window.__game));
        await page.getByRole("button", { name: "Night", exact: true }).click();
        await step(page, 2);
        await shot(page, "quick-play");
        await page.close();
    },

    async sprint() {
        const page = await boot();
        await startEvent(page, "sprint");
        // past the event card: one press, so the lane introductions that follow are not skipped
        await step(page, 0.6);
        await press(page, "Enter");
        // the third lane introduction
        let seen = 0;
        let last = "";
        for (let i = 0; i < 200 && seen < 3; i++) {
            const nm = await page.evaluate(() => document.querySelector(".lower-third .nm")?.textContent ?? "");
            if (nm && nm !== last) {
                last = nm;
                if (++seen === 3) {
                    await step(page, 0.55);
                    await shot(page, "lane-intros");
                }
            }
            await step(page, 0.1);
        }
        if (seen < 3) throw new Error("Missing lane introductions");
        // on to the gun
        await until(page, () => window.__game._event?._phase === "race", { max: 90, tap: () => true });
        await step(page, 3.55);
        await shot(page, "sprint-stride");
        // late in the race, clear of the field: the showboat prompt
        await until(page, () => /play to the crowd/i.test(document.body.textContent ?? ""), { max: 14 });
        await step(page, 0.35);
        await shot(page, "sprint-showboat");
        // the winner's moment: skip the broadcast replay, then celebrate to the cameras
        await until(page, () => window.__game._event?._phase === "post", { max: 20 });
        // (the replay ignores a skip in its first half second)
        await until(page, () => window.__game.replay.playing, { max: 8 });
        await step(page, 1.15);
        await shot(page, "replay-finish");
        await press(page, "Space");
        await until(page, () => !window.__game.replay.playing, { max: 20 });
        await step(page, 0.3);
        await press(page, "Space");
        await step(page, 1.3);
        console.log("  cards up:", await page.evaluate(() => window.__game.stadium.crowd.cardsUp));
        await shot(page, "celebration");
        await until(page, () => !!window.__game.__outcome, { max: 40, tap: () => true });
        await page.evaluate(() => {
            const g = window.__game;
            window.__screens.tallyMedals(g, g.__outcome);
            window.__screens.results(g, g.__outcome, { onContinue: () => {} });
        });
        await step(page, 2.5);
        await shot(page, "results-board");
        // the medals under the lights: three flags up and the winner's nation in cards
        await page.evaluate(() => {
            const g = window.__game;
            g.ui.show(null);
            g.endEvent();
            g.runCeremony(g.__outcome);
        });
        // The ceremony opens with a pan across the home straight.
        await until(page, () => (window.__game._ceremony?._t ?? -1) > 1, { max: 45 });
        await shot(page, "supporters");
        await until(page, () => (window.__game._ceremony?._flagT ?? -1) > 3.15, { max: 60 });
        await shot(page, "medal-ceremony");
        await page.close();
    },

    async javelin() {
        const page = await boot();
        await startEvent(page, "javelin");
        await atPhase(page, "run", 1.85);
        await shot(page, "javelin-run-up");
        await atPhase(page, "windup", 0.35);
        await shot(page, "javelin");
        await page.close();
    },

    async longJump() {
        const page = await boot();
        await startEvent(page, "longJump");
        // SHOWTIME: bank a full stripe and call it as the run-up starts
        await atPhase(page, "run", 0.3);
        await page.evaluate(() => {
            const g = window.__game;
            g.hype.add(5);
            g.hype.trigger();
        });
        await atPhase(page, "air", 0);
        // Follow the slow motion, which can vary with the launch and SHOWTIME.
        await until(page, () => {
            const j = window.__game._event?._jump;
            return j?.phase === "air" && j.t >= j.flightT * 0.86;
        }, { max: 5 });
        await shot(page, "longjump-legs-out");
        // the first one that counts: the test hands go over the board now and then, as people do
        for (let go = 0; go < 3; go++) {
            await atPhase(page, "land", 0.3);
            if (!(await page.evaluate(() => window.__game._event._jump.foul))) break;
            await atPhase(page, "run", 0.3);
        }
        await shot(page, "long-jump");
        await page.close();
    },

    async hammer() {
        const page = await boot();
        await startEvent(page, "hammer");
        await atPhase(page, "spin", 1.4);
        await shot(page, "hammer");
        await page.close();
    },

    async hurdles() {
        const page = await boot();
        await startEvent(page, "hurdles");
        await until(page, () => window.__game._event?._phase === "race", { max: 90, tap: () => true });
        // mid-race, over a barrier
        await until(
            page,
            () => {
                const me = window.__game._event._runners.find((r) => r.c.isPlayer);
                return me.dist > 30 && me.a.root.position.y > 0.28;
            },
            { max: 14 }
        );
        await shot(page, "hurdles");
        await page.close();
    },

    async archery() {
        const page = await boot();
        await startEvent(page, "archery");
        await atPhase(page, "aim", 0.35);
        await shot(page, "archery-aim");
        await atPhase(page, "hit", 0.5);
        await shot(page, "archery");
        await page.close();
    },

    async swim() {
        const page = await boot();
        await startEvent(page, "swim");
        await until(page, () => window.__game._event?._horn >= 0, { max: 90, tap: () => true });
        await step(page, 6.5);
        await shot(page, "gallery-swim");
        await until(page, () => window.__game._event._swimmers.find((s) => s.c.isPlayer)?.phase === "done", { max: 40 });
        await step(page, 0.5);
        // (a perfect finish may call SHOWTIME across the picture, and that has to clear)
        for (let i = 0; i < 24 && (await page.evaluate(() => /crowd is carrying/i.test(document.body.innerText))); i++) {
            await page.waitForTimeout(150);
            await step(page, 0.1);
        }
        await shot(page, "swimming");
        await page.close();
    },

    async dive() {
        const page = await boot();
        await startEvent(page, "dive");
        // the hall as the event opens, with the intro card lifted out of the way
        await step(page, 1.6);
        await page.evaluate(() => {
            const st = document.createElement("style");
            st.id = "shot-hide";
            st.textContent = ".intro-card { visibility: hidden !important; }";
            document.head.appendChild(st);
        });
        await shot(page, "aquatics-hall");
        await page.evaluate(() => document.getElementById("shot-hide")?.remove());
        await atPhase(page, "air", 0.55);
        await shot(page, "diving");
        // the judges hold up their cards 0.9 s after the water closes; give the cards time to flip up
        await atPhase(page, "done", 0);
        await until(page, () => !!document.querySelector(".judges .jd-card"), { max: 40 });
        await step(page, 1.3);
        await shot(page, "diving-judges");
        await page.close();
    },

    async vault() {
        const page = await boot();
        await startEvent(page, "poleVault");
        await atPhase(page, "name", 1.4);
        await shot(page, "vault-height");
        await atPhase(page, "run", 2.4);
        await shot(page, "vault-run-up");
        await atPhase(page, "ride", 0.62);
        await shot(page, "vault-bend");
        // the top of the flight, with the bar underneath
        await atPhase(page, "fly", 0);
        await until(page, () => window.__game._event?._vault?.t > 0.42, { max: 6 });
        await shot(page, "pole-vault");
        await until(page, () => window.__game.replay.playing, { max: 12 });
        await step(page, 5.2);
        await shot(page, "vault-replay");
        await page.close();
    },

    async highJump() {
        const page = await boot();
        await startEvent(page, "highJump");
        // over the bar, hips first
        await atPhase(page, "fly", 0.78);
        await shot(page, "high-jump");
        await page.close();
    },

    async weightlifting() {
        const page = await boot();
        await startEvent(page, "weightlifting");
        const lift = (phase) => until(page, (p) => { const j = window.__game._event?._lifter; return !!j?.human && j.l.phase === p; }, { max: 160, tap: () => !window.__game._event?._lifter?.human || window.__game._event.naming, arg: phase });
        // on the way up, with the crowd shouting (the stamp for a good one would cover the face)
        await lift("stand");
        await step(page, 1.5);
        await shot(page, "weightlifting");
        await page.close();
    },

    async clays() {
        const page = await boot();
        await startEvent(page, "clays");
        await until(page, () => { const e = window.__game._event; return e?._part === "pairs" && e._phase === "go" && e._range.phase === "fly" && e._range.clays[0].t > 0.7; }, { max: 160, tap: () => !!document.querySelector(".intro-card") });
        await shot(page, "clay-shooting");
        await page.close();
    },

    async rain() {
        // the 100 m on a wet track under the lights: off the line, then in full stride
        let page = await boot();
        await startEvent(page, "sprint", { time: "night", rain: true });
        await until(page, () => window.__game._event?._phase === "race", { max: 90, tap: () => true });
        await step(page, 0.16);
        await shot(page, "cover");
        await step(page, 3.4);
        await shot(page, "rain-sprint");
        await page.close();
        page = await boot();
        await startEvent(page, "javelin", { time: "day", rain: true });
        await atPhase(page, "run", 1.6);
        await shot(page, "rain-javelin");
        await page.close();
    },

    async pages() {
        const page = await boot();
        await page.evaluate(() => window.__screens.championshipStart(window.__game));
        await step(page, 1);
        await page.getByRole("button", { name: "Begin the Games" }).click();
        await step(page, 2.5);
        await shot(page, "summer-games-hub");
        await page.evaluate(() => window.__screens.records(window.__game));
        await step(page, 2);
        await shot(page, "records");
        await page.close();
    },
};

for (const [name, run] of Object.entries(scenes)) {
    if (only.length && !only.includes(name)) continue;
    const t0 = Date.now();
    console.log(`scene ${name}`);
    try {
        await run();
    } catch (e) {
        failed = true;
        console.error(`scene ${name} failed:`, e.message);
    }
    console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await browser.close();
if (failed) process.exitCode = 1;
