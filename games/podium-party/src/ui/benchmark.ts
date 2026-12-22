import type { Game } from "../game/game";
import { Benchmark, SCENES, Stopped, type Report } from "../game/benchmark";
import { ICONS } from "./icons";
import { phrase } from "./glyphs";
import { bar, dialog, handOver, pageTitle } from "./parts";
import { h } from "./ui";
import "./benchmark.css";

const PRESET = { low: "Low", medium: "Medium", high: "High", ultra: "Ultra", custom: "Custom" };

/** What is about to happen, and then it does. `back` returns to the page it was asked for on. */
export function askBenchmark(game: Game, back: () => void): void {
    dialog(
        game,
        "Two minutes, hands off",
        [
            "The game will play itself through its heaviest moments with the picture as you have set it, and time every frame.",
            "Then you get one file with the numbers in it. Nothing you see will count, and nothing is sent anywhere.",
        ],
        [bar("Not now", () => game.ui.overlay(null), { slim: true }), bar("Start", () => void run(game, back), { icon: ICONS.play, primary: true, slim: true })],
        () => game.ui.overlay(null)
    );
}

async function run(game: Game, back: () => void): Promise<void> {
    game.ui.overlay(null);
    const at = h("b", {});
    const name = h("span", {});
    const tag = h("div", { class: "bench-tag" }, at, name, h("i", {}, phrase("{pause} to stop")));
    document.getElementById("ui")!.append(tag);
    const test = new Benchmark(game, (i, what) => {
        at.textContent = `${i + 1}/${SCENES.length}`;
        name.textContent = what;
    });
    let report: Report | null = null;
    try {
        report = await test.run();
    } catch (e) {
        if (!(e instanceof Stopped)) game.log.report("The benchmark", e);
    }
    tag.remove();
    await game.ui.fadeOut();
    await game.setVenue("stadium");
    game.enterMenus();
    game.hud.clear();
    if (report) results(game, report, back);
    else back();
    game.ui.fadeIn();
    if (report) save(game, report);
    else game.ui.toast("Stopped. Nothing was saved.", 2600);
}

export const fileName = (r: Report) => `podium-party-benchmark-${r.picture.preset}-${String(r.picture.drawn).replace(" by ", "x")}-${r.when.slice(0, 16).replace(/[:T]/g, "-")}.json`;

const save = (game: Game, r: Report) => handOver(game, fileName(r), JSON.stringify(r, null, 1));

function results(game: Game, r: Report, back: () => void): void {
    const row = (name: string, s: { fps: number; low1: number; longest: number }, cls = "") => h("tr", { class: cls }, h("td", {}, name), h("td", {}, s.fps.toFixed(0)), h("td", {}, s.low1.toFixed(0)), h("td", {}, `${s.longest.toFixed(0)} ms`));
    const done = bar("Done", back, { icon: ICONS.check, primary: true, slim: true });
    const el = h(
        "div",
        { class: "programme settings benchmark" },
        pageTitle("Benchmark", `${PRESET[r.picture.preset as keyof typeof PRESET]}, ${r.picture.drawn}`),
        h(
            "div",
            { class: "panel" },
            h(
                "table",
                {},
                h("thead", {}, h("tr", {}, h("th", {}, "Frames a second"), h("th", {}, "Usually"), h("th", {}, "At worst"), h("th", {}, "Longest wait"))),
                h("tbody", {}, ...r.scenes.map((s) => row(s.name, s)), row("Altogether", r.overall, "all"))
            ),
            h("p", { class: "bench-file" }, "Saved as ", h("b", {}, fileName(r)), ". “At worst” is the slowest hundredth of it."),
            h("div", { class: "set-foot" }, bar("Save it again", () => save(game, r), { slim: true }), done)
        )
    );
    game.ui.show(el, { onBack: back, focus: done });
}
