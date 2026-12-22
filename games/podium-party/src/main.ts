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
import { Game } from "./game/game";
import { t } from "./text/t";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const loading = document.getElementById("loading")!;
const bar = loading.querySelector(".bar > div") as HTMLElement;
const tip = loading.querySelector(".tip") as HTMLElement;

async function main(): Promise<void> {
    const game = new Game(canvas);
    if (__PP_DEBUG__) (await import("./harness")).installHarness(game);
    await game.boot((p, t) => {
        bar.style.width = `${Math.round(p * 100)}%`;
        tip.textContent = t;
    });
    loading.style.opacity = "0";
    setTimeout(() => loading.remove(), 700);
}

main().catch((e) => {
    console.error(e);
    tip.textContent = t("The games could not start: ") + (e?.message ?? e) + ". Reload the page to try again.";
});
