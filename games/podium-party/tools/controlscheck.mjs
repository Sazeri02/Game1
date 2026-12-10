// Party control check: plays turn-based events with real key presses (no bot) and asserts that each
// player's own keys drive their own attempt, and only theirs.
//   node tools/controlscheck.mjs [archery,dive,longJump,javelin,hammer]
//   archery : P1 draws on Space, P2 on ↑ (then on Enter), arrow by arrow; the other player's keys do nothing.
//   dive    : the Dive Sheet's half twist toggles on S (P1) and ↓ (P2), and from the ½ TWIST touch button.
//   longJump, javelin, hammer : P2's ←/→ run the run-up and ↑ takes off / throws; P1's keys do not.
// Needs the dev server (npm run dev) on http://127.0.0.1:5173.
import { chromium } from "playwright-core";

const ids = (process.argv[2] ?? "archery,dive,longJump,javelin,hammer").split(",");
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto("http://127.0.0.1:5173/?manual=1&quality=low");
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => window.__game.audio.unlock());

const step = (s, render = false) => page.evaluate(([d, r]) => window.__game.advance(d, 1 / 30, r), [s, render]);
const ev = () => page.evaluate(() => window.__game._event);
let failures = 0;
const check = (ok, what) => {
    console.log(`${ok ? "  ok  " : "  FAIL"} ${what}`);
    if (!ok) failures++;
};

async function start(id) {
    await page.evaluate((ev) => {
        const g = window.__game;
        g.party = true;
        g.save.data.settings.replays = false;
        window.__res = null;
        g.runEvent(ev, [g.playerCompetitor(), g.player2Competitor(), ...g.makeOpponents(6, 7)]).then((o) => (window.__res = o ?? "none"));
    }, id);
    await page.waitForFunction(() => window.__game._event?.field?.some((c) => c.playerIndex === 2), null, { timeout: 30000 });
    // through the intro card
    for (let i = 0; i < 40 && (await page.evaluate(() => !!document.querySelector(".intro-card"))); i++) {
        await page.keyboard.press("Space");
        await step(0.2);
    }
}

async function stop() {
    await page.evaluate(async () => {
        const g = window.__game;
        g.party = false;
        try {
            await g.quitEvent?.();
        } catch {}
    });
    await step(0.5);
}

/** Steps until `fn` (evaluated in the page) is truthy, up to `max` seconds of game time. */
async function waitFor(fn, max = 60, arg) {
    for (let t = 0; t < max; t += 0.2) {
        if (await page.evaluate(fn, arg)) return true;
        // rivals' live attempts run 4× (as a press of Space would)
        await page.evaluate(() => { const g = window.__game; if (g.fastForward === 1 && g._event?._throw && !g._event._throw.c.isPlayer) g.fastForward = 4; });
        await step(0.2);
    }
    return false;
}

