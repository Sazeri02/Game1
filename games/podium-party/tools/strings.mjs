// Every sentence in the game, taken out of the source into src/text/lang/en.json, and the check that
// each language has all of them.
//   node tools/strings.mjs            writes en.json again
//   node tools/strings.mjs --check    fails if en.json is out of date, or a language is missing something,
//                                     has something left over, or has lost a {blank}
//   node tools/strings.mjs --todo de  what German still needs, as numbered lines
//   node tools/strings.mjs --add de lines.txt   puts them in ("12\ttext"), numbered as --todo printed them
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LANG = resolve(root, "src/text/lang");
const walk = (d) => readdirSync(d).sort().flatMap((f) => { const p = resolve(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : []; });

/** The same as in src/text/t.ts: what an instruction becomes when holding a button is a tap instead. */
const tapWords = (text) => text
    .replace(/\bHold and release\b/g, "Tap, and tap again")
    .replace(/\bHold\b/g, "Tap").replace(/\bhold\b/g, "tap")
    .replace(/\b(Let go|Release)\b/g, "Tap again").replace(/\b(let go|release)\b/g, "tap again");
const CUE = /\{(left|right|action|draw|aim|up|down)\}/;
/** Calls that print an instruction, worded for how it is played. */
const TOLD = /^(phrase|worded|prompt|promptFor|seatPrompt|told)$/;

/** Every sentence, in the order of the source: key, the file, and the singular if it counts something. */
export function strings() {
    const found = new Map();
    const problems = [];
    for (const file of walk(resolve(root, "src"))) {
        const name = relative(root, file);
        if (name === "src/text/t.ts" || name === "src/harness.ts") continue;
        const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
        const add = (key, at, one, told) => {
            // (no words in it, but languages differ about colons, quotes and dashes too)
            if (!key.trim() || !/[\p{L}:“]/u.test(key.replace(/\{\w+\}/g, ""))) return;
            const was = found.get(key);
            if (!was) found.set(key, { key, file: name, one });
            else if (one && !was.one) was.one = one;
            const tapped = tapWords(key);
            if (tapped !== key && (told || CUE.test(key)) && !found.has(tapped)) found.set(tapped, { key: tapped, file: name, one: one && tapWords(one), tapped: true });
        };
        // (a sentence chosen on the line above: const say = here ? "…" : "…"; t(say, …))
        const chosen = new Map();
        const note = (node) => { if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) chosen.set(node.name.text, [...(chosen.get(node.name.text) ?? []), node.initializer]); ts.forEachChild(node, note); };
        note(source);
        const following = new Set();
        /** The literals an argument can turn out to be. */
        const literals = (node) => {
            if (ts.isIdentifier(node) && chosen.has(node.text) && !following.has(node.text)) {
                following.add(node.text);
                const all = chosen.get(node.text).flatMap((n) => (ts.isTemplateExpression(n) ? [] : literals(n)));
                following.delete(node.text);
                return all;
            }
            if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
            if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) return literals(node.expression);
            if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
            if (ts.isBinaryExpression(node) && /^(\?\?|\|\|)$/.test(node.operatorToken.getText())) return [...literals(node.left), ...literals(node.right)];
            if (ts.isElementAccessExpression(node) && ts.isArrayLiteralExpression(node.expression)) return node.expression.elements.flatMap(literals);
            if (ts.isElementAccessExpression(node) && ts.isObjectLiteralExpression(node.expression)) return node.expression.properties.flatMap((p) => (ts.isPropertyAssignment(p) ? literals(p.initializer) : []));
            if (ts.isTemplateExpression(node)) problems.push(`${name}: a sentence put together inside t(): ${node.getText().slice(0, 100)}`);
            return [];
        };
        const visit = (node, told) => {
            if (ts.isCallExpression(node)) {
                const f = ts.isIdentifier(node.expression) ? node.expression.text : "";
                const called = f || (ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : "");
                if (/^(t|say|tr|shown|loud|quiet)$/.test(f) && node.arguments[0]) for (const key of literals(node.arguments[0])) add(key, node, undefined, told);
                if (f === "tn") {
                    const [one] = literals(node.arguments[1]), [other] = literals(node.arguments[2]);
                    if (other) add(other, node, one, told);
                }
                told = TOLD.test(called) || (told && /^(t|say|tr|tn|pick)$/.test(called));
            }
            ts.forEachChild(node, (c) => visit(c, told));
        };
        visit(source, false);
    }
    // (what src/text/t.ts itself says: places in a race, which not every language makes by adding letters)
    for (const key of ["1st", "{n}th"]) found.set(key, { key, file: "src/text/t.ts" });
    return { all: [...found.values()], problems };
}

