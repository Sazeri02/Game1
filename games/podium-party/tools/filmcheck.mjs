// Saves films and plays them back: the replay from a results board, then the highlights from the end of a
// party night. Checks that Esc leaves nothing behind, that the file opens, how long and how big the
// picture is, that the title is printed on it and that the board comes back afterwards.
//   node tools/filmcheck.mjs [--shots dir] [--keep dir]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { open, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : null);
const { check, done } = scorer();
const shots = opt("shots");
const keep = opt("keep");
for (const d of [shots, keep]) if (d) mkdirSync(d, { recursive: true });
const { page, browser, errors, press, labels, until, step } = await open({ query: "manual=1&bot=2&quality=low", viewport: { width: 960, height: 540 } });
const shot = async (name) => shots && (await page.waitForTimeout(300), await page.screenshot({ path: join(shots, `${name}.png`) }));

/** Lets the game run as it would, a picture at a time, until something is true. (A film is made in real time.) */
const live = (until, seconds = 240) => page.evaluate(async ([src, seconds]) => {
    const over = new Function(`return (${src})()`);
    let last = performance.now();
    const end = last + seconds * 1000;
    while (!over()) {
        if (performance.now() > end) return false;
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        await window.__game.advance(Math.min(0.2, (now - last) / 1000), 1 / 60, true, true);
        last = now;
    }
    return true;
}, [until.toString(), seconds]);

/** Gets on with it: no pictures, but time for the wipes, which keep their own. */
const skip = async (until, seconds = 300) => {
    for (let t = 0; t < seconds; t += 0.5) {
        if (await page.evaluate(until)) return true;
        await page.evaluate(() => window.__game.advance(0.5, 1 / 30, false, true));
        await page.waitForTimeout(15);
    }
    return false;
};

// what is saved is looked at here too, on its way out
await page.evaluate(() => {
    const p = window.__platform;
    const really = p.keepFilm.bind(p);
    p.keepFilm = (film, name) => ((window.__film = film), really(film, name));
});
let downloads = 0;
page.on("download", async (d) => {
    downloads++;
    if (keep) await d.saveAs(join(keep, d.suggestedFilename()));
});

/** Opens the film as anybody would. */
const watch = () => page.evaluate(async () => {
    const v = document.createElement("video");
    v.muted = true;
    v.src = URL.createObjectURL(window.__film);
    await new Promise((ok, no) => ((v.onloadeddata = ok), (v.onerror = () => no(new Error(v.error?.message ?? "will not open")))));
    const c = document.createElement("canvas");
    [c.width, c.height] = [v.videoWidth, v.videoHeight];
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const at = async (t) => {
        v.currentTime = t;
        await new Promise((ok) => (v.onseeked = ok));
        ctx.drawImage(v, 0, 0);
        const count = (x, y, w, h, is) => {
            const d = ctx.getImageData(x, y, w, h).data;
            let n = 0;
            for (let i = 0; i < d.length; i += 4) if (is(d[i], d[i + 1], d[i + 2])) n++;
            return n / (w * h);
        };
        const gold = (r, g, b) => r > 200 && g > 130 && b < 110;
        const ink = (r, g, b) => r < 60 && g < 55 && b < 75;
        return { corner: count(1082, 20, 158, 110, gold), middle: count(360, 180, 560, 300, gold), ink: count(0, 0, 1280, 720, ink) };
    };
    const length = v.duration;
    const said = { type: window.__film.type, bytes: window.__film.size, length, width: v.videoWidth, height: v.videoHeight };
    if (isFinite(length)) Object.assign(said, { half: await at(length * 0.5), end: await at(length - 0.4) });
    return said;
});
const looksRight = (f, what, least) => {
    check(f.width === 1280 && f.height === 720 && f.bytes > 100_000, `${what} opens: ${f.type}, ${f.width}×${f.height}, ${(f.bytes / 1e6).toFixed(1)} MB`);
    check(isFinite(f.length) && f.length > least, `it says how long it is (${f.length?.toFixed(1)} s)`);
    check(f.half?.corner > 0.05 && f.half.ink < 0.6, `the title is in the corner of the picture (${JSON.stringify(f.half)})`);
    check(f.end?.middle > 0.05 && f.end.ink > 0.4, `and it ends on the title card (${JSON.stringify(f.end)})`);
};