async function archery() {
    await start("archery");
    const turn = () => page.evaluate(() => window.__game._event._shot?.c?.playerIndex ?? 0);
    const shot = () => page.evaluate(() => { const s = window.__game._event._shot; return s ? { phase: s.phase, draw: +s.draw.toFixed(2), score: s.score } : null; });
    // P1's first arrow: P2's ↑ and Enter must not draw P1's bow; Space does
    check(await waitFor(() => window.__game._event._shot?.c?.playerIndex === 1 && window.__game._event._shot.phase === "ready", 30), "P1 steps up to shoot");
    await page.keyboard.down("ArrowUp");
    await step(1.2);
    check((await shot()).draw === 0, "P2's ↑ does not draw P1's bow");
    await page.keyboard.up("ArrowUp");
    await page.keyboard.down("Space");
    await step(1.2);
    let s = await shot();
    check(s.phase === "aim" && s.draw === 1, `P1's Space reaches full draw (${s.phase}, ${s.draw})`);
    await page.keyboard.up("Space");
    await step(0.1);
    check(["flight", "hit"].includes((await shot()).phase), "letting go of Space looses P1's arrow");
    // the end goes arrow by arrow: P1, P2, then each rival's; P1's later arrows go quickly
    const p1Quick = async () => {
        await waitFor(() => window.__game._event._shot?.phase === "ready" && window.__game._event._shot.c.playerIndex === 1, 20);
        await page.keyboard.down("Space");
        await step(1.1);
        await page.keyboard.up("Space");
        await step(0.2);
    };
    // P2: ↑ draws (the reported bug), Space (P1's key) does not
    check(await waitFor(() => window.__game._event._shot?.c?.playerIndex === 2 && window.__game._event._shot.phase === "ready", 30), "P2 steps up to shoot");
    await page.keyboard.down("Space");
    await step(1.2);
    check((await shot()).draw === 0, "P1's Space does not draw P2's bow");
    await page.keyboard.up("Space");
    await page.keyboard.down("ArrowUp");
    await step(1.2);
    s = await shot();
    check(s.phase === "aim" && s.draw === 1, `P2's ↑ reaches full draw (${s.phase}, ${s.draw})`);
    // ↓ aims down while ↑ holds the draw; ← and → aim sideways
    const aim0 = await page.evaluate(() => ({ ...window.__game._event._shot.aim }));
    await page.keyboard.down("ArrowDown");
    await page.keyboard.down("ArrowLeft");
    await step(0.5);
    await page.keyboard.up("ArrowDown");
    await page.keyboard.up("ArrowLeft");
    const aim1 = await page.evaluate(() => ({ ...window.__game._event._shot.aim }));
    check(aim1.y < aim0.y - 0.1 && aim1.x > aim0.x + 0.1, `P2 aims with ↓ and ← (Δx ${(aim1.x - aim0.x).toFixed(2)}, Δy ${(aim1.y - aim0.y).toFixed(2)})`);
    await page.keyboard.up("ArrowUp");
    await step(0.1);
    check(["flight", "hit"].includes((await shot()).phase), "letting go of ↑ looses P2's arrow");
    // P2's second arrow on Enter, with ↑ free to aim up
    await p1Quick();
    check(await waitFor(() => window.__game._event._shot?.c?.playerIndex === 2 && window.__game._event._shot.phase === "ready", 20), "P2's second arrow");
    await page.keyboard.down("Enter");
    await step(1.2);
    s = await shot();
    check(s.phase === "aim" && s.draw === 1, `P2's Enter reaches full draw (${s.phase}, ${s.draw})`);
    const a0 = await page.evaluate(() => window.__game._event._shot.aim.y);
    await page.keyboard.down("ArrowUp");
    await step(0.5);
    await page.keyboard.up("ArrowUp");
    const a1 = await page.evaluate(() => window.__game._event._shot.aim.y);
    check(a1 > a0 + 0.1 && (await shot()).phase === "aim", `with the draw on Enter, ↑ aims up and does not loose (Δy ${(a1 - a0).toFixed(2)})`);
    await page.keyboard.up("Enter");
    await step(0.1);
    check(["flight", "hit"].includes((await shot()).phase), "letting go of Enter looses");
    // the shot clock: nobody draws P2's third arrow, and the clock calls it a miss
    await p1Quick();
    check(await waitFor(() => window.__game._event._shot?.c?.playerIndex === 2 && window.__game._event._shot.phase === "ready", 20), "P2's third arrow, untouched");
    const clockShown = await waitFor(() => !!document.querySelector(".shot-clock"), 45);
    check(clockShown, "the shot clock shows for the last ten seconds");
    check(await waitFor(() => window.__game._event._shot?.phase === "hit" || window.__game._event._shot?.phase === "done", 15), "the clock runs out and the arrow scores a miss");
    const p2scores = () => { const e = window.__game._event; const c = e.field.find((c) => c.playerIndex === 2); return e._scores.get(c.id); };
    await waitFor(() => { const e = window.__game._event; const c = e.field.find((c) => c.playerIndex === 2); return e._scores.get(c.id)?.length === 3; }, 6);
    const p2 = await page.evaluate(p2scores);
    check(p2?.length === 3 && p2[2] === 0, `P2's scores so far ${JSON.stringify(p2)}`);
    await stop();
}

async function dive() {
    await start("dive");
    const sheet = () => page.evaluate(() => document.querySelector(".dive-sheet .ds-twist")?.className ?? null);
    check(await waitFor(() => !!document.querySelector(".dive-sheet"), 40), "P1's Dive Sheet opens");
    check((await sheet()) !== null, "the half-twist row is offered in a party");
    await page.keyboard.press("ArrowDown");
    await step(0.1);
    check(!(await sheet()).includes(" on"), "P2's ↓ does not tick P1's twist");
    await page.keyboard.press("KeyS");
    await step(0.1);
    check((await sheet()).includes(" on"), "P1's S ticks the half twist");
    await step(0.3);
    await page.keyboard.press("KeyW");
    await step(0.3);
    const decl = await page.evaluate(() => window.__game._event._dive?.sheet);
    check(decl?.code === "5151D" && !(await page.evaluate(() => !!document.querySelector(".dive-sheet"))), `P1's W declares it, with the twist (${decl?.code})`);
    // P1 dives: hold W to crouch, let go to spring
    await page.keyboard.down("KeyW");
    await step(1.0);
    await page.keyboard.up("KeyW");
    await step(0.2);
    const ph = await page.evaluate(() => window.__game._event._dive?.phase);
    check(ph !== "stand" && ph !== "crouch", `P1's W springs P1 off the platform (${ph})`);
    // P2's sheet: by the touch button this time
    check(await waitFor(() => !!document.querySelector(".dive-sheet") && window.__game._event._dive?.c?.playerIndex === 2, 90), "P2's Dive Sheet opens");
    const ch = await page.evaluate(() => window.__game.hud.touchChannel);
    check(ch === 2, `the touch buttons belong to P2 (channel ${ch})`);
    await page.evaluate(() => {
        const b = document.querySelector(".tbtn.u");
        const o = { bubbles: true, pointerId: 9, cancelable: true };
        b.dispatchEvent(new PointerEvent("pointerdown", o));
    });
    await step(0.1);
    await page.evaluate(() => document.querySelector(".tbtn.u").dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 9, cancelable: true })));
    await step(0.1);
    check((await sheet()).includes(" on"), "the ½ TWIST touch button ticks P2's twist");
    // past the sheet's short guard against the press that opened it
    await step(0.3);
    await page.keyboard.press("Enter");
    await step(0.3);
    const p2decl = await page.evaluate(() => window.__game._event._dive?.sheet);
    check(p2decl?.code === "5151D" && !(await page.evaluate(() => !!document.querySelector(".dive-sheet"))), `P2's Enter declares Balanced with the twist (${p2decl?.code})`);
    await stop();
}

