// 1920x1080 feature shots the bot never shows: the screens a human sees before and during a
// verb. Archery (sight windage dialled, the beat and the lull at full draw), the Dive Sheet, and
// the Crowd stripe banked and ready to call SHOWTIME; a field event's rival inset and ghost.
//
//   node tools/features.mjs [--out tools/out/features] [--only archery,dive,showtime,ghost]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const out = resolve(opt("out", "tools/out/features"));
const only = opt("only", "").split(",").filter(Boolean);
const want = (k) => !only.length || only.includes(k);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
    if (m.type() === "error" && !/404|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300));
});
await page.goto(`${opt("url", "http://127.0.0.1:5173")}/?manual=1`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 240000 });
await page.evaluate(() => window.__game.audio.unlock());
const adv = (s, render = false) => page.evaluate(([s, r]) => window.__game.advance(s, 1 / 30, r), [s, render]);
const shot = async (name) => {
    await adv(0.04, true);
    await page.waitForTimeout(120);
    await page.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 90 });
    console.log("shot", `${out}/${name}.jpg`);
};
const tap = async (key) => {
    await page.keyboard.down(key);
    await adv(0.05);
    await page.keyboard.up(key);
    await adv(0.05);
};
/** Steps the game until `fn` (evaluated in the page) is true; false after `limit` seconds. */
const until = async (fn, limit = 40, render = false) => {
    for (let t = 0; t < limit; t += 0.1) {
        if (await page.evaluate(fn)) return true;
        await adv(0.1, render);
    }
    return false;
};
const start = async (ev) => {
    await page.evaluate((ev) => {
        const g = window.__game;
        g.runEvent(ev, [g.playerCompetitor(), ...g.makeOpponents(7, 1234)]);
    }, ev);
    await page.waitForFunction(() => !!window.__game._event, null, { timeout: 60000 });
    await adv(1);
    await tap("Enter"); // past the event card
};

if (want("archery")) {
    await start("archery");
    if (!(await until(() => window.__game._event._shot?.phase === "ready"))) console.log("archery: no ready phase");
    await adv(1.6);
    // dial two clicks right into the wind
    await page.keyboard.down("ArrowRight");
    await adv(0.45);
    await page.keyboard.up("ArrowRight");
    await shot("archery-sight");
    await page.keyboard.down("Space");
    await until(() => window.__game._event._shot?.phase === "aim");
    await until(() => {
        const s = window.__game._event._shot;
        return s.hold > 0.5 && s.beat % 1 < 0.08;
    });
    await shot("archery-beat");
    await until(() => window.__game._event._shot.lull && window.__game._event._shot.calm > 0.6);
    await shot("archery-lull");
    await page.keyboard.up("Space");
    await adv(0.2);
    await shot("archery-loose");
    await page.evaluate(() => window.__game.endEvent());
}

if (want("dive")) {
    await start("dive");
    if (await until(() => !!document.querySelector(".dive-sheet"), 60)) {
        await adv(0.6);
        await tap("ArrowRight");
        await adv(0.3);
        await shot("dive-sheet");
    } else console.log("dive: no sheet");
    await page.evaluate(() => window.__game.endEvent());
}

if (want("showtime")) {
    await start("sprint");
    await until(() => window.__game._event._phase === "set");
    await page.evaluate(() => window.__game.hype.add(5));
    await adv(0.8);
    await shot("showtime-ready");
    await page.keyboard.down("ShiftLeft");
    await adv(0.1);
    await page.keyboard.up("ShiftLeft");
    await adv(0.6);
    await shot("showtime-called");
    await page.evaluate(() => window.__game.endEvent());
}

if (want("ghost")) {
    // the bot plays; watch a live rival's release inset, then the player's throw against the ghost
    await page.evaluate(() => (window.__game.input.bot = true));
    await start("javelin");
    // the inset is cut from rendered frames: render once the rival is on the runway
    await until(() => {
        const t = window.__game._event._throw;
        return !!t && !t.c?.isPlayer && t.phase === "run";
    }, 90);
    if (await until(() => !!document.querySelector(".pip canvas"), 15, true)) {
        await adv(0.6);
        await shot("field-pip");
    } else console.log("ghost: no inset");
    const flying = await until(() => {
        const t = window.__game._event._throw;
        return !!t && t.c?.isPlayer && t.phase === "flight";
    }, 120);
    if (flying) {
        await adv(1.2);
        console.log(await page.evaluate(() => {
            const e = window.__game._event;
            const gh = e._ghost;
            return gh ? `ghost ${gh.c.name} at ${gh.mesh.position.toString()} enabled=${gh.mesh.isEnabled()}; javelin ${e._throw.pos.toString()}` : "no ghost";
        }));
        await shot("field-ghost");
    } else console.log("ghost: player never threw");
    await page.evaluate(() => {
        window.__game.input.bot = false;
        window.__game.endEvent();
    });
}

console.log(errors.length ? `PAGE ERRORS (${errors.length}):\n  ${errors.slice(0, 8).join("\n  ")}` : "no page errors");
await browser.close();
