// Every word a player reads goes through here. The English in the source is the key; a language is a
// table from it (src/text/lang/). Names, numbers and other words go in by name, never by position,
// because another language may want them in another order.
export type Vars = Record<string, string | number>;

let table: Readonly<Record<string, string>> = {};

/** The language in use. An empty table is English. */
export function speak(words: Readonly<Record<string, string>>): void {
    table = words;
}

export function t(source: string, vars?: Vars): string {
    const text = table[source] ?? source;
    return vars ? text.replace(/\{(\w+)\}/g, (blank, name: string) => (name in vars ? String(vars[name]) : blank)) : text;
}

/** Marks a sentence in a table of data as one to translate. It is looked up where it is shown. */
export const tr = (source: string): string => source;

/** The language's own sort of plural, in the order its forms are written in a table ("one¦few¦many"). */
let kinds: { of: Intl.PluralRules; forms: readonly string[] } = { of: new Intl.PluralRules("en"), forms: ["one", "other"] };
export function plurals(locale: string): void {
    const of = new Intl.PluralRules(locale);
    const order = ["zero", "one", "two", "few", "many", "other"];
    kinds = { of, forms: [...of.resolvedOptions().pluralCategories].sort((a, b) => order.indexOf(a) - order.indexOf(b)) };
}

/** A sentence about {n} of something: English has two of them, other languages have more or fewer. */
export function tn(n: number, one: string, other: string, vars: Vars = {}): string {
    const all = table[other]?.split("¦");
    const text = all ? (all[kinds.forms.indexOf(kinds.of.select(n))] ?? all[all.length - 1]) : n === 1 ? one : other;
    return text.replace(/\{(\w+)\}/g, (blank, name: string) => (name === "n" && !("n" in vars) ? String(n) : name in vars ? String(vars[name]) : blank));
}
