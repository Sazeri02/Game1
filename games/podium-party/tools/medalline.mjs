// Where the medals are, and where they ought to be. Reads what tools/reach.mjs --field wrote (everybody's
// strength and mark, beside a newcomer's and an ordinary player's) and works out how much easier the field
// must be on Normal and on Easy, event by event, for the targets below to hold.
//   node tools/reach.mjs --slop 90,45 --runs 14 --only dry --rivals 7 --field --json normal.json
//   node tools/reach.mjs --slop 20 --runs 12 --only dry --rivals 7 --field --difficulty legend --json legend.json
//   node tools/medalline.mjs normal.json [later.json...] --legend legend.json [later.json...] [--write]      (measured with no easing in place)
//   node tools/medalline.mjs --again legend.json normal.json [--write]
// a second pass, from the settings as they now are: measured with the easing in place, it moves each event by what is still missing.
// --write files the answer in src/game/medalLine.ts, which src/game/rivals.ts reads.
// "top" is taken off everybody's strength (less than nothing where the field was too easy to beat); "tail" is taken off as well from everyone but the two who are
// best at it, a little more for each place: so there is still somebody to beat, and a medal behind them.
// Legend moves the whole field by one number, until a practised player (±20) wins about half the time. The
// best on Hard are put half-way between the best on Normal and the best on Legend.
import { readFileSync, writeFileSync } from "node:fs";
import { gamedata } from "./lib/gamedata.mjs";
import { BY_ITSELF } from "./lib/settings.mjs";

const argv = process.argv.slice(2);
const at = argv.includes("--legend") ? argv.indexOf("--legend") : argv.length;
const load = (list) => Object.assign({}, ...list.filter((a) => a.endsWith(".json")).map((f) => JSON.parse(readFileSync(f, "utf8"))));
const all = load(argv.slice(0, at));
const legends = load(argv.slice(at));
const LOW = new Set(["sprint", "hurdles", "swim", "relay"]);
/** The chance of a medal in one go for somebody on their first evening (three goes: 1 - (1 - p)³), and of a win for an ordinary player. */
const WANT = { easy: { medal: 0.55, win: 0.85 }, normal: { medal: 0.31, win: 0.5 } };
/** Below this nobody sends anybody to a Games, and the races begin to look odd (WEAKEST in src/game/rivals.ts). */
const FLOOR = -1.6;
const CEILING = 1.4;