/** Field run-up events: each player runs on their own ←/→ (A/D) and acts on their own ↑ (W); the other's keys do nothing. */
async function runup(id) {
    await start(id);
    const cur = () => page.evaluate(() => { const e = window.__game._event; const j = e?._jump ?? e?._throw ?? e?._spin; return j ? { p: j.c.playerIndex ?? 0, phase: j.phase, speed: +(j.speed ?? j.omega ?? 0).toFixed(2), started: !!e._runup?.started } : null; });
    // rivals throw between the two players' turns: fast-forward them
    const up = (n) => waitFor((n) => {
        const g = window.__game; const e = window.__game._event; const j = e?._jump ?? e?._throw ?? e?._spin; return j?.c?.playerIndex === n && (j.phase === "wait" || j.phase === "idle" || j.phase === "ready" || j.phase === "run" || j.phase === "spin"); }, 420, n);
    const players = [
        { n: 1, me: ["KeyA", "KeyD", "KeyW"], other: ["ArrowLeft", "ArrowRight", "ArrowUp"] },
        { n: 2, me: ["ArrowLeft", "ArrowRight", "ArrowUp"], other: ["KeyA", "KeyD", "Space"] },
    ];
    for (const pl of players) {
        check(await up(pl.n), `${id}: P${pl.n} is up`);
        await step(0.6);
        if (id === "hammer") {
            await page.keyboard.press(pl.other[2]);
            await step(0.6);
            check((await cur()).phase !== "spin", `hammer: the other player's ${pl.other[2]} does not start P${pl.n}'s swings`);
            await page.keyboard.press(pl.me[2]);
            await step(0.3);
            check((await cur()).phase === "spin", `hammer: P${pl.n}'s ${pl.me[2]} starts the swings`);
            // let it spin out: the hammer goes after its loops
            await waitFor((n) => { const e = window.__game._event; return e?._spin?.c?.playerIndex !== n || e?._spin?.phase === "flight" || e?._spin?.phase === "done"; }, 60, pl.n);
        } else {
            for (let i = 0; i < 6; i++) {
                await page.keyboard.press(pl.other[i % 2]);
                await step(0.2);
            }
            check(!(await cur()).started, `${id}: the other player's keys do not start P${pl.n}'s run-up`);
            for (let i = 0; i < 12; i++) {
                await page.keyboard.press(pl.me[i % 2]);
                await step(0.2);
            }
            const c = await cur();
            check(c.started && c.speed > 2, `${id}: P${pl.n}'s ${pl.me[0]}/${pl.me[1]} run the run-up (${c.speed} m/s)`);
            await page.keyboard.press(pl.other[2]);
            await step(0.05);
            check((await cur()).phase === "run", `${id}: the other player's ${pl.other[2]} does not end P${pl.n}'s run`);
            await page.keyboard.press(pl.me[2]);
            await step(0.05);
            if (id === "javelin") {
                // the first press withdraws the spear for the crossover, the second plants the block
                const cross = await page.evaluate(() => !!window.__game._event._throw?.cross);
                check(cross, `javelin: P${pl.n}'s ${pl.me[2]} withdraws for the crossover`);
                await step(0.3);
                await page.keyboard.press(pl.me[2]);
                await step(0.05);
            }
            const after = (await cur()).phase;
            check(after !== "run", `${id}: P${pl.n}'s ${pl.me[2]} acts (${after})`);
            await waitFor((n) => { const e = window.__game._event; const j = e?._jump ?? e?._throw; return j?.c?.playerIndex !== n || j?.phase === "done"; }, 30, pl.n);
        }
    }
    await stop();
}

for (const id of ids) {
    errors.length = 0;
    console.log(`— ${id}`);
    if (id === "archery") await archery();
    else if (id === "dive") await dive();
    else await runup(id);
    check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
}
console.log(failures ? `${failures} FAILED` : "all passed");
await browser.close();
process.exit(failures ? 1 : 0);
