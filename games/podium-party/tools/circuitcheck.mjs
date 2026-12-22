// node --import tsx tools/circuitcheck.mjs [--rules-only]
// Exercise one full daily route including a quit, split save and reload on results.
import assert from "node:assert/strict";
import { AWARDS, TIERS, STAGES, VAULT_DAY, dailyEvents, dailyCard, circuitPoints, targetMark, bankLeg, circuitTotal } from "../src/game/circuitRules.ts";
import { gameURL, launch } from "./browser.mjs";

const day = 20799; // archery, swimming, hurdles
// the last block of sixteen before the pole vault joined, and the first of twenty with it
const before = VAULT_DAY - 16;
const routes = Array.from({ length: 16 }, (_, i) => dailyEvents(before + i));
assert.equal(new Set(routes.map((route) => route.join())).size, 16);
assert.deepEqual(dailyEvents(before - 16), routes[0]);
assert.equal(new Set(routes.flat()).size, 8);
const later = Array.from({ length: 20 }, (_, i) => dailyEvents(VAULT_DAY + i));
assert.equal(new Set(later.map((route) => route.join())).size, 20);
assert.deepEqual(dailyEvents(VAULT_DAY + 20), later[0]);
assert.equal(new Set(later.flat()).size, 9);
for (const [i, route] of [...routes, ...later].entries()) {
    const card = dailyCard(before + i);
    for (const id of route) {
        const timed = ["swim", "hurdles", "sprint", "relay"].includes(id);
        const worse = timed ? 1 : -1;
        for (const tier of TIERS) {
            const target = targetMark(id, tier);
            const score = (mark, boost = false) => circuitPoints(id, { tier, boost, mark });
            assert.equal(score(target), AWARDS[tier]);
            assert.equal(score(target - worse, true), 2 * AWARDS[tier]);
            assert.equal(score(target + worse, true), 0);
            if (id !== "archery") {
                assert.equal(score(target + 0.004 * worse), AWARDS[tier]);
                assert.equal(score(target + 0.006 * worse), 0);
            }
            for (const mark of [null, NaN, Infinity]) assert.equal(score(mark), 0);
        }
        bankLeg(card, { tier: "Gold", boost: id === route[1], mark: targetMark(id, "Gold") });
    }
    assert.equal(card.best, 2000);
    assert.equal(card.completed, 1);
    assert.throws(() => bankLeg(card, { tier: "Gold", boost: false, mark: null }));
    assert.deepEqual(dailyCard(card.day + 1, card), { ...card, day: card.day + 1, best: null, legs: [] });
}
const miss = { tier: "Bronze", boost: true, mark: null };
const card = dailyCard(day);
bankLeg(card, miss);
assert.throws(() => bankLeg(card, miss));
assert.deepEqual(dailyCard(day, { ...card, legs: [miss, miss] }).legs, []);
assert.deepEqual(dailyCard(day, { ...card, legs: [null] }).legs, []);
console.log("16 + 20 daily routes, scoring boundaries, misses, double, rollover and invalid saves passed");
if (process.argv.includes("--rules-only")) process.exit(0);

const today = dailyEvents(day);
const browser = await launch();
try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 576 } });
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
        if (m.type() === "error" && !m.text().includes("404")) errors.push(m.text());
    });
    await page.clock.setFixedTime(new Date((day + 0.5) * 86400000));
    const screen = page.locator(".screen:not(.leaving)");
    const step = (s) => page.evaluate((s) => window.__game.advance(s, 1 / 30, false), s);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("podium-party-save-v1")));
    const press = async (name) => {
        await screen.getByRole("button", { name, exact: true }).click();
        await step(0.4);
    };
    const open = async () => {
        await page.goto(gameURL + "/?manual=1&bot=1&quality=low", { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => window.__game && !document.getElementById("loading"));
        await page.keyboard.press("Enter");
        await step(0.5);
    };
    await open();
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
        await page.waitForFunction((id) => window.__game._event?.info.id === id, today[index]);
        assert.equal(await page.evaluate(() => window.__game.mood.current), STAGES[index]);
        assert.ok(await page.evaluate(() => window.__game.hud.circuitGoal));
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
    console.log("Quick Play time saved, separate tournament preserved, quit refunded the double");
    for (const [index, id] of today.entries()) {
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
        assert.equal(saved.circuit.legs.length, index + 1);
        assert.equal(saved.circuit.legs[index].boost, index === 0);
        assert.equal(saved.circuit.legs[index].tier, index === 0 ? "Bronze" : "Silver");
        assert.deepEqual(saved.games, checkpoint);
        const line = await screen.locator(".circuit-score").textContent();
        assert.ok(line.includes(circuitTotal(saved.circuit) + " total"));
        console.log(id, STAGES[index], line);
        if (index === 0) {
            await open();
            await press("Sunset Circuit");
        } else await press("Continue");
        await screen.locator(".sc-ticket").waitFor();
    }
    const finished = (await stored()).circuit;
    assert.equal(finished.completed, 1);
    assert.equal(finished.record, circuitTotal(finished));
    await press("Play again");
    const next = (await stored()).circuit;
    assert.equal(next.legs.length, 0);
    assert.equal(next.best, finished.record);
    assert.equal(next.completed, 1);
    console.log("Circuit result survives reload, double spent only once, score retained on restart");
    // Leave the picker open over midnight. A stale target must never start an event.
    await press("Double points");
    await page.clock.setFixedTime(new Date((day + 1) * 86400000));
    await press("Start event");
    const tomorrow = (await stored()).circuit;
    assert.deepEqual(tomorrow, dailyCard(day + 1, next));
    assert.equal(await page.evaluate(() => window.__game.eventActive), false);
    assert.equal(await screen.locator(".sc-double").getAttribute("aria-pressed"), "false");
    assert.deepEqual((await stored()).games, checkpoint);
    assert.deepEqual(errors, []);
    console.log("Open picker resets the chosen target and double at midnight UTC");
} finally {
    await browser.close();
}
