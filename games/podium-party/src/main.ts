import "@fontsource/fredoka/400.css";
import "@fontsource/fredoka/600.css";
import "@fontsource/fredoka/700.css";
import "./ui/styles.css";
import { Game } from "./game/game";

const canvas = document.getElementById("game") as HTMLCanvasElement;
const loading = document.getElementById("loading")!;
const bar = loading.querySelector(".bar > div") as HTMLElement;
const tip = loading.querySelector(".tip") as HTMLElement;

async function main(): Promise<void> {
    const game = new Game(canvas);
    (window as any).__game = game;
    await game.boot((p, t) => {
        bar.style.width = `${Math.round(p * 100)}%`;
        tip.textContent = t;
    });
    loading.style.opacity = "0";
    setTimeout(() => loading.remove(), 700);
}

main().catch((e) => {
    console.error(e);
    tip.textContent = "Something went wrong: " + (e?.message ?? e);
});
