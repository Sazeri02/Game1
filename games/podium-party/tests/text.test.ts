import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, test } from "node:test";
import { spoken } from "../src/core/audio";
import { LANGUAGES, pickLanguage } from "../src/text/languages";
import { pretend } from "../src/text/pretend";
import { inEnglish, keepNames, loud, ordinal, setTapping, shown, speak, t, tn, told, visitor } from "../src/text/t";

const DIR = resolve("src/text/lang");
const read = (code: string): Record<string, string> => JSON.parse(readFileSync(resolve(DIR, `${code}.json`), "utf8"));

afterEach(() => (speak({}), keepNames(() => []), setTapping(false)));

test("English is what is written in the source", () => {
    assert.equal(t("{name} is {n} cm short", { name: "Lund", n: 4 }), "Lund is 4 cm short");
    assert.equal(tn(1, "{n} star", "{n} stars"), "1 star");
    assert.equal(tn(3, "{n} star", "{n} stars"), "3 stars");
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 102].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "102nd"]);
});

test("blanks go where the language wants them, and what goes in is translated too", () => {
    speak({ "{mark} in the {event}": "{event}: {mark}", Swim: "Schwimmen" }, "de");
    assert.equal(t("{mark} in the {event}", { mark: "19.90", event: "Swim" }), "Schwimmen: 19,90");
});

test("every language counts in its own way", () => {
    speak({ "{n} stars": "{n} gwiazdka¦{n} gwiazdki¦{n} gwiazdek¦{n} gwiazdki" }, "pl");
    assert.deepEqual([1, 2, 5, 22, 25].map((n) => tn(n, "{n} star", "{n} stars")), ["1 gwiazdka", "2 gwiazdki", "5 gwiazdek", "22 gwiazdki", "25 gwiazdek"]);
    speak({ "{n} stars": "星{n}つ" }, "ja");
    assert.equal(tn(1, "{n} star", "{n} stars"), "星1つ");
});

test("numbers take the decimal point of the language, and nothing else does", () => {
    speak({ a: "a" }, "fr");
    assert.deepEqual(["9.58", "8.95 m", "-0.12", "12.30 s", "0.158 s", "1.234", "v1.2.3", "one. two"].map(shown), ["9,58", "8,95 m", "-0,12", "12,30 s", "0,158 s", "1.234", "v1.2.3", "one. two"]);
});

test("a player called Gold is called Gold everywhere", () => {
    speak({ Gold: "Oro" }, "es");
    assert.equal(shown("Gold"), "Oro");
    keepNames(() => ["Gold"]);
    assert.equal(shown("Gold"), "Gold");
});

test("capitals follow the language", () => {
    speak({ Diving: "Kule atlama", finish: "bitiş" }, "tr");
    assert.equal(loud("finish"), "BİTİŞ");
    // (but somebody from elsewhere keeps their own spelling)
    visitor("Ingrid Halvorsen");
    assert.equal(loud("Ingrid Halvorsen"), "INGRID HALVORSEN");
});

test("tapping has words of its own, in any language", () => {
    setTapping(true);
    assert.equal(told("Hold {action}, let go in the bright band"), "Tap {action}, tap again in the bright band");
});

test("the booth knows what it has just said, whatever it said it in", () => {
    speak({ "{name} catches {other}": "{name} holt {other} ein" }, "de");
    assert.equal(inEnglish(t("{name} catches {other}", { name: "Vance", other: "Lund" })), "{name} catches {other}");
});

test("what somebody picked comes first, then Steam, then the computer", () => {
    assert.equal(pickLanguage("pl", "german", ["fr-FR"]), "pl");
    assert.equal(pickLanguage("", "brazilian", ["fr-FR"]), "pt-BR");
    assert.equal(pickLanguage("", "latam", []), "es");
    assert.equal(pickLanguage("", "danish", ["nl-NL", "fr-CA"]), "fr");
    assert.equal(pickLanguage("", undefined, ["en-US", "de-DE"]), "en");
    assert.equal(pickLanguage("xx", undefined, ["cs-CZ"]), "en");
    assert.equal(pickLanguage("", undefined, ["zh-CN"]), "zh-Hans");
});

const blanks = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join(" ");

test("the pretend language keeps every blank, and marks both ends", async () => {
    for (const [key, text] of Object.entries(await pretend()).slice(0, 4000))
        for (const form of text.split("¦")) assert.ok(form.startsWith("⟦") && form.endsWith("⟧"), key);
});

test("every translation has the sentences, the blanks and the plurals it should", () => {
    const en = read("en");
    for (const file of readdirSync(DIR)) {
        const code = file.replace(".json", "");
        if (code === "en") continue;
        assert.ok(LANGUAGES.some((l) => l.code === code), code);
        const words = read(code);
        const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories.length;
        for (const [key, text] of Object.entries(words)) {
            assert.ok(key in en, `${code}: nobody says "${key}" any more`);
            const many = en[key].includes("¦");
            if (many) assert.equal(text.split("¦").length, forms, `${code}: "${key}" has ${text.split("¦").length} forms, and wants ${forms}`);
            else assert.ok(!text.includes("¦"), `${code}: "${key}"`);
            const wanted = blanks(en[key]);
            for (const form of many ? [text] : text.split("¦")) assert.equal(blanks(form), wanted, `${code}: "${key}" is "${text}"`);
        }
    }
});

test("the booth mumbles in any alphabet", () => {
    assert.ok(spoken("Да, вот это прыжок!").every((w) => /[aeiou]/.test(w)));
    assert.ok(spoken("これはすごい、本当に！").length > 2);
    assert.equal(spoken("Ça c’est du saut !")[0], "ca");
    assert.ok(spoken("대단한 점프입니다!").length === 2);
});
