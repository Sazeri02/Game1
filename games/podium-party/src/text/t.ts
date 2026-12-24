// Every word a player reads goes through here. The English in the source is the key; a language is a
// table from it (src/text/lang/). Names, numbers and other words go in by name, never by position,
// because another language may want them in another order.
//
//   t("{name} is {n} cm short", { name, n })   a sentence, wherever it is put together
//   tn(n, "{n} star", "{n} stars")             a sentence with a number of something in it
//   tr("Long Jump")                            marks one in a table of data
//   shown(text), loud(text)                    where it reaches the screen
//
// `node tools/textscan.mjs` finds words that use none of these.
export type Vars = Record<string, string | number | undefined>;

const EMPTY: Readonly<Record<string, string>> = {};
let table = EMPTY;
/** "en", "de", "zh-Hans"… as a browser spells it. */
export let locale = "en";
/** For dates and long numbers: English is British here. */
export const region = (): string => (locale === "en" ? "en-GB" : locale);
/** What goes between metres and centimetres. */
let point = ".";
/** What people have called themselves. A player called Gold is called Gold everywhere. */
let names: () => readonly string[] = () => [];

/** The words behind what is on the screen (test builds, so that a harness can find a button in any language). */
export const inUse = (): Readonly<Record<string, string>> => table;

/** Is it all as it was written? (Not when a pretend language is on.) */
export const asWritten = (): boolean => table === EMPTY;

/** The language in use. An empty table is English. */
export function speak(words: Readonly<Record<string, string>>, as = "en"): void {
    table = words;
    locale = as;
    point = new Intl.NumberFormat(as).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
    plurals(as);
}
export function keepNames(list: () => readonly string[]): void {
    names = list;
}

/** A decimal, wherever it stands ("Player 2 · 2.30 m", "0.158 s"), but not a version ("0.6.1") or a long number in groups ("1.234"). */
const NUMBER = /(?<![\d.])(0|\d+(?=\.\d{1,2}(?!\d)))\.(\d{1,3})(?![\d.]*\d)/g;
const fill = (text: string, vars: Vars) => text.replace(/\{(\w+)\}/g, (blank, name: string) => (name in vars ? shown(vars[name] ?? "") : blank));

export function t(source: string, vars?: Vars): string {
    if (tapping && CUE.test(source)) source = tapWords(source);
    const text = table[source] ?? source;
    return vars ? lately(fill(text, vars), source) : lately(text, source);
}

/** The last few sentences said, and what they were in English: the booth listens for the shape of a call before it answers. */
const SAID: [string, string][] = [];
let turn = 0;
function lately(text: string, source: string): string {
    if (table !== EMPTY) SAID[turn++ % 24] = [text, source];
    return text;
}
export const inEnglish = (text: string): string => SAID.find(([said]) => said === text)?.[1] ?? text;

// ---- Tap instead of hold: the same instructions, worded for the thumbs that will follow them ----

/** A sentence with a button in it. */
const CUE = /\{(left|right|action|draw|aim|up|down)\}/;
/** Holding a button is a tap to begin and a tap to end. */
export let tapping = false;
export function setTapping(on: boolean): void {
    tapping = on;
}

/** "Hold … let go" as it is played with taps instead. The result is a sentence of its own, with translations of its own. */
export function tapWords(text: string): string {
    return text
        .replace(/\bHold and release\b/g, "Tap, and tap again")
        .replace(/\bHold\b/g, "Tap").replace(/\bhold\b/g, "tap")
        .replace(/\b(Let go|Release)\b/g, "Tap again").replace(/\b(let go|release)\b/g, "tap again");
}
/** An instruction, for `phrase`: in the language in use, for the way it is played. */
export const told = (text: string): string => shown(tapping ? tapWords(text) : text);

/** The same `t`, for a file where t is the time. */
export const say = t;

/** Marks a sentence in a table of data as one to translate. It is looked up where it is shown. */
export const tr = <const S extends string>(source: S): S => source;

/** What to put on the screen for this: a word from a table of data in the language in use, a number with its own sort of point, and anything else as it is. */
export function shown(value: string | number): string {
    const text = String(value);
    if (table === EMPTY) return text;
    if (names().includes(text)) return text;
    const known = table[text];
    if (known !== undefined) return known;
    return point !== "." ? text.replace(NUMBER, `$1${point}$2`) : text;
}
/** People from elsewhere, as they are written on a board. */
const visitors = new Set<string>();
export function visitor(...names: string[]): void {
    names.forEach((n) => visitors.add(n));
}
/** A name that would come out misspelt in capitals here: in Turkish an i is İ, and Ingrid is not İngrid. */
export const abroad = (text: string): boolean => locale.startsWith("tr") && visitors.has(text);

/** The same in capitals, by the rules of the language (a Turkish i keeps its dot). */
export const loud = (value: string | number): string => (abroad(String(value)) ? String(value).toUpperCase() : shown(value).toLocaleUpperCase(locale));
export const quiet = (value: string | number): string => shown(value).toLocaleLowerCase(locale);

/** The language's own sort of plural, in the order its forms are written in a table ("one¦few¦many"). */
let kinds: { of: Intl.PluralRules; forms: readonly string[] } = { of: new Intl.PluralRules("en"), forms: ["one", "other"] };
export function plurals(as: string): void {
    const of = new Intl.PluralRules(as);
    const order = ["zero", "one", "two", "few", "many", "other"];
    kinds = { of, forms: [...of.resolvedOptions().pluralCategories].sort((a, b) => order.indexOf(a) - order.indexOf(b)) };
}

/** A sentence about {n} of something: English has two of them, other languages have more or fewer. */
export function tn(n: number, one: string, other: string, vars: Vars = {}): string {
    const all = table[other]?.split("¦");
    const text = all ? (all[kinds.forms.indexOf(kinds.of.select(n))] ?? all[all.length - 1]) : n === 1 ? one : other;
    return fill(text, "n" in vars ? vars : { ...vars, n });
}

/** First, second, third: English adds letters, others have something of their own ("1.", "1er", "第1"). */
export function ordinal(n: number): string {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    const own = `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
    return table[own] ?? (table[NTH] ? table[NTH].replace("{n}", String(n)) : own);
}
const NTH = tr("{n}th");
/** The same in two sizes, for a big plate: the number, and what goes with it (small and raised only where it is written so). */
export function ordinalParts(n: number): { before: string; number: string; after: string; raised: boolean } {
    const [, before, number, after] = /^(\D*)(\d+)(.*)$/.exec(ordinal(n))!;
    return { before, number, after, raised: /^\p{Script=Latin}{1,3}$/u.test(after) && !/^[ºª]/.test(after) };
}
