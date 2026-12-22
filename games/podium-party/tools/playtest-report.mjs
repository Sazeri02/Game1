// node tools/playtest-report.mjs <log.json>...
// Summarises playtest logs (`?playtest=1`, saved from the main menu): one file per session. For each
// player and sport: the input used, the deciding measures (practice reps, then live), the attempts,
// fouls and false starts, and whether attempt two (or a second play) beat attempt one. Missed cues
// and what the player said decided a miss still come from the notes taken beside the screen.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const LOWER_IS_BETTER = new Set(["sprint", "hurdles", "swim", "relay"]);
const files = process.argv.slice(2);
if (!files.length) {
    console.error("usage: node tools/playtest-report.mjs <log.json>...");
    process.exit(1);
}

const num = (mark) => Number.parseFloat(mark); // "foul", "DNF" and the like read as NaN
/** +1 better, -1 worse, 0 same or unknown; a mark beats no mark. */
function compare(event, a, b) {
    const x = num(a), y = num(b);
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) === Number.isNaN(y) ? 0 : Number.isNaN(x) ? 1 : -1;
    return Math.sign(LOWER_IS_BETTER.has(event) ? x - y : y - x);
}

const totals = new Map(); // device -> { groups, fouls, pairs, better }
for (const file of files) {
    const rows = JSON.parse(readFileSync(file, "utf8"));
    const groups = new Map();
    for (const r of rows) {
        const key = `P${r.player} ${r.event}`;
        if (!groups.has(key)) groups.set(key, { event: r.event, devices: new Set(), reps: [], live: [], attempts: [], results: [], fouls: 0 });
        const g = groups.get(key);
        g.devices.add(r.device);
        if (r.kind === "decide") {
            (r.rep ? g.reps : g.live).push(r.measure);
            if (/^False start/.test(r.measure)) g.fouls++;
        } else if (r.kind === "attempt") {
            g.attempts.push(r);
            if (r.mark === "foul") g.fouls++;
        } else if (r.kind === "result") g.results.push(r.mark);
    }
    console.log(`\n${basename(file)}  (${rows.length} rows)`);
    for (const [key, g] of groups) {
        // field events compare their first two attempts; races and archery compare two plays
        const firstTry = g.attempts.filter((a) => !a.retake);
        const pair = firstTry.length >= 2 ? [firstTry[0].mark, firstTry[1].mark] : g.results.length >= 2 ? g.results.slice(0, 2) : null;
        const verdict = pair ? ["worse", "same", "better"][compare(g.event, pair[0], pair[1]) + 1] : "";
        console.log(`  ${key} · ${[...g.devices].join("/")}`);
        if (g.reps.length) console.log(`    practice  ${g.reps.map((m, i) => `${i + 1}: ${m}`).join(" · ")}`);
        if (g.live.length) console.log(`    live      ${g.live.join(" · ")}`);
        if (g.attempts.length) console.log(`    attempts  ${g.attempts.map((a) => `${a.retake ? "retake " : ""}${a.mark}${a.verdict ? ` (${a.verdict})` : ""}`).join(", ")}`);
        if (g.results.length) console.log(`    results   ${g.results.join(", ")}`);
        console.log(`    fouls ${g.fouls}${pair ? ` · ${pair[0]} -> ${pair[1]}: ${verdict}` : ""}`);
        for (const d of g.devices) {
            const t = totals.get(d) ?? { groups: 0, fouls: 0, pairs: 0, better: 0 };
            t.groups++;
            t.fouls += g.fouls;
            if (pair) (t.pairs++, (t.better += verdict === "better" ? 1 : 0));
            totals.set(d, t);
        }
    }
}
console.log("\nBy input (a player-sport played on two inputs counts under each)");
for (const [d, t] of totals) console.log(`  ${d.padEnd(8)} ${t.groups} player-sports · ${t.fouls} fouls · attempt two better in ${t.better} of ${t.pairs}`);
