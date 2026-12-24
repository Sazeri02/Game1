// Save check: a two-player Summer Games is checkpointed after every result and resumes after the
// tab is closed; each player's rivalry and the party duel go on their own profile.
//   node tools/savecheck.mjs        (GAME_URL points at a served test build)
import { gameURL, launch } from "./browser.mjs";

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let failures = 0;
const check = (ok, what) => {
    console.log(`${ok ? "  ok  " : "  FAIL"} ${what}`);
    if (!ok) failures++;
};
const boot = async () => {
    await page.goto(`${gameURL}/?manual=1&bot=1&quality=low`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
    await page.evaluate(() => window.__game.audio.unlock());
};
const adv = (s) => page.evaluate((s) => window.__game.advance(s, 1 / 30, false), s);
const press = async (re) => {
    for (let i = 0; i < 40; i++) {
        const hit = await page.evaluate((src) => {
            const b = [...document.querySelectorAll("button")].filter((b) => new RegExp(src).test(b.textContent.trim())).pop();
            b?.click();
            return !!b;
        }, re.source);
        await adv(0.6);
        if (hit) return true;
    }
    console.log("no button", re, await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).join(" | ")));
    return false;
};
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("podium-party-save-v1") ?? "{}"));

await boot();
await page.evaluate(() => localStorage.removeItem("podium-party-save-v1"));
await boot();
await adv(3);
await page.keyboard.press("Enter");
await adv(2);
await press(/^Summer Games$/);
await press(/^Party$/);
// the join screen: whoever presses first is player 1
await page.keyboard.press("KeyA");
await page.keyboard.press("ArrowLeft");
await press(/^(Everybody ready|Ready, )/);
await press(/Begin the Games/);
await page.evaluate(() => window.__game.championship.events.splice(0, Infinity, "sprint", "hurdles"));
let s = await stored();
check(s.games && s.games.results.length === 0 && s.games.party, "beginning the Games writes a checkpoint");
// the sprint, played by the bot as player 1 (player 2 stays in the blocks)
await press(/^Next:/);
for (let i = 0; i < 2000 && !(await page.evaluate(() => [...document.querySelectorAll("button")].some((b) => /^Continue$/.test(b.textContent.trim())))); i++) {
    if (i % 6 === 0) {
        await page.keyboard.press("Space");
    }
    await adv(0.25);
}
s = await stored();
check(s.games?.results?.length === 1 && s.games.results[0].eventId === "sprint", `the result is checkpointed before Continue (${s.games?.results?.length} result)`);
check(Array.isArray(s.games?.hype) && s.games.hype.length === 5, `the stripes are checkpointed (${JSON.stringify(s.games?.hype?.map((v) => +v.toFixed(2)))})`);
const r1 = Object.values(s.rivalry ?? {});
const r2 = Object.values(s.rivalry2 ?? {});
check(r1.length > 0 && r2.length > 0, `each player's rivalry is kept on their own profile (P1 ${r1.length} rivals, P2 ${r2.length})`);
check(s.duel?.sprint && s.duel.sprint.p1 + s.duel.sprint.p2 === 1, `the party duel is kept (${JSON.stringify(s.duel?.sprint)})`);
check(s.personalBests?.sprint > 0, `player 1's sprint PB is kept (${s.personalBests?.sprint})`);
const medalsBefore = await page.evaluate(() => JSON.stringify(window.__game.championship.medalTable().map((r) => [r.label, r.gold, r.silver, r.bronze])));

// close the tab (a reload) and resume
await boot();
await adv(3);
await page.keyboard.press("Enter");
await adv(2);
check(await press(/^Resume the Games/), "the main menu offers to resume the Games");
check(await page.evaluate(() => !!document.querySelector(".join-seats")), "and asks the two of them what they are playing on today");
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("KeyA");
check((await page.evaluate(() => [window.__game.input.joining, document.querySelectorAll(".join-seat.in").length].join())) === "true,2", "whoever presses first sits down first");
await press(/^(Everybody ready|Ready, )/);
check((await page.evaluate(() => [window.__game.input.deviceOf(1), window.__game.input.deviceOf(2)].join())) === "keysRight,keysLeft", "so the arrow keys are player 1 this time");
const ch = await page.evaluate(() => { const c = window.__game.championship; return c && { party: c.party, index: c.index, events: c.events, done: [...c.results.keys()], p2: c.field.some((x) => x.playerIndex === 2), table: JSON.stringify(c.medalTable().map((r) => [r.label, r.gold, r.silver, r.bronze])), rivals: c.field.filter((x) => x.rival).length }; });
check(ch && ch.party && ch.p2 && ch.index === 1 && ch.events.join() === "sprint,hurdles", `the resumed Games is the same two-player Games at event 2 (${JSON.stringify(ch && { index: ch.index, events: ch.events })})`);
check(ch?.table === medalsBefore, "the medal table is the same after the reload");
check(ch?.rivals === 6, `the same named rivals are in the field (${ch?.rivals})`);
check(await page.evaluate(() => document.querySelector(".schedule .page-title .sub")?.textContent === "Event 2 of 2"), "the hub shows event 2 of 2");
check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
console.log(failures ? `${failures} FAILED` : "all passed");
await browser.close();
process.exit(failures ? 1 : 0);
