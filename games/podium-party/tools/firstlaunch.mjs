// Somebody's first evening, with real key presses: a clean save, the title, the flashing-lights note and
// the opening race. The clock is game time from the first press. Three newcomers: one with an ear for the
// beat, one who is 90 ms out and misses a third, and one who puts the keyboard down after the title.
//   node tools/firstlaunch.mjs [--shots dir] [--size 1280x800]
import { mkdirSync } from "node:fs";
import { launch } from "./browser.mjs";
import { open, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const shots = opt("--shots");
const [width, height] = (opt("--size") ?? "1280x800").split("x").map(Number);
if (shots) mkdirSync(shots, { recursive: true });
const browser = await launch();
const { check, done } = scorer();

for (const who of ["tidy", "clumsy", "absent"]) {
    console.log(`\n${who}`);
    const g = await open({ browser, query: `manual=1&notes=1&first=1&quality=${shots ? "medium" : "low"}`, viewport: { width, height } });
    const { page } = g;
    const pic = async (name) => {
        if (shots && who === "tidy") await page.screenshot({ path: `${shots}/${name}.png` });
    };
    const key = async (k) => {
        await page.keyboard.down(k);
        await g.step(1 / 30);
        await page.keyboard.up(k);
        await g.step(1 / 30);
    };
    const t0 = await page.evaluate(() => window.__game._clock);
    const clock = async () => (await page.evaluate(() => window.__game._clock)) - t0;
    await g.step(0.3);
    check(/flashing lights/i.test(await g.text()), "says its piece about flashing lights");
    await key("Enter");
    // reading time: the clock counts it, as a person would
    await g.step(1);
    check(await page.evaluate(() => !!document.querySelector(".title-screen")), "back on the title");
    await key("Enter");
    const running = await g.until(() => { const e = window.__game._event; return !!e?._runners && e._humans[0].ribbon; }, { seconds: 20, each: 1 / 15 });
    const warm = await clock();
    check(running, `on the track and jogging after ${warm.toFixed(1)} s`);
    check(!(await page.evaluate(() => document.querySelector(".intro-card"))), "nothing to read first");
    await g.step(1.2, true);
    await pic("1-lesson");

    /** Runs the page's own hand: taps the foot asked for, `off` seconds out, missing `miss` of them. */
    await page.evaluate(([off, miss]) => {
        const g = window.__game;
        let beat = 0;
        let runner = null;
        let n = 0;
        const send = (k, type) => window.dispatchEvent(new KeyboardEvent(type, { code: k, key: k, bubbles: true }));
        const up = [];
        g.frameHooks.add(() => {
            const e = g._event;
            while (up.length && up[0].at <= g._clock) send(up.shift().k, "keyup");
            if (!e?._runners || off === null) return;
            const legs = window.__legs ?? e._humans[0].stride;
            if (!legs) return;
            if (legs !== runner) (runner = legs), (beat = 0);
            const next = legs.nextBeat();
            if (next <= beat || (legs.steps - next) / legs.cadence < off * (next % 2 ? 1 : -1) - 1 / 120) return;
            beat = next;
            if (++n % 3 === 0 && miss) return;
            const k = legs.suggested(next) === "left" ? "ArrowLeft" : "ArrowRight";
            send(k, "keydown");
            up.push({ at: g._clock + 0.05, k });
        });
    }, who === "tidy" ? [0.02, false] : who === "clumsy" ? [0.09, true] : [null, false]);
    const gun = await g.until(() => window.__game._event?._phase === "race", { seconds: 40, each: 1 / 15 });
    const away = await clock();
    check(gun && away < 30, `the gun after ${away.toFixed(1)} s (the brief: under 30)`);
    await g.step(4, true);
    await pic("2-race");
    let out = false;
    for (let t = 0; t < 60 && !out; t++) {
        await g.step(1);
        out = await page.evaluate(() => !!document.querySelector(".score-screen"));
        if (t === 5) await pic("3-finish");
    }
    await g.step(1, true);
    await pic("4-results");
    const row = await page.evaluate(() => {
        const e = window.__game._event;
        const me = e._humans[0];
        return { place: e._finishOrder.indexOf(me) + 1, time: me.time, behind: me.time - e._finishOrder[0].time, false: me.falseStarts, booth: true };
    });
    const by = who === "tidy" ? 2 : who === "clumsy" ? 4 : 8;
    check(out && row.place <= by, `finished ${row.place} of 8 in ${row.time.toFixed(2)} s, ${row.behind.toFixed(2)} s off the winner`);
    check(!row.false, "no false starts to be told off for");
    check(await g.press(/^Continue$/), "Continue");
    await g.until(() => !!document.querySelector(".main-menu"), { seconds: 40 });
    if (!(await page.evaluate(() => !!document.querySelector(".main-menu")))) await key("Enter");
    check(await page.evaluate(() => !!document.querySelector(".main-menu")), "and on to the menu");
    await g.boot("manual=1&notes=1&first=1&quality=low");
    await g.step(0.3);
    await key("Enter");
    await g.step(1);
    check(await page.evaluate(() => !!document.querySelector(".main-menu")), "the second evening opens on the menu");
    check(!g.errors.length, `no errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
    await g.context.close();
}
await done(browser);