export const file = (code) => resolve(LANG, `${code}.json`);
export const read = (code) => (existsSync(file(code)) ? JSON.parse(readFileSync(file(code), "utf8")) : {});
export const languages = () => readdirSync(LANG).filter((f) => f.endsWith(".json") && f !== "en.json").map((f) => f.slice(0, -5));
const write = (code, table) => writeFileSync(file(code), `${JSON.stringify(table, null, 1)}\n`);
const blanks = (s) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
const forms = (code) => new Intl.PluralRules(code).resolvedOptions().pluralCategories.length;

/** What is wrong with a language's table. */
export function faults(code, all) {
    const table = read(code);
    const out = [];
    const known = new Set(all.map((s) => s.key));
    for (const s of all) {
        const said = table[s.key];
        if (said === undefined) out.push(`missing: ${s.key}`);
        else if (s.one !== undefined) {
            const parts = said.split("¦");
            if (parts.length !== forms(code)) out.push(`${parts.length} plural forms, and the language has ${forms(code)}: ${s.key}`);
            for (const p of parts) for (const b of blanks(s.key).split(",").filter(Boolean)) if (!p.includes(b) && b !== "{n}" && b !== "{number}") out.push(`lost ${b}: ${s.key} → ${p}`);
            for (const b of blanks(said).split(",").filter(Boolean)) if (!blanks(s.key).includes(b) && b !== "{n}") out.push(`made up ${b}: ${s.key} → ${said}`);
        } else if (blanks(said) !== blanks(s.key)) out.push(`blanks differ: ${s.key} → ${said}`);
        else if (said.includes("¦")) out.push(`plural forms where nothing is counted: ${s.key}`);
    }
    for (const key of Object.keys(table)) if (!known.has(key)) out.push(`nobody says this any more: ${key}`);
    return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const { all, problems } = strings();
    const english = Object.fromEntries(all.map((s) => [s.key, s.one !== undefined ? `${s.one}¦${s.key}` : s.key]));
    const [flag, code, from] = process.argv.slice(2);
    if (flag === "--check") {
        let bad = problems.length;
        for (const p of problems) console.log(`FAIL ${p}`);
        if (JSON.stringify(read("en")) !== JSON.stringify(english)) (bad++, console.log("FAIL en.json is out of date: node tools/strings.mjs"));
        for (const l of languages()) {
            const wrong = faults(l, all);
            bad += wrong.length;
            console.log(`${wrong.length ? "FAIL" : "  ok"} ${l}: ${wrong.length ? `${wrong.length} faults` : `${all.length} sentences`}`);
            for (const w of wrong.slice(0, process.argv.includes("--all") ? 9999 : 12)) console.log(`       ${w}`);
        }
        process.exit(bad ? 1 : 0);
    } else if (flag === "--todo") {
        const have = read(code);
        const todo = all.map((s, i) => ({ ...s, i })).filter((s) => have[s.key] === undefined);
        let at = "";
        for (const s of todo) {
            if (s.file !== at) console.log(`# ${(at = s.file)}`);
            console.log(`${s.i}\t${(s.one !== undefined ? `${s.one}¦${s.key}` : s.key).replace(/\n/g, "\\n")}`);
        }
        console.log(`# ${todo.length} of ${all.length}`);
    } else if (flag === "--add") {
        const have = read(code);
        for (const line of readFileSync(from, "utf8").split("\n")) {
            const m = line.match(/^(\d+)\t(.*)$/);
            if (m && all[m[1]]) have[all[m[1]].key] = m[2].replace(/\\n/g, "\n");
        }
        write(code, Object.fromEntries(all.filter((s) => have[s.key] !== undefined).map((s) => [s.key, have[s.key]])));
        console.log(`${Object.keys(have).length} of ${all.length}`);
    } else {
        for (const p of problems) console.log(`FAIL ${p}`);
        write("en", english);
        const words = all.reduce((n, s) => n + s.key.split(/\s+/).length, 0);
        console.log(`${all.length} sentences, ${words} words`);
    }
}
