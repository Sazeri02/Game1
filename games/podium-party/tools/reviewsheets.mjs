// Something to hand to a native speaker: for each language a page about how it was drafted, and a
// table of every sentence with room to write a better one.
//   node tools/reviewsheets.mjs                  writes docs/steam/languages/<steam name>.md and .csv
//   node tools/reviewsheets.mjs --check          fails if they are out of date
//   node tools/reviewsheets.mjs --take de back.csv [--dry]
//        puts a corrected table back into the game: every line with something in the "Better" column
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { faults, file, languages, read, strings } from "./strings.mjs";
import { STEAM } from "./lib/presence.mjs";
import { EVERYBODY, FIRST, FORMS, NOTES, TERMS } from "./lib/reviewnotes.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "docs/steam/languages");
const { all } = strings();

/** Where a sentence is met, in the order it is worth reading them: what everybody sees, then what few do. */
const PARTS = [
    ["Menus and settings", /^src\/(ui\/(?!season|trouble|benchmark|credits|retake|studio)|text|main|game\/(types|edition|save|game|tour|team|evening|championship|ceremony|unlocks)\.ts)/],
    ["During an event", /^src\/(events\/|game\/(hype|warmup|notes)\.ts)/],
    ["Ray and Babs", /^src\/game\/commentary/],
    ["Achievements", /^src\/game\/(achievements|honours)/],
    ["The daily circuit", /^src\/game\/circuit/],
    ["Rivals and countries", /^src\/game\/(rivals|nations)|^src\/characters/],
    ["The Season", /^src\/(game\/season|ui\/season)/],
    ["Bloopers", /^src\/game\/bloopers|^src\/ui\/retake/],
    ["The small print", /./],
];
const partOf = (s) => PARTS.findIndex(([, re]) => re.test(s.file));
const sorted = all.map((s, i) => ({ ...s, i, part: partOf(s) })).sort((a, b) => a.part - b.part || a.i - b.i);

const cell = (v) => `"${String(v).replace(/"/g, '""')}"`;
const HEAD = ["No.", "Where", "English", "Draft", "Better (leave empty if the draft is fine)", "Why, or a question"];
/** (the mark at the front is how a spreadsheet knows the letters are not Latin-1) */
const sheet = (code) => { const table = read(code); return `\uFEFF${[HEAD, ...sorted.map((s, n) => [n + 1, PARTS[s.part][0], s.one !== undefined ? `${s.one}¦${s.key}` : s.key, table[s.key] ?? "", "", ""])].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`; };
const line = (s) => s.replace(/\n/g, " / ").replace(/\|/g, "\\|");

function page(code) {
    const table = read(code), steam = STEAM[code][0], own = new Intl.DisplayNames([code], { type: "language" }).of(code);
    const counts = PARTS.map(([name], p) => [name, sorted.filter((s) => s.part === p).length]);
    return `# ${own} (${steam})

**A machine draft. No native speaker has read it.** Written by \`tools/reviewsheets.mjs\` from the game's own tables, so what is
here is what the game says.

## What to do

1. Read this page, then the store page in [\`../store/languages/${steam}.md\`](../store/languages/${steam}.md): it is what people judge the game by.
2. Look down the two lists below. If a word there is wrong it is wrong everywhere, so tell me before you go on.
3. Open \`${steam}.csv\` in any spreadsheet. It has ${sorted.length} lines, in the order worth reading them: ${counts.map(([n, c]) => `${n} (${c})`).join(", ")}.
   Write only where you would change something, in the column called *Better*.
4. Play for ten minutes in the language (*Settings → Game → Language*). What looks fine in a table can be wrong on a sign.

If you only have an hour, do steps 1 and 2 and the first two parts.

## About the game

${EVERYBODY}
- **Plurals here:** ${FORMS[code]}.

## About this draft

${NOTES[code].map((n) => `- ${n}`).join("\n")}

## The words that turn up everywhere

| English | Draft | Better |
|---|---|---|
${TERMS.filter((t) => table[t]).map((t) => `| ${line(t)} | ${line(table[t])} | |`).join("\n")}

## Read these first

The first minutes, and the jokes that lean hardest on English.

| English | Draft | Better |
|---|---|---|
${FIRST.map((t) => { if (!table[t]) throw new Error(`${code}: nobody says "${t}"`); return `| ${line(t)} | ${line(table[t])} | |`; }).join("\n")}
`;
}

/** Rows of a table saved by a spreadsheet: commas or semicolons or tabs, quotes or not. */
function rows(text) {
    const s = text.replace(/^\uFEFF/, "");
    const by = [",", ";", "\t"].sort((a, b) => s.split("\n")[0].split(b).length - s.split("\n")[0].split(a).length)[0];
    const all = [[""]];
    let inside = false;
    for (let i = 0; i < s.length; i++) {
        const row = all[all.length - 1], c = s[i];
        if (inside) { if (c !== '"') row[row.length - 1] += c; else if (s[i + 1] === '"') (row[row.length - 1] += '"', i++); else inside = false; }
        else if (c === '"') inside = true;
        else if (c === by) row.push("");
        else if (c === "\n") all.push([""]);
        else if (c !== "\r") row[row.length - 1] += c;
    }
    return all.filter((r) => r.length > 4);
}

const args = process.argv.slice(2);
if (args[0] === "--take") {
    const [, code, from] = args;
    const table = read(code), keys = new Map(all.map((s) => [s.one !== undefined ? `${s.one}¦${s.key}` : s.key, s.key]));
    let n = 0, lost = 0;
    const same = (t) => t.replace(/\r\n/g, "\n").trim();
    const known = new Map([...keys].map(([shown, key]) => [same(shown), key]));
    for (const r of rows(readFileSync(from, "utf8")).slice(1)) {
        const better = same(r[4] ?? "");
        if (!better) continue;
        const key = known.get(same(r[2]));
        if (!key) { lost++; console.log(`  the game no longer says: ${r[2].slice(0, 90)}`); continue; }
        if (table[key] !== better) (console.log(`  ${table[key]}\n    → ${better}${r[5] ? `   (${r[5]})` : ""}`), (table[key] = better), n++);
    }
    const before = faults(code, all).length;
    const was = readFileSync(file(code), "utf8");
    writeFileSync(file(code), `${JSON.stringify(table, null, 1)}\n`);
    const wrong = faults(code, all);
    if (args.includes("--dry") || wrong.length > before) writeFileSync(file(code), was);
    for (const w of wrong.slice(0, 20)) console.log(`  FAIL ${w}`);
    console.log(wrong.length > before ? "nothing changed: put the {blanks} and plural forms above right first" : `${n} changed${lost ? `, ${lost} no longer in the game` : ""}${args.includes("--dry") ? " (or would be)" : ""}`);
    process.exit(wrong.length > before ? 1 : 0);
}
mkdirSync(out, { recursive: true });
let stale = 0;
for (const code of languages()) {
    for (const [ext, text] of [["md", page(code)], ["csv", sheet(code)]]) {
        const to = resolve(out, `${STEAM[code][0]}.${ext}`);
        if (!args.includes("--check")) writeFileSync(to, text);
        else if (!existsSync(to) || readFileSync(to, "utf8") !== text) (stale++, console.log(`  FAIL ${STEAM[code][0]}.${ext} is out of date: node tools/reviewsheets.mjs`));
    }
}
if (args.includes("--check")) (stale || console.log("  ok   the review sheets say what the game says"), process.exit(stale ? 1 : 0));
console.log(`docs/steam/languages: ${languages().length} languages, ${sorted.length} lines each`);
