// The whole game with one device and nothing else: a full Quick Play, a Summer Games event, a new
// name and a change of volume, all with a pad, then all with a keyboard. No bot, no mouse, and no
// button on screen that the player is not holding.
//   node tools/devicecheck.mjs [pad,keyboard] [--shots dir]
import { mkdirSync } from "node:fs";
import { fakePads, launch, open, padDriver, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const kinds = (args[0] && !args[0].startsWith("--") ? args[0] : "pad,keyboard").split(",");
const shots = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });
const { check, done } = scorer();
const browser = await launch();

/** The four directions, yes, no and the race buttons, as each device has them. */
const KEYS = { UP: "ArrowUp", DOWN: "ArrowDown", LEFT: "ArrowLeft", RIGHT: "ArrowRight", A: "Enter", B: "Escape", left: "ArrowLeft", right: "ArrowRight", action: "Space" };
const PAD = { left: "LEFT", right: "RIGHT", action: "X" };

for (const kind of kinds) {
    console.log(`— ${kind}`);
    const g = await open({ browser, query: "manual=1&notes=1&quality=low", viewport: { width: 1280, height: 800 }, init: fakePads });
    const { page } = g;
    const pad = padDriver(g);
    const usePad = kind === "pad";
    if (usePad) await pad.plug(0);
    else {
        pad.tap = async (name, _i, hold = 0.07) => {
            await page.keyboard.down(KEYS[name] ?? name);
            await g.step(hold);
            await page.keyboard.up(KEYS[name] ?? name);
            await g.step(0.07);
        };
    }
    /** Every cap on the screen must be one this player has. */
    const wrong = [];
    let seen = 0;
    const look = async (where) => {
        const caps = await page.evaluate(() => [...document.querySelectorAll(".keycap")].filter((e) => !e.classList.contains("holds") && e.offsetParent !== null && !e.closest(".leaving, .rebind")).map((e) => ({ text: e.textContent.trim() || e.getAttribute("aria-label") || "", pad: e.classList.contains("pad") })));
        seen += caps.length;
        for (const c of caps) if (c.pad !== usePad) wrong.push(`${where}: ${c.text}`);
        const words = (await page.evaluate(() => [...document.querySelectorAll("#ui *")].filter((e) => !e.closest(".typewriter, .leaving") && e.children.length === 0 && e.offsetParent).map((e) => e.textContent).join(" "))).match(usePad ? /\b(space ?bar|press space|shift|enter key|esc)\b/i : /\b(LB|RB|press A\b|select button)\b/i);
        if (words) wrong.push(`${where}: "${words[0]}"`);
        if (shots) {
            await page.evaluate(() => window.__game.advance(1 / 30, 1 / 30, true));
            await page.screenshot({ path: `${shots}/${kind}-${where.replace(/\W+/g, "-")}.png` });
        }
    };
    const here = () => g.text();
    const pick = async (re, where) => {
        const ok = await pad.pick(re);
        if (!ok) check(false, `${where}: could not reach ${re} (on screen: ${(await here()).slice(0, 120)})`);
        return ok;
    };
    /** Runs the race as a person would, from what is on the ribbon, through this device's own buttons. */
    const race = async () => {
        await page.waitForFunction(() => !!window.__game._event, null, { timeout: 90000 });
        await g.step(0.5);
        await look("intro card");
        for (let i = 0; i < 90 && !(await page.evaluate(() => window.__game._event?._phase === "set")); i++) {
            // hurry through the card, the warm-up and the introductions
            await pad.tap("A", 0, 0.05);
            if (i === 4) await look("before the start");
            await g.step(0.15);
        }
        await look("set");
        return page.evaluate(async ([usePad, PAD, KEYS]) => {
            const w = window.__game;
            const press = (b, down) => (usePad ? window.__pads.set(0, PAD[b], down) : window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code: KEYS[b], bubbles: true, cancelable: true })));
            const dt = 1 / 60;
            const held = {};

            const set = (b, down) => { if (!!held[b] !== down) { held[b] = down; press(b, down); } };
            let react = 0;
            let waited = 0;
            let last = -1;
            for (let t = 0; t < 40; t += dt) {
                const ev = w._event;
                if (!ev || ev._finished) break;

                const me = ev._runners?.find((r) => r.c.isPlayer);
                waited = ev._phase === "set" ? waited + dt : 0;
                // somebody jumped the gun: from the top
                if (ev._phase !== "race") react = 0;
                // sit up late, so as not to be left holding it, and let go on the gun
                if (ev._phase === "set") set("action", waited > 1.35);
                else if (ev._phase === "race") {
                    react += dt;
                    const st = me.stride;
                    set("action", react < 0.16 || (react > 0.24 && st.speed < 7.3 && react < 5));
                    const beat = st.nextBeat();
                    const due = (beat - st.steps) / st.cadence;
                    const side = st.suggested(beat);
                    set("left", false);
                    set("right", false);
                    if (me.started && due < dt / 2 && beat !== last) {
                        set(side, true);
                        last = beat;
                    }
                }
                await w.advance(dt, dt, false);
            }
            for (const b of ["left", "right", "action"]) set(b, false);
            await w.advance(0.1, dt, false);
            return true;
        }, [usePad, PAD, KEYS]);
    };
    const toResults = async () => {
        for (let i = 0; i < 120 && !/final/i.test(await here()); i++) {
            await g.step(0.5);
            if (i > 12) await pad.tap("A");
        }
        await g.step(0.6);
        await look("results");
        return page.evaluate(() => [...document.querySelectorAll(".standings tr.player .mk")].map((e) => e.querySelector("[aria-label]")?.getAttribute("aria-label"))[0]);
    };

    await g.step(0.6);
    // the note about flashing lights comes first, and answers to this device too
    check(/before the gates open/i.test(await here()), "the first launch opens with the note about flashing lights");
    if (usePad) await pad.tap("LEFT"), await pad.tap("RIGHT");
    await pad.tap("A");
    await g.step(0.4);
    await look("title");
    await pad.tap("A");
    await g.step(0.5);
    check(/quick play/i.test(await here()), "the title starts");

    // ---- Quick Play, from the menu to the podium and back
    await pick(/^Quick play$/i, "main menu");
    await g.step(0.4);
    await look("quick play");
    await pick(/^100m/i, "quick play");
    await race();
    const mark = await toResults();
    check(parseFloat(mark) > 9 && parseFloat(mark) < 13, `a Quick Play 100 m runs from the menu to the results (${mark} s)`);
    await pad.tap("A");
    const at = (sel) => page.evaluate((sel) => !window.__game._event && !window.__game._ceremony && !!document.querySelector(`${sel}:not(.leaving)`), sel);
    /** On through a ceremony: a press, a look, never a press more than is needed. */
    const onTo = async (sel) => {
        for (let i = 0; i < 80 && !(await at(sel)); i++) {
            if (i % 3 === 2 && (await page.evaluate(() => !!window.__game._ceremony))) await pad.tap("A");
            await g.step(0.5);
        }
        await g.step(0.6);
        return at(sel);
    };
    check(await onTo(".quick-play"), "and through the ceremony, back to Quick Play");
    await pad.tap("B");
    await g.step(0.4);

    // ---- a new name
    await pick(/^My athlete$/i, "main menu");
    await g.step(0.3);
    await pick(/^Athlete name$/i, "my athlete");
    await g.step(0.2);
    await look("naming");
    if (usePad) {
        await pad.walk(/^Rub out/);
        for (let i = 0; i < 16; i++) await pad.tap("A");
        for (const c of ["m", "o"]) await pick(new RegExp(`^${c}$`, "i"), "the printed keyboard");
        await pick(/^That/, "naming");
    } else {
        await page.keyboard.press("Control+A");
        await page.keyboard.type("Mo");
        await page.keyboard.press("Enter");
    }
    await g.step(0.3);
    check((await page.evaluate(() => window.__game.save.data.profile.name)) === "Mo", "the athlete is renamed");
    await pad.tap("B");
    await g.step(0.4);

    // ---- the volume
    await pick(/^Settings$/i, "main menu");
    await g.step(0.3);
    await pick(/^Audio$/i, "settings");
    await pad.walk(/^Overall/);
    const loud = () => page.evaluate(() => window.__game.save.data.settings.master);
    const before = await loud();
    for (let i = 0; i < 4; i++) await pad.tap("LEFT");
    check((await loud()) < before - 0.15, `the volume goes from ${before.toFixed(2)} to ${(await loud()).toFixed(2)}`);
    await look("settings");
    await pad.tap("B");
    await g.step(0.4);

    // ---- one event of the Summer Games
    await pick(/^(New )?Summer Games$/i, "main menu");
    await g.step(0.3);
    await pick(/^Begin the Games$/i, "summer games");
    await g.step(0.5);
    await look("the schedule");
    await pick(/^(Next|Start|First)/i, "the schedule");
    await race();
    const games = await toResults();
    check(parseFloat(games) > 9 && parseFloat(games) < 13, `the first event of the Summer Games (${games} s)`);
    await pad.tap("A");
    await onTo(".screen");
    check((await page.evaluate(() => window.__game.save.data.games?.results.length)) === 1, "is kept in the save");
    // the pause menu, on the way out
    check(seen > 12 && wrong.length === 0, `every button on screen is one they are holding (${seen} seen)${wrong.length ? `; wrong: ${[...new Set(wrong)].slice(0, 6).join(" | ")}` : ""}`);
    check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
    await g.context.close();
}
await done(browser);
