import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/700-italic.css";
import "@fontsource/barlow-condensed/800-italic.css";
import "@fontsource/barlow-condensed/900-italic.css";
import "@fontsource/barlow-semi-condensed/400.css";
import "@fontsource/barlow-semi-condensed/500.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "@fontsource/barlow-semi-condensed/700.css";
import "@fontsource/doto/700.css";
import "@fontsource/doto/900.css";
import { query } from "./debug";
import { Game } from "./game/game";
import { Save } from "./game/save";
import { platform } from "./platform";
import { pickLanguage, useLanguage } from "./text/languages";
import { shown, t } from "./text/t";
import { backFromLanguage } from "./ui/settings";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const loading = document.getElementById("loading")!;
const bar = loading.querySelector(".bar > div") as HTMLElement;
const tip = loading.querySelector(".tip") as HTMLElement;

async function main(): Promise<void> {
    // the words first: everything after this prints some
    const save = new Save(platform.store);
    const code = (__PP_DEBUG__ && query("lang")) || pickLanguage(save.data.settings.language, platform.services?.language, platform.languages);
    let wordless: unknown = null;
    await useLanguage(code).catch((e) => (wordless = e));
    const game = new Game(canvas, save);
    if (wordless) game.log.report("The language", wordless);
    if (__PP_DEBUG__) (await import("./harness")).installHarness(game);
    await game.boot((p, what) => {
        bar.style.width = `${Math.round(p * 100)}%`;
        tip.textContent = shown(what);
    });
    backFromLanguage(game);
    loading.style.opacity = "0";
    setTimeout(() => loading.remove(), 700);
}

main().catch((e) => {
    console.error(e);
    tip.textContent = `${t("The games could not start. Reload the page to try again.")} (${e?.message ?? e})`;
});
