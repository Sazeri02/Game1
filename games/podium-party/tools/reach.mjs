// What a good player reaches in each event, as it is and under each thing the daily circuit does to
// it: rain, a fast tape, a slow one, finer timing, kinder timing, one go, a quiet crowd, a loud one.
// The targets of the Sunset Circuit are scaled from this (src/game/circuitMarks.ts), so that none of
// them is beyond a person. The bot is a stand-in for somebody good, and not for somebody perfect.
//   node tools/reach.mjs [ids,comma,separated] [--runs 5] [--only wet,fast] [--slop 45,90]
// --slop gives the bot a person's hands: the spread of its timing errors in milliseconds. 20 is
// somebody practised, 45 an ordinary good evening, 90 a first one. With it, the coach's notes and the
// bloopers it came away with are counted too (* is the coach's, + is Babs's) (tools/unlocks.mjs is fed by that).
// --rivals 7 gives them the usual company, so that a note about a medal means one (default: the least
// there can be). --json file keeps the table. --into usual, or --into bold, files it in tools/lib/rates.json, which
// is what tools/unlocks.mjs reads. After an event changes, that is
//   node tools/reach.mjs hammer --slop 20,45,90 --runs 16 --only dry --rivals 7 --into usual
//   node tools/reach.mjs hammer --slop 20,45,90 --runs 16 --only dry --rivals 7 --into bold --query "greed=3&skim=3&sheet=risky&twist=1"
// --difficulty legend (or easy, hard) plays somebody else's rivals: "the podium within three goes on Normal"
// and "beats somebody strong half the time on Legend" are read from the places.
// --field keeps everybody's strength and mark as well (tools/medalline.mjs works from that).
// --query "greed=3&skim=3&sheet=risky&twist=1" has it take every gamble there is: the ceiling.
import { readFileSync, writeFileSync } from "node:fs";
import { gamedata } from "./lib/gamedata.mjs";
import { launch, open } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const runs = Number(opt("runs", 5));
const rivals = opt("rivals", null);
const WAYS = { dry: {}, wet: { rain: true }, fast: { house: { pace: 1.1 } }, slow: { house: { pace: 0.92 } }, fine: { house: { window: 0.82 } }, kind: { house: { window: 1.22 } }, oneGo: { house: { attempts: 1 } }, hush: { house: { gain: 0.6 } }, roar: { house: { gain: 1.8, fade: 5 } } };
const slops = opt("slop", "0").split(",").map(Number);
const only = opt("only", Object.keys(WAYS).join(",")).split(",");
const { MEDAL_LINE } = await gamedata("game/medalLine");
const browser = await launch();
const g = await open({ browser, query: `manual=1&bot=1&quality=low&crowd=0&${opt("query", "")}`, viewport: { width: 640, height: 360 } });
const { page } = g;
const all = await page.evaluate(() => window.__game.eventIds());
const ids = args[0] && !args[0].startsWith("--") ? args[0].split(",") : all;
const outdoors = await page.evaluate((ids) => ids.filter((id) => !["swim", "dive"].includes(id)), ids);
const level = opt("difficulty", "normal");
await page.evaluate((level) => { window.__game.brisk = "all"; window.__game.save.data.settings.replays = false; window.__game.save.data.settings.difficulty = level; }, level);
const table = {};
for (const id of ids) {
    table[id] = {};
    for (const slop of slops) for (const way of only) {
        if (way === "wet" && !outdoors.includes(id)) continue;
        const marks = [];
        const fields = [];
        const got = {};
        const fell = {};
        const ranks = {};
        let falls = 0;
        for (let k = 0; k < runs; k++) {
            const [mark, notes, oops, rank, field] = await page.evaluate(async ([id, how, k, slop, rivals]) => {
                const w = window.__game;
                window.__hands.slop = slop / 1000;
                w.save.data.bloopers = [];
                // (the bar events offer something near your best: it is this player's own, and a newcomer's is still to come)
                if (k === 0 || slop > 70) delete w.save.pbs(1)[id];
                let out;
                void w.runEvent(id, [w.playerCompetitor(), ...w.makeOpponents(rivals ?? (id === "relay" ? 7 : 1), 40 + k)], { time: "day", ...how, running: true }).then((o) => (out = o));
                for (let t = 0; out === undefined && t < 500; t++) {
                    await w.advance(1, 1 / 60, false, true);
                    if (!w._event) await new Promise((r) => setTimeout(r, 10));
                }
                const v = out?.playerRow?.value;
                w.endEvent();
                w.enterMenus();
                const notes = out ? [...window.__notes[id].map((n) => ["*", n]), ...window.__list[id].map((n) => ["+", n])].filter(([, n]) => n.check(out)).map(([k, n]) => k + n.id) : [];
                return [Number.isFinite(v) ? v : null, notes, out?.bloopers ?? [], out?.playerRow?.rank ?? 0, (out?.rows ?? []).filter((r) => !r.competitor.isPlayer).map((r) => [+r.competitor.skill.toFixed(3), Number.isFinite(r.value) ? +r.value.toFixed(3) : null])];
            }, [id, WAYS[way], k, slop, rivals === null ? null : Number(rivals)]);
            marks.push(mark);
            fields.push(field);
            for (const n of notes) got[n] = (got[n] ?? 0) + 1;
            for (const b of oops) fell[b] = (fell[b] ?? 0) + 1;
            ranks[rank] = (ranks[rank] ?? 0) + 1;
            falls += oops.length;
        }
        const sound = marks.filter((m) => m !== null).sort((a, b) => a - b);
        const mid = sound[Math.floor(sound.length / 2)] ?? null;
        if (slops.length > 1 || slop) (table[id][slop] ??= {})[way] = { mid: mid === null ? null : +mid.toFixed(3), none: marks.length - sound.length, runs, notes: got, falls, fell, ranks, ...(args.includes("--field") ? { marks, fields, eased: MEDAL_LINE[id][level] } : {}) };
        else table[id][way] = mid === null ? null : +mid.toFixed(3);
        console.log(`${id.padEnd(10)} ${way.padEnd(6)}${slop ? ` ±${String(slop).padEnd(3)}` : ""} ${(mid?.toFixed(2) ?? "none").padStart(8)}   ${marks.map((m) => (m === null ? "none" : m.toFixed(2))).join("  ")}${slop ? `   notes ${JSON.stringify(got)}, went wrong ${JSON.stringify(fell)}, places ${JSON.stringify(ranks)}` : ""}`);
    }
}
if (g.errors.length) console.log("page errors:", g.errors.slice(0, 3));
if (opt("json", null)) writeFileSync(opt("json", null), `${JSON.stringify(table, null, 1)}\n`);
else if (opt("into", null)) {
    const file = new URL("./lib/rates.json", import.meta.url);
    const rates = JSON.parse(readFileSync(file, "utf8"));
    Object.assign((rates[opt("into")] ??= {}), table);
    writeFileSync(file, `${JSON.stringify(rates)}\n`);
} else console.log(JSON.stringify(table));
await browser.close();