// ---- a replay
await page.evaluate(() => {
    const g = window.__game;
    g.brisk = "all";
    const board = (o) => window.__screens.results(g, o, { onContinue: () => { g.endEvent(); g.enterMenus(); window.__screens.mainMenu(g); }, onRetry: () => {} });
    void g.runEvent("longJump", [g.playerCompetitor(), ...g.makeOpponents(3, 3)], { luck: 1976 }).then(board);
});
check(await until(() => !!document.querySelector(".board.results:not(.leaving *)"), { seconds: 400, each: 0.5 }), "a long jump is jumped");
check((await labels()).includes("Save the replay"), "the results offer to save the replay");
await shot("board");
const stands = () => page.evaluate(() => {
    const g = window.__game;
    const a = g.athleteFor(g.playerCompetitor());
    return [a.root.position.x, a.root.position.z, g.cam.position.x, g.cam.position.y, g.cam.position.z];
});
const before = await stands();
await press(/^Save the replay$/, 1);
check(await live(() => window.__game.film.rolling && window.__game.replay.playing && window.__game.replay.graphics.now.progress > 0.2), "it is filmed as it plays");
await shot("filming");
await page.keyboard.press("Escape");
check(await live(() => !window.__game.film.rolling && !!document.querySelector(".board.results:not(.leaving *)")), "Esc stops it, and the board is back");
await page.waitForTimeout(400);
check(downloads === 0, "nothing was saved");
await step(0.3);
await press(/^Save the replay$/, 1);
check(await live(() => !!window.__film && !window.__game.film.rolling), "left alone, it is saved");
await page.waitForTimeout(500);
check(downloads === 1, "as a file");
looksRight(await watch(), "the replay", 4);
await step(0.3);
await shot("saved");
const after = await stands();
check(after.every((n, i) => Math.abs(n - before[i]) < 0.15), "everybody is standing where they were, and so is the camera");
check(await page.evaluate(() => { const g = window.__game; return !g.reel.of("longJump").clones.some((c) => c.isEnabled(false)); }), "and there is no second set of props");
await press(/^Continue$/);
check(await page.evaluate(() => window.__game.reel.size === 0), "the clip goes when the board does");

// ---- the highlights
await page.evaluate(() => {
    const g = window.__game;
    window.__film = null;
    g.input.seat(["keysLeft", "keysRight"]);
    g.players = 2;
    window.__screens.mainMenu(g);
});
await press(/^Party night/);
await press(/^Start the evening$/);
await page.evaluate(() => window.__game.partyNight.stages.splice(0, 99, "halfTime", "sprint"));
await press(/^Next:/);
await until(() => !!document.querySelector(".board.results:not(.leaving *)"), { seconds: 400, each: 0.5 });
check((await labels()).includes("Save the replay"), "the Half-time Show offers one too");
await press(/^Continue$/);
await press(/^Last one:/);
await until(() => !!document.querySelector(".board.results:not(.leaving *)"), { seconds: 400, each: 0.5 });
await press(/^Continue$/);
check(await skip(() => !!document.querySelector(".programme.final") && !window.__game.ui.wiping), "the night runs to its last board");
check((await labels()).includes("Save the highlights"), "which offers to save the highlights");
await page.waitForTimeout(500);
await shot("final");
await press(/^Save the highlights$/, 1);
check(await live(() => !!window.__film && !window.__game.film.rolling && !window.__game.ui.wiping, 400), "and does");
looksRight(await watch(), "the reel", 8);
await page.waitForTimeout(500);
await shot("final-after");
check((await labels()).includes("Finish"), "the board is back");
await press(/^Finish$/);
check(await page.evaluate(() => window.__game.reel.size === 0), "and the clips go with it");
check(errors.length === 0, `no page errors${errors.length ? `: ${errors[0]}` : ""}`);
await done(browser);
