// A language nobody speaks, for finding what is wrong with the screens before the translators do
// (test builds: ?lang=qps). Every sentence is there, two fifths longer than in English, with its
// ends marked: words without marks never went through the translator, and a mark that is missing at
// one end has been cut off. The shapes of the letters show at once what is and is not covered.
const ODD: Record<string, string> = { a: "á", b: "ƀ", c: "ç", d: "đ", e: "é", g: "ğ", h: "ĥ", i: "í", j: "ĵ", k: "ķ", l: "ł", n: "ñ", o: "ö", r: "ř", s: "š", t: "ŧ", u: "ü", w: "ŵ", y: "ý", z: "ž", A: "Á", C: "Ç", E: "É", G: "Ğ", I: "Í", L: "Ł", N: "Ñ", O: "Ö", S: "Š", U: "Ü", Y: "Ý", Z: "Ž" };
const VOWEL = /[aeiouyAEIOUY]/;

function stretch(form: string): string {
    // (blanks, and what is between them, apart)
    const bits = form.split(/(\{\w+\})/);
    let letters = 0;
    for (const b of bits) if (!b.startsWith("{")) letters += b.length;
    let more = Math.ceil(letters * 0.4) - 2;
    const out = bits.map((b) => (b.startsWith("{") ? b : [...b].map((c) => (more > 0 && VOWEL.test(c) ? (more--, (ODD[c] ?? c).repeat(2)) : (ODD[c] ?? c))).join(""))).join("");
    return `⟦${out}${more > 0 ? "~".repeat(more) : ""}⟧`;
}

export async function pretend(): Promise<Record<string, string>> {
    const { default: words } = await import("./lang/en.json");
    return Object.fromEntries(Object.entries(words).map(([key, text]) => [key, text.split("¦").map(stretch).join("¦")]));
}
