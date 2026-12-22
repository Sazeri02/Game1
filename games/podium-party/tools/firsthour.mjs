// Which honours turn up in somebody's first hour? Quick Play, one event after another, played by the
// bot two times out of three and by nobody at all the third (a newcomer has bad ones too), with one
// party event. The clock is the game's own, plus time for menus. This counts; it does not prove fun,
// and a real newcomer will be slower than the bot and faster than nobody.
//   node tools/firsthour.mjs [--minutes 60] [--menus 45]
import { launch } from "./browser.mjs";
import { open } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? Number(args[args.indexOf(`--${name}`) + 1]) : def);
const browser = await launch();
const { page } = await open({ browser, query: "manual=1&bot=2&quality=low&steam=mock" });
const limit = opt("minutes", 60) * 60;
let clock = 0;
let seen = [];
const order = await page.evaluate(() => window.__game.eventIds());
let n = 0;
while (clock < limit) {
    const id = order[n % order.length];
    const idle = n % 3 === 2;
    const party = n === 4;
    const took = await page.evaluate(async ([id, idle, party]) => {
        const g = window.__game;
        g.input.bot = !idle;
        g.party = party;
        let out = null;
        const field = party ? [g.playerCompetitor(), g.player2Competitor(), ...g.makeOpponents(6, 2)] : [g.playerCompetitor(), ...g.makeOpponents(7, 2)];
        void g.runEvent(id, field).then((o) => { out = o; window.__screens.results(g, o, { onContinue: () => { g.endEvent(); g.enterMenus(); window.__screens.mainMenu(g); } }); });
        let t = 0;
        while (!out && t < 240) {
            document.querySelector(".intro-card .bar.primary")?.click();
            await g.advance(1, 1 / 30, false);
            t++;
        }
        await g.advance(1, 1 / 30, false, true);
        [...document.querySelectorAll("#ui > .screen:not(.leaving) button")].find((b) => b.textContent.trim() === "Continue")?.click();
        await g.advance(1, 1 / 30, false, true);
        await new Promise((r) => setTimeout(r, 50));
        return t;
    }, [id, idle, party]);
    clock += took + opt("menus", 45);
    n++;
    const now = await page.evaluate(() => Object.keys(window.__game.save.data.honours));
    const fresh = now.filter((h) => !seen.includes(h));
    seen = now;
    console.log(`${String(Math.floor(clock / 60)).padStart(3)} min  ${id.padEnd(10)} ${idle ? "(hands off) " : party ? "(party)     " : "            "} ${fresh.join(", ")}`);
}
console.log(`${seen.length} of 30 after ${Math.floor(clock / 60)} minutes and ${n} events`);
await browser.close();
process.exit(seen.length >= 10 ? 0 : 1);
