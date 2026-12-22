// The demo is the same game built from the same sources with most of it left out. Nobody marks what
// goes: whatever is filed under one of the full game's events (an entry in a table, a case in a
// switch, a line that asks "is it the hammer?") is dropped as the build reads it, and the classes nothing
// points at any more go with it. tools/democheck.mjs then looks for them in what came out.
import { parseAst } from "vite";

/** What the demo has in it. */
export const DEMO_EVENTS = ["sprint", "longJump", "archery"];
export const DEMO_ROUNDS = ["mascotDash"];
/** What it has not. (tests/demo.test.ts holds these two lists to the game's own.) */
export const FULL_ONLY = ["hurdles", "javelin", "hammer", "poleVault", "highJump", "trampoline", "clays", "weightlifting", "swim", "dive", "relay", "tugOfWar", "sackRace"];

const gone = new Set(FULL_ONLY);
const known = new Set([...DEMO_EVENTS, ...DEMO_ROUNDS, ...FULL_ONLY]);
/** An object that says it belongs to one of them: a blooper, an honour. */
const BELONGS = new Set(["event", "eventId", "mark"]);
/** The name of something that holds an event's id. */
const ID = /(^|\.)(id|eventId|event)$/;

const literal = (n) => (n?.type === "Literal" && typeof n.value === "string" ? n.value : null);
const named = (p) => (p.computed ? null : p.key.type === "Identifier" ? p.key.name : literal(p.key));
const bare = (n) => (n && (n.type === "TSSatisfiesExpression" || n.type === "TSAsExpression") ? bare(n.expression) : n);
const theirs = (n) => bare(n)?.type === "ObjectExpression" && bare(n).properties.some((p) => p.type === "Property" && BELONGS.has(named(p)) && gone.has(literal(p.value)));

/** Where things are filed by event. (Elsewhere "hammer" may be a cage in a stadium, and "relay" a switch that clicks.) */
const TABLES = /\/podium-party\/src\/(game\/\w+|ui\/\w+|events\/registry|core\/band)\.ts$/;

/** Leaves the full game out of one source file. */
export function withoutTheRest(code) {
    if (!FULL_ONLY.some((id) => code.includes(id))) return code;
    /** [from, to, what goes there instead] */
    const edits = [];
    /** Drops some of a list's items, each with the comma after it. */
    const drop = (items, out, end) => {
        items.forEach((n, i) => {
            if (!n || !out(n)) return;
            const next = items[i + 1];
            // (up to the next one, or to whatever closes the list)
            const comma = /^\s*,/.exec(code.slice(n.end, next ? next.start : end))?.[0].length ?? 0;
            edits.push([n.start, n.end + comma, ""]);
        });
    };
    const visit = (n) => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) return n.forEach(visit);
        if (typeof n.type !== "string") return;
        if (n.type === "ObjectExpression") drop(n.properties, (p) => p.type === "Property" && (gone.has(named(p)) || theirs(p.value)), n.end);
        else if (n.type === "ArrayExpression") {
            const ids = n.elements.length > 0 && n.elements.every((e) => known.has(literal(e)));
            drop(n.elements, (e) => (ids && gone.has(literal(e))) || theirs(e), n.end);
        } else if (n.type === "SwitchStatement") {
            // a run of labels shares the statements under the last of them
            let run = [];
            for (const c of n.cases) {
                run.push(c);
                if (!c.consequent.length) continue;
                const out = run.filter((x) => gone.has(literal(x.test)));
                if (out.length === run.length) edits.push([run[0].start, c.end, ""]);
                else for (const x of out) if (x !== c) edits.push([x.start, x.end, ""]);
                run = [];
            }
        } else if (n.type === "BinaryExpression" && (n.operator === "===" || n.operator === "!==") && gone.has(literal(n.right)) && ID.test(code.slice(n.left.start, n.left.end))) {
            edits.push([n.start, n.end, n.operator === "===" ? "false" : "true"]);
        }
        for (const k in n) if (k !== "type" && k !== "start" && k !== "end") visit(n[k]);
    };
    visit(parseAst(code, { lang: "ts" }).body);
    edits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let out = "";
    let at = 0;
    for (const [from, to, text] of edits) {
        if (from < at) continue; // inside something that has gone already
        out += code.slice(at, from) + text;
        at = to;
    }
    return out + code.slice(at);
}

export function demoOnly(on) {
    return {
        name: "demo-only",
        enforce: "pre",
        transform(code, id) {
            const file = id.split("?")[0].replaceAll("\\", "/");
            return on && TABLES.test(file) ? withoutTheRest(code) : null;
        },
    };
}
