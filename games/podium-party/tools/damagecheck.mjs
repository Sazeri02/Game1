// Damaged saves: whatever is wrong with the file, the game starts, keeps what it can read, says so,
// and never writes over what it could not read.
//   node tools/damagecheck.mjs        (GAME_URL points at a served test build)
import { launch, open, scorer } from "./lib/harness.mjs";

const KEY = "podium-party-save-v1";
const { check, done } = scorer();
const browser = await launch();

// a career worth losing
const seed = await open({ browser });
const good = await seed.page.evaluate((key) => {
    const g = window.__game;
    g.save.data.medals = { gold: 42, silver: 17, bronze: 9 };
    g.save.data.profile.name = "Dot";
    g.save.data.personalBests.sprint = 9.87;
    g.save.write();
    return localStorage.getItem(key);
}, KEY);
await seed.context.close();

async function scenario(name, raw, expect) {
    const g = await open({ browser, save: raw });
    const state = await g.page.evaluate((key) => ({ gold: window.__game.save.data.medals.gold, name: window.__game.save.data.profile.name, keys: Object.keys(localStorage), all: Object.values(localStorage).join("\u0000"), main: localStorage.getItem(key) }), KEY);
    // walk the menus that read the save, writing it on the way
    await g.page.evaluate(() => window.__game.save.write());
    const after = await g.page.evaluate(() => Object.values(localStorage).join("\u0000"));
    for (const s of ["mainMenu", "records", "athleteEditor", "eventSelect", "settings"]) {
        await g.page.evaluate((s) => window.__screens[s](window.__game), s).catch((e) => g.errors.push(`${s}: ${e.message.split("\n")[0]}`));
        await g.step(0.2);
    }
    const said = await g.page.evaluate(() => document.body.innerText);
    check(g.errors.length === 0, `${name}: every menu opens${g.errors.length ? `: ${g.errors[0]}` : ""}`);
    await Promise.resolve(expect({ ...state, after, said, g })).catch((e) => check(false, `${name}: ${e.message.split("\n")[0]}`));
    await g.context.close();
}

const cut = good.slice(0, -40);
await scenario("40 characters cut off", cut, ({ after }) => {
    check(after.includes(cut), "40 characters cut off: the unreadable file is set aside, not written over");
});
await scenario("a hole in the middle", good.replace('"medals"', '"med\u0001'), ({ after }) => {
    check(after.includes("med\u0001"), "a hole in the middle: the unreadable file is set aside");
});
const nulls = { ...JSON.parse(good), records: null, notes: null, duel: 7, rivalry: "x" };
await scenario("records: null and other wrong types", nulls, ({ gold, name }) => {
    check(gold === 42 && name === "Dot", "wrong types: the readable fields are kept");
});
const odd = JSON.parse(good);
odd.medals = { gold: 42, silver: "many", bronze: -3 };
odd.settings.master = 9;
odd.settings.difficulty = "impossible";
odd.profile.nation = "ZZZ";
odd.profile.appearance.hairStyle = "beehive";
odd.personalBests = { sprint: 9.87, teaspoon: 4, hammer: "far" };
await scenario("nonsense values", odd, async ({ gold, g }) => {
    const d = await g.page.evaluate(() => window.__game.save.data);
    check(gold === 42 && d.personalBests.sprint === 9.87, "nonsense values: the good ones are kept");
    check(d.medals.silver === 0 && d.settings.master <= 1 && d.settings.difficulty === "normal" && d.profile.appearance.hairStyle !== "beehive" && !("teaspoon" in d.personalBests) && !("hammer" in d.personalBests), "nonsense values: only the bad ones are repaired");
});

// the previous good copy brings a career back
{
    const g = await open({ browser, save: good });
    await g.page.evaluate(() => { window.__game.save.data.medals.gold = 43; window.__game.save.write(); });
    await g.page.evaluate((key) => localStorage.setItem(key, localStorage.getItem(key).slice(0, -40)), KEY);
    await g.boot();
    await g.step(1);
    const gold = await g.page.evaluate(() => window.__game.save.data.medals.gold);
    check(gold >= 42, `a save damaged after a good one comes back from the previous copy (${gold} golds)`);
    await g.page.evaluate(() => window.__screens.title(window.__game));
    await g.step(0.5);
    const said = await g.page.evaluate(() => document.body.innerText);
    check(/recovered|restored|previous copy/i.test(said), "the player is told that their progress was recovered");
    await g.context.close();
}
// a save from the future is refused, not downgraded
{
    const next = JSON.stringify({ ...JSON.parse(good), version: 99, somethingNew: { a: 1 } });
    const g = await open({ browser, save: next });
    await g.page.evaluate(() => { window.__game.save.data.medals.bronze++; window.__game.save.write(); });
    check(await g.page.evaluate((v) => Object.values(localStorage).includes(v), next), "a save from a newer version is left exactly as it was");
    await g.context.close();
}
await done(browser);
