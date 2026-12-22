import { fontsFor } from "../world/paint";
import { speak } from "./t";

type Words = Readonly<Record<string, string>>;
type Module = Promise<{ default: Words }>;

interface Language {
    /** as a browser spells it, and as its file is called in src/text/lang/ */
    code: string;
    /** what its own readers call it (never translated) */
    name: string;
    /** what Steam calls it, and any it can stand in for */
    steam: readonly string[];
    words?: () => Module;
    /** the lettering it needs that the poster faces do not have, and which of it is for headings and which for reading */
    faces?: { load: () => Promise<unknown>; display: string; body: string };
}

/** The languages the game is printed in. A language is fetched, with its lettering, when somebody reads it. */
// from here on, not to be translated
export const LANGUAGES: readonly Language[] = [
    { code: "en", name: "English", steam: ["english"] },
    { code: "de", name: "Deutsch", steam: ["german"], words: () => import("./lang/de.json") as unknown as Module },
    { code: "es", name: "Español", steam: ["spanish", "latam"], words: () => import("./lang/es.json") as unknown as Module },
    { code: "fr", name: "Français", steam: ["french"], words: () => import("./lang/fr.json") as unknown as Module },
    { code: "pl", name: "Polski", steam: ["polish"], words: () => import("./lang/pl.json") as unknown as Module },
    { code: "pt-BR", name: "Português (Brasil)", steam: ["brazilian", "portuguese"], words: () => import("./lang/pt-BR.json") as unknown as Module },
    { code: "tr", name: "Türkçe", steam: ["turkish"], words: () => import("./lang/tr.json") as unknown as Module },
    {
        code: "ru", name: "Русский", steam: ["russian"], words: () => import("./lang/ru.json") as unknown as Module,
        faces: { load: () => import("./faces/ru"), display: "Fira Sans Extra Condensed", body: "Fira Sans Extra Condensed" },
    },
    {
        code: "ja", name: "日本語", steam: ["japanese"], words: () => import("./lang/ja.json") as unknown as Module,
        faces: { load: () => import("./faces/ja"), display: "Dela Gothic One", body: "Noto Sans JP Variable" },
    },
    {
        code: "ko", name: "한국어", steam: ["koreana"], words: () => import("./lang/ko.json") as unknown as Module,
        faces: { load: () => import("./faces/ko"), display: "Black Han Sans", body: "Noto Sans KR Variable" },
    },
    {
        code: "zh-Hans", name: "简体中文", steam: ["schinese", "tchinese"], words: () => import("./lang/zh-Hans.json") as unknown as Module,
        faces: { load: () => import("./faces/zh"), display: "Noto Sans SC Variable", body: "Noto Sans SC Variable" },
    },
];
// to here

/** What to start in: what the player picked, or what they play in on Steam, or what their computer speaks. */
export function pickLanguage(chosen: string, steam: string | undefined, spoken: readonly string[]): string {
    const has = (code: string) => LANGUAGES.some((l) => l.code === code);
    if (has(chosen)) return chosen;
    const there = steam && LANGUAGES.find((l) => l.steam.includes(steam));
    if (there) return there.code;
    for (const s of spoken) {
        const base = s.toLowerCase().split("-")[0];
        const found = LANGUAGES.find((l) => l.code.toLowerCase().split("-")[0] === base);
        if (found) return found.code;
    }
    return "en";
}

/** Puts the whole game into a language. To be done before anything is printed; a failure leaves it in English. */
export async function useLanguage(code: string): Promise<void> {
    if (__PP_DEBUG__ && code === "qps") {
        const { pretend } = await import("./pretend");
        speak(await pretend(), "en");
        return;
    }
    const l = LANGUAGES.find((x) => x.code === code);
    if (!l?.words) return;
    const [{ default: words }] = await Promise.all([l.words(), l.faces?.load()]);
    speak(words, l.code);
    document.documentElement.lang = l.code;
    // every letter the language uses, once: a face comes in pieces, and a picture cannot wait for one
    fontsFor([...new Set(Object.values(words).join(""))].join(""), l.faces);
}
