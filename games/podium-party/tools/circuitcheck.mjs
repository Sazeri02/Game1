// Goes round one day's Sunset Circuit in a browser: quits a stage, reloads on a results board, runs
// all three, copies the result, reads the boards, and is still there at midnight. The rules themselves
// (a year of routes, the targets, the scoring, the streak) are tests/circuit.test.ts.
//   node tools/circuitcheck.mjs
import assert from "node:assert/strict";
import { gameURL, launch } from "./lib/harness.mjs";

const browser = await launch();
const done = (what) => console.log(`✔ ${what}`);
try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 576 } });
    const page = await context.newPage();
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
        if (m.type() === "error" && !m.text().includes("404")) errors.push(m.text());
    });
    await page.addInitScript(() => {
        window.__copied = [];
        Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => void window.__copied.push(text) } });
    });
    const noon = (day) => page.clock.setFixedTime(new Date((day + 0.5) * 86400000));
    // (the page has the rules; the day is found with them)
    let day = 20_999;
    await noon(day);
    const screen = page.locator(".screen:not(.leaving)");
    const step = (s) => page.evaluate((s) => window.__game.advance(s, 1 / 30, false), s);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("podium-party-save-v1")));
    const daily = (fn, arg) => page.evaluate(([fn, arg]) => new Function("C", "arg", `return (${fn})(C, arg)`)(window.__daily, arg), [String(fn), arg]);
    const press = async (name) => {
        await screen.getByRole("button", { name, exact: true }).click();
        await step(0.4);
    };
    const open = async () => {
        await page.goto(gameURL + "/?manual=1&bot=1&quality=low&steam=mock", { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => window.__game && !document.getElementById("loading"));
        await page.keyboard.press("Enter");
        await step(0.5);
    };
    await open();
    day = await daily((C) => { for (let d = 21_000; ; d++) if (C.routeOf(d).rule === "fast" && C.weekday(d) === 6 && !C.routeOf(d).events.includes("relay")) return d; });
    await noon(day);
    const route = await daily((C, day) => C.routeOf(day), day);
    const recording = await page.evaluate(() => {
        const g = window.__game;
        g.save.data.settings.replays = false;
        g.replay.begin([g.athleteFor(g.playerCompetitor())]);
        g.save.data.settings.replays = true;
        return g.replay.recording;
    });
    assert.equal(recording, false, "Disabling replays should stop recording");
    await press("Quick play");
    await press("Night");
    await press("Back");
    await press("Summer Games");
    await press("Begin the Games");
    const checkpoint = (await stored()).games;
    assert.equal(checkpoint.results.length, 0);
    await open();
    assert.equal(await page.evaluate(() => window.__game.sessionTime), "night");
    await press("Sunset Circuit");
    const start = async (index) => {
        await press("Start event");
        await page.waitForFunction((id) => window.__game._event?.info.id === id, route.events[index]);
        const on = await page.evaluate(() => { const g = window.__game; return { mood: g.mood.current, wet: g.wet, goal: g.hud.circuitGoal, pace: g.house.pace }; });
        assert.equal(on.mood, route.hours[index]);
        assert.equal(on.wet, route.wet[index]);
        assert.equal(on.pace, 1.1, "the day's rule is on");
        assert.ok(on.goal);
    };
    await press("Double points");
    await start(0);
    const frozen = await page.evaluate(async () => {
        const g = window.__game;
        const event = g._event;
        const at = event.time;
        g.pause();
        const quitting = g.quitEvent();
        await g.advance(0.1, 1 / 30, false);
        await quitting;
        return event.time === at && !g.eventActive;
    });
    assert.ok(frozen, "Quitting must freeze the attempt throughout the wipe");
    await step(1);
    assert.equal((await stored()).circuit.legs.length, 0);
    done("the time of day is saved, the Games are left alone, and quitting gives the double back");
    for (const [index, id] of route.events.entries()) {
        if (!index) {
            await press(/^Bronze/);
            await press("Double points");
        } else {
            assert.ok(await screen.locator(".sc-double").isDisabled());
        }
        await start(index);
        for (let i = 0; i < 900; i++) {
            if (await screen.locator(".circuit-score").count()) break;
            if (i % 6 === 0) {
                const key = i % 12 ? "Space" : "Enter";
                await page.keyboard.down(key);
                await step(0.05);
                await page.keyboard.up(key);
            }
            await step(0.25);
        }
        await page.keyboard.press("Escape");
        await step(0.1);
        assert.equal(await page.evaluate(() => window.__game._paused), false, "Results cannot be paused");
        const saved = await stored();
        const { legs } = saved.circuit;
        assert.equal(legs.length, index + 1);
        assert.equal(legs[index].boost, index === 0);
        assert.equal(legs[index].tier, index === 0 ? "Bronze" : "Silver");
        assert.deepEqual(saved.games, checkpoint);
        const line = await screen.locator(".circuit-score").textContent();
        const total = await daily((C, card) => C.circuitTotal(card), saved.circuit);
        assert.ok(line.includes(total.toLocaleString("en-GB") + " total"), line);
        console.log(`  ${id}, ${route.hours[index]}${route.wet[index] ? ", rain" : ""}: ${line}`);
        if (index === 0) {
            await open();
            await press("Sunset Circuit");
        } else await press("Continue");
        await screen.locator(".sc-ticket").waitFor();
    }
    const finished = (await stored()).circuit;
    const total = await daily((C, card) => C.circuitTotal(card), finished);
    assert.equal(finished.completed, 1);
    assert.equal(finished.record, total);
    assert.equal(finished.week.days[6], total);
    assert.deepEqual(finished.streak, { n: 1, longest: 1, last: day, spared: false });
    done("the result survives a reload, and the double is spent once");

    await press("Copy result");
    const [text] = await page.evaluate(() => window.__copied);
    assert.equal(text.split("\n").length, 7);
    assert.ok(text.includes("The tape runs fast") && text.includes(total.toLocaleString("en-GB")) && !/https?:|@/.test(text));
    console.log(text.replace(/^/gm, "    "));
    const boards = await page.evaluate(() => window.__platform.services.marks);
    const [today, week] = [Object.keys(boards).find((b) => /^daily_\d+_\d+$/.test(b)), Object.keys(boards).find((b) => /_week_/.test(b))];
    assert.equal(boards[today].score, total);
    assert.ok(await daily((C, [day, b]) => C.honest(day, b.score, b.details), [day, boards[today]]), "what went up adds up");
    assert.equal(boards[week].score, total);
    await press("Scores");
    await press("Everybody");
    const names = await screen.locator(".who").allTextContents();
    assert.ok(names.includes("Player One") && names.length >= 5);
    assert.ok(!names.includes("The Vicar"), "a score of 99,999 is not printed");
    assert.equal(await screen.locator(".rk").first().textContent(), "1");
    await screen.getByRole("tab", { name: "This week" }).click();
    await step(0.4);
    assert.ok(!(await screen.locator(".who").allTextContents()).includes("The Vicar"));
    await press("Back");
    done("the result copies as text, goes on both boards, and an impossible one is left off them");

    await press("Play again");
    const next = (await stored()).circuit;
    assert.equal(next.legs.length, 0);
    assert.equal(next.best, finished.record);
    assert.equal(next.completed, 1);
    // Leave the picker open over midnight. A stale target must never start an event.
    await press("Double points");
    await page.clock.setFixedTime(new Date((day + 1) * 86400000));
    await press("Start event");
    const tomorrow = (await stored()).circuit;
    assert.deepEqual(tomorrow, await daily((C, [day, card]) => C.dailyCard(day, card), [day + 1, next]));
    assert.deepEqual(tomorrow.week.days, [0, 0, 0, 0, 0, 0, 0], "Monday starts a new week");
    assert.equal(tomorrow.streak.n, 1);
    assert.equal(await page.evaluate(() => window.__game.eventActive), false);
    assert.equal(await screen.locator(".sc-double").getAttribute("aria-pressed"), "false");
    assert.deepEqual((await stored()).games, checkpoint);
    done("an open page changes its targets at midnight, and never runs yesterday's");

    // wider timing is allowed, counts at home, and is not posted
    await page.evaluate(() => { const g = window.__game; g.save.data.settings.timing = 1; g.brisk = "all"; });
    const before = await page.evaluate(() => JSON.stringify(window.__platform.services.marks));
    await press("Start event");
    for (let i = 0; i < 400 && !(await screen.locator(".circuit-score").count()); i++) await step(1);
    assert.equal((await stored()).circuit.helped, true);
    assert.equal(await page.evaluate(() => JSON.stringify(window.__platform.services.marks)), before);
    done("a circuit run with wider timing stays in the player's own book");
    assert.deepEqual(errors, []);
} finally {
    await browser.close();
}