const fit = (points) => {
    const n = points.length;
    const [mx, my] = [0, 1].map((k) => points.reduce((a, p) => a + p[k], 0) / n);
    return points.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0) / points.reduce((a, [x]) => a + (x - mx) ** 2, 0);
};
const out = {};
/** What to take off on Hard for its best to stand half-way between the best on Normal and the best on Legend. */
const between = (id, normal, legend) => +(0.81 + BY_ITSELF[id] - (0.61 - normal + BY_ITSELF[id] * 0.5 + (0.95 - legend + BY_ITSELF[id] * 1.25)) / 2).toFixed(2);
/** Marks that come in steps, and half of one of them. */
const STEP = { highJump: 0.01, poleVault: 0.025, weightlifting: 2.5, clays: 0.5, archery: 0.5 };
if (argv[0] === "--again") {
    const { MEDAL_LINE } = await gamedata("game/medalLine");
    Object.assign(out, structuredClone(MEDAL_LINE));
    const again = argv.filter((a) => a.endsWith(".json")).map((f) => Object.entries(JSON.parse(readFileSync(f, "utf8"))));
    for (const [id, by] of again.flat().filter(([, by]) => by[90])) {
        const sign = LOW.has(id) ? -1 : 1;
        const slope = Math.max(1e-6, fit(Object.values(by).flatMap((w) => w.dry.fields).flat().filter(([, v]) => v !== null)) * sign);
        const fields = Object.values(by).flatMap((w) => w.dry.fields);
        const rate = (slop, top, tail, places) => {
            let won = 0;
            for (const field of fields) {
                const theirs = field.slice().sort((a, b) => b[0] - a[0]).map(([s, v], k) => {
                    const less = top + (k < 2 ? 0 : tail * (1 + 0.12 * (k - 2)));
                    return v === null ? -Infinity : sign * v - slope * Math.max(s - CEILING, Math.min(less, s - FLOOR));
                }).sort((a, b) => b - a);
                for (const m of by[slop].dry.marks) if (m !== null && !(sign * m < (theirs[places - 1] ?? -Infinity))) won++;
            }
            return won / fields.length / by[slop].dry.marks.length;
        };
        let best = null;
        if (id === "relay") {
            // (two people share a mark there: it is set by hand from the places in the file)
            const places = (slop, to) => Object.entries(by[slop].dry.ranks).reduce((a, [r, n]) => a + (r >= 1 && r <= to ? n : 0), 0) / by[slop].dry.runs;
            console.log(`${id.padEnd(14)} a newcomer's medal ${Math.round(places(90, 3) * 100)}%, an ordinary win ${Math.round(places(45, 1) * 100)}%: left alone`);
            continue;
        }
        const now = [rate(90, 0, 0, 3), rate(45, 0, 0, 1)];
        const fine = now[0] >= 0.31 && now[1] >= 0.33 && now[1] <= 0.8;
        if (fine) best = { top: 0, tail: 0, medal: now[0], win: now[1] };
        else for (let top = -0.32; top <= 0.6; top += 0.04) for (let tail = -0.3; tail <= 1.6; tail += 0.05) {
            const [medal, win] = [rate(90, top, tail, 3), rate(45, top, tail, 1)];
            const cost = Math.max(0, 0.34 - medal) * 3 + Math.max(0, medal - 0.45) * 0.3 + Math.max(0, 0.4 - win) + Math.max(0, win - 0.7) * 0.6 + 0.05 * Math.abs(top) + 0.03 * Math.abs(tail);
            if (!best || cost < best.cost - 1e-9) best = { top: +top.toFixed(2), tail: +tail.toFixed(2), medal, win, cost };
        }
        const row = out[id];
        const pc = (x) => `${Math.round(x * 100)}%`.padStart(4);
        console.log(`${id.padEnd(14)} a newcomer's medal ${pc(rate(90, 0, 0, 3))}, an ordinary win ${pc(rate(45, 0, 0, 1))} -> top ${best.top >= 0 ? "+" : ""}${best.top}, tail ${best.tail >= 0 ? "+" : ""}${best.tail} -> ${pc(best.medal)} (three goes ${pc(1 - (1 - best.medal) ** 3)}), ${pc(best.win)}`);
        const [was, wasTail] = row.normal;
        row.normal = [+(was + best.top).toFixed(2), +Math.max(0, wasTail + best.tail).toFixed(2)];
        // (Easy moves with it: nobody is stronger there than on Normal)
        row.easy = [+Math.max(row.easy[0], row.normal[0]).toFixed(2), +Math.max(row.easy[1] + Math.max(0, best.tail), row.normal[1]).toFixed(2)];
        row.hard = [between(id, row.normal[0], row.legend[0]), 0];
    }
    for (const [id, by] of again.flat().filter(([, by]) => by[20])) {
        const { marks, fields } = by[20].dry;
        const sign = LOW.has(id) ? -1 : 1;
        const field = fields.map((f) => f.filter(([, v]) => v !== null));
        const slope = Math.max(1e-6, fit(field.flat()) * sign);
        const best = field.map((f) => Math.max(...f.map(([, v]) => v * sign)));
        const mine = marks.map((m) => (m === null ? -Infinity : m * sign));
        const h = STEP[id] ?? 1e-6;
        // (a mark that comes in steps is as good as anywhere in its step: otherwise nothing moves until everything does)
        const win = (more) => mine.flatMap((m) => best.map((b) => Math.max(0, Math.min(1, (m - b - slope * more + h) / (2 * h))))).reduce((a, x, _, all) => a + x / all.length, 0);
        let more = 0;
        for (let x = -0.4; x <= 0.4; x += 0.01) if (Math.abs(win(x) - 0.5) + 0.05 * Math.abs(x) < Math.abs(win(more) - 0.5) + 0.05 * Math.abs(more) - 1e-9) more = +x.toFixed(2);
        const row = out[id];
        console.log(`${id.padEnd(14)} wins ${`${Math.round(win(0) * 100)}%`.padStart(4)}, ${more >= 0 ? "stronger" : "weaker  "} by ${Math.abs(more).toFixed(2)} -> ${Math.round(win(more) * 100)}%`);
        // (and never so far that it is no harder than Normal: a setting has to be worth its name)
        const kindest = 0.34 + row.normal[0] + BY_ITSELF[id] * 0.75 - 0.12;
        row.legend = [+Math.min(kindest, row.legend[0] - more).toFixed(2), 0];
        row.hard = [between(id, row.normal[0], row.legend[0]), 0];
    }
}
if (argv[0] !== "--again") console.log("event          a point of strength is worth |  now: medal ±90, win ±45 | Normal: top, tail -> medal (in three), win ±45 | Easy");
for (const [id, by] of argv[0] === "--again" ? [] : Object.entries(all)) {
    const sign = LOW.has(id) ? -1 : 1;
    // (in the relay a mark belongs to two people: a team, whose strength is the mean of theirs. The player's own
    // team has one of the field in it and not two)
    const relay = id === "relay";
    const legend = legends[id]?.[20];
    if (relay)
        for (const { dry } of [...Object.values(by), ...(legend ? [legend] : [])])
            dry.fields = dry.fields.map((f) => {
                const teams = new Map();
                for (const [s, v] of f) teams.set(v, [...(teams.get(v) ?? []), s]);
                return [...teams].filter(([, s]) => s.length === 2).map(([v, s]) => [s.reduce((a, b) => a + b, 0) / s.length, v]);
            });
    const runs = Object.values(by).flatMap((w) => w.dry.fields);
    const points = runs.flat().filter(([, v]) => v !== null);
    const slope = fit(points) * sign;
    const rate = (slop, top, tail, places) => rateOf(by[slop].dry, top, tail, places);
    const rateOf = ({ marks, fields }, top, tail, places) => {
        let won = 0;
        let of = 0;
        for (const field of fields) {
            const order = field.slice().sort((a, b) => b[0] - a[0]);
            const theirs = order.map(([s, v], i) => {
                const less = top + (relay ? tail * (i / Math.max(1, order.length - 1)) : i < 2 ? 0 : tail * (1 + 0.12 * (i - 2)));
                return v === null ? -Infinity : sign * v - slope * Math.max(s - CEILING, Math.min(less, s - FLOOR));
            }).sort((a, b) => b - a);
            // everybody's mark against every field: more to go by than one against one
            for (const m of marks) (of++, (m !== null && !(sign * m < (theirs[places - 1] ?? -Infinity)) && won++));
        }
        return won / of;
    };
    const search = (want, from) => {
        let best = null;
        for (let top = from.top; top <= 1.6; top += 0.04) for (let tail = 0; tail <= 1.2; tail += 0.05) {
            const [medal, win] = [rate(90, top, tail, 3), rate(45, top, tail, 1)];
            // short of a target costs more than being past it, and every change costs a little
            const off = (x, w) => (x < w ? (w - x) * 2 : (x - w) * 0.35);
            const cost = off(medal, want.medal) + off(win, want.win) + 0.02 * Math.abs(top) + 0.012 * tail;
            if (!best || cost < best.cost - 1e-9) best = { top: +top.toFixed(2), tail: +tail.toFixed(2), medal, win, cost };
        }
        return best;
    };
    const normal = search(WANT.normal, { top: -0.2 });
    const easy = search(WANT.easy, { top: normal.top });
    let top = 0;
    if (legend) {
        // (Legend may be a little too hard, but not a little too easy)
        const off = (x) => { const p = rateOf(legend.dry, x, 0, 1) - 0.47; return Math.max(p * 1.2, -p) + 0.02 * Math.abs(x); };
        for (let x = -0.6; x <= 1; x += 0.02) if (off(x) < off(top) - 1e-9) top = +x.toFixed(2);
    }
    out[id] = { normal: [normal.top, normal.tail], easy: [easy.top, Math.max(easy.tail, normal.tail)], hard: [between(id, normal.top, top), 0], legend: [top, 0] };
    const pc = (x) => `${Math.round(x * 100)}%`.padStart(4);
    const three = (p) => pc(1 - (1 - p) ** 3);
    console.log(`${id.padEnd(14)} ${slope.toFixed(2).padStart(7)} | ${pc(rate(90, 0, 0, 3))} ${pc(rate(45, 0, 0, 1))} | ${normal.top.toFixed(2)} ${normal.tail.toFixed(2)} -> ${pc(normal.medal)} (${three(normal.medal)}) ${pc(normal.win)} | ${easy.top.toFixed(2)} ${easy.tail.toFixed(2)} -> ${pc(easy.medal)} (${three(easy.medal)}) ${pc(easy.win)}${legend ? ` | Legend ${pc(rateOf(legend.dry, 0, 0, 1))}, ${top.toFixed(2)} -> ${pc(rateOf(legend.dry, top, 0, 1))}` : ""}`);
}
if (process.argv.includes("--write")) {
    const rows = Object.entries(out).map(([id, r]) => `    ${id}: { easy: [${r.easy.join(", ")}], normal: [${r.normal.join(", ")}], hard: [${r.hard.join(", ")}], legend: [${r.legend.join(", ")}] },`);
    writeFileSync(new URL("../src/game/medalLine.ts", import.meta.url), `import type { Difficulty, EventId } from "./types";

// Written by tools/medalline.mjs from measured goes at every event. How much is taken off the rivals'
// strength at each setting: [off everybody, and off everyone but the two who are best at it]. Less than
// nothing makes them stronger.
export const MEDAL_LINE: Record<EventId, Record<Difficulty, readonly [number, number]>> = {
${rows.join("\n")}
};
`);
}
