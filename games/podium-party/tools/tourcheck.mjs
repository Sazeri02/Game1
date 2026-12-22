// Exercise the live card picker and a whole Rival Tour series in one isolated browser.
import assert from "node:assert/strict";
import { gameURL, launch } from "./browser.mjs";

const browser = await launch();
try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
        if (m.type() === "error" && !m.text().includes("404")) errors.push(m.text());
    });
    const step = (s) => page.evaluate((s) => window.__game.advance(s, 1 / 30, false), s);
    const screen = page.locator(".screen:not(.leaving)");
    const press = async (text) => {
        await screen.getByRole("button", { name: text, exact: true }).click({ timeout: 60000 });
        await step(0.4);
    };
    const boot = async () => {
        // The game owns its ready signal below. Page load can include delayed
        // font and worker requests when several WebGL tests share a CPU.
        await page.goto(`${gameURL}/?manual=1&bot=1&quality=low`, { waitUntil: "domcontentloaded", timeout: 120000 });
        await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
        await page.keyboard.press("Enter");
        await step(0.4);
        await press("Rival tour");
    };
    await boot();
    // Pruning a previous field must leave the shared skin, parts and shoes
    // attached to every remaining athlete, even if they are currently hidden.
    const retention = await page.evaluate(() => {
        const g = window.__game;
        const player = g.playerCompetitor();
        const kept = g.athleteFor(player);
        const other = g.athleteFor({ ...player, id: "roster-probe" });
        const shared = new Set(other.meshes.map((m) => m.material).filter(Boolean));
        const before = kept.meshes.filter((m) => shared.has(m.material)).map((m) => [m, m.material]);
        g.disposeAthlete("roster-probe");
        return { count: before.length, lost: before.filter(([m, mat]) => m.material !== mat || !g.scene.materials.includes(mat)).length };
    });
    assert.ok(retention.count > 0);
    assert.equal(retention.lost, 0);
    console.log(`Roster change retained all ${retention.count} shared mesh materials`);
    await press("Adaeze Okafor");
    assert.equal(await screen.locator("h1").innerText().then((v) => v.toLowerCase()), "adaeze okafor");
    await press("Dario Vance");
    // once round every event that isn't the opener or the decider
    const switches = await page.evaluate(() => window.__game.eventIds().length - 2);
    for (let i = 0; i < switches; i++) {
        const labels = await screen.locator(".tour-leg strong").allTextContents();
        assert.equal(new Set(labels).size, 3);
        assert.equal(labels[0], "100m");
        await press("Switch your event");
    }
    await press("Easy");
    await press("Challenge");
    for (const id of ["sprint", "hurdles", "longJump"]) {
        await page.waitForFunction((id) => window.__game._event?.info.id === id, id);
        for (let i = 0; i < 500; i++) {
            if (await screen.locator(".results").count()) break;
            // A stray Space while hurdling makes the human jump early. Let the
            // bot play its own attempts. Only dismiss cards and advance rivals.
            if (i % 4 === 0) {
                const key = await page.evaluate(() => {
                    const e = window.__game._event;
                    if (e?.offering) return "ArrowRight";
                    if (e?._jump?.c?.isPlayer && !["wait", "done"].includes(e._jump.phase)) return null;
                    if (e?._runners && !["pre", "post", "results"].includes(e._phase)) return null;
                    return "Space";
                });
                if (key) await page.keyboard.press(key);
            }
            await step(0.25);
        }
        await press("Continue");
        await screen.locator(".tour-score").waitFor({ timeout: 60000 });
        console.log(id, await screen.locator(".tour-score").textContent());
        if (await screen.getByText("Choose rival", { exact: true }).count()) break;
        await press(id === "sprint" ? "Play Hurdles" : "Play Long Jump");
    }
    // The bot can lose a series. The saved stamp must match the actual score.
    const score = await screen.locator(".tour-score b").textContent();
    assert.equal(await screen.locator(".tour-stamp").count(), score.startsWith("2") ? 1 : 0);
    await press("Choose rival");
    // Feed the results screen equal times, a DNF by the rival and then a winning
    // distance. The third leg must be necessary, and higher is better there.
    await page.evaluate(() => {
        const g = window.__game;
        const marks = [[10, 10], [15, NaN], [7.9, 7.7]];
        g.runEvent = async (eventId, field) => {
            const [a, b] = marks.shift();
            const rows = field.slice(0, 2).map((competitor, i) => ({
                competitor, rank: a === b ? 1 : i + 1, value: i ? b : a, display: String(i ? b : a),
            }));
            return { eventId, rows, playerRow: rows[0], stats: {}, newRecord: false, personalBest: false };
        };
    });
    await press("Hard");
    for (const [start, expected] of [["Challenge", "0 – 0"], ["Play Hurdles", "1 – 0"], ["Play Long Jump", "2 – 0"]]) {
        await press(start);
        await press("Continue");
        await screen.locator(".tour-score").waitFor();
        assert.equal(await screen.locator(".tour-score b").textContent(), expected);
    }
    assert.equal(await screen.locator(".tour-stamp").textContent(), "hard");
    await boot();
    assert.equal(await screen.locator(".tour-stamp").textContent(), "hard");
    await press("Challenge");
    await page.waitForFunction(() => !!window.__game._event);
    await page.keyboard.press("Escape");
    await step(0.1);
    await press("Quit event");
    await screen.locator(".tour-flags").waitFor({ timeout: 60000 });
    assert.deepEqual(errors, []);
    console.log("Rival Tour picker, series, stamp, reload and quit passed");
} finally {
    await browser.close();
}
