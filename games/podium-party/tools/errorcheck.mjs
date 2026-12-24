// An error at any point of an event must hand the player a menu, a short message and their progress.
//   node tools/errorcheck.mjs
import { open, scorer } from "./lib/harness.mjs";

const { check, done } = scorer();
const g = await open();
const { page } = g;
// back at a menu, and the wipe has gone
const menu = () => g.until(() => !!document.querySelector("#ui > .screen:not(.leaving):not([role=dialog]) button") && !window.__game._event && !window.__game._recovering && !document.querySelector(".wipe.on"), { seconds: 60 });
const apology = () => page.evaluate(() => /went wrong|stopped|broke down/i.test(document.body.innerText));

/** Starts Quick Play's sprint and breaks it at `where`. */
async function broken(where, breakIt) {
    await page.evaluate(() => { window.__game.party = false; window.__game.championship = null; window.__screens.eventSelect(window.__game); });
    await g.step(0.5);
    await page.evaluate(() => { window.__game.save.data.medals.gold = 5; window.__game.save.write(); });
    if (where === "setup" || where === "loading") await page.evaluate(breakIt);
    await g.press(/^100m Dash/);
    if (where !== "setup" && where !== "loading") {
        await page.waitForFunction(() => !!window.__game._event, null, { timeout: 60000 });
        await g.step(0.5);
        await page.evaluate(breakIt);
    }
    const back = (await g.until(() => !!document.querySelector("[role=dialog]"), { seconds: 60 })) && (await menu());
    check(back, `${where}: the player is back at a menu`);
    check(await apology(), `${where}: a short message says so`);
    check(await page.evaluate(() => window.__game.save.data.medals.gold === 5), `${where}: progress is intact`);
    check(await page.evaluate(() => (window.__game.log?.entries ?? []).some((e) => /planted/.test(e.message))), `${where}: the error is in the log`);
    await page.evaluate(() => window.__undo?.());
    await g.press(/^(OK|Carry on|Back to the menu)$/i, 2);
}

await broken("the event's script", () => {
    // the next cue in the script throws instead of arriving
    const e = window.__game._event;
    for (const w of e._waiters) w.reject(new Error("planted in the script"));
    e._waiters.length = 0;
});
await broken("the per-frame update", () => { window.__game._event.tick = () => { throw new Error("planted in the update"); }; });
await broken("setup", () => {
    const real = window.__game.athleteFor;
    window.__game.athleteFor = () => { throw new Error("planted in setup"); };
    window.__undo = () => { window.__game.athleteFor = real; };
});
await broken("loading", () => {
    const real = window.__game.setVenue;
    let n = 0;
    window.__game.setVenue = function (v) { if (n++ === 0) return Promise.reject(new Error("planted while loading")); return real.call(this, v); };
    window.__undo = () => { delete window.__game.setVenue; };
});

// a championship offers the event again
await page.evaluate(() => window.__screens.championshipStart(window.__game));
await g.step(0.5);
await g.press(/Begin the Games/);
await g.press(/^Next:/);
await page.waitForFunction(() => !!window.__game._event, null, { timeout: 60000 });
await g.step(0.5);
await page.evaluate(() => { window.__game._event.tick = () => { throw new Error("planted in the Games"); }; });
await g.until(() => !!document.querySelector("[role=dialog]"), { seconds: 60 });
await menu();
check(await page.evaluate(() => window.__game.championship?.index === 0 && !!window.__game.save.data.games), "Summer Games: the Games is still there, at the same event");
check(await g.press(/play .*again|replay|try .*again/i, 5), "Summer Games: it offers to play that event again");
check(await g.until(() => !!window.__game._event, { seconds: 10 }), "Summer Games: and that starts it");

// two quick presses, and another ticket's, before the wipe has covered the screen
await page.evaluate(() => {
    const w = window.__game;
    w.endEvent();
    w.enterMenus();
    window.__starts = 0;
    const real = w.runEvent;
    w.runEvent = function (...a) { window.__starts++; return real.apply(this, a); };
    window.__screens.eventSelect(w);
});
await g.step(0.5);
await page.evaluate(() => {
    const ticket = (name) => [...document.querySelectorAll("#ui > .screen:not(.leaving) [data-nav]")].find((b) => b.textContent.includes(name));
    ticket("Long Jump").click();
    ticket("Long Jump").click();
    ticket("Hammer").click();
});
await g.step(0.5);
check(await page.evaluate(() => window.__starts === 1), "pressing twice on an event starts it once");
check(await g.until(() => window.__game._event?.info.id === "longJump", { seconds: 10 }), "and it is the one that was pressed");
check(g.errors.length === 0, `nothing escaped as an unhandled error${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await done(g.browser);
