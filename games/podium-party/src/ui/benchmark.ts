import type { Game } from "../game/game";
import { Benchmark, SCENES, Stopped, type Report } from "../game/benchmark";
import { ICONS } from "./icons";
import { phrase } from "./glyphs";
import { bar, dialog, handOver, pageTitle } from "./parts";
import { h } from "./ui";
import "./benchmark.css";
import { shown, t, tr } from "../text/t";
import { rich } from "./dom";

const PRESET = { low: tr("Low"), medium: tr("Medium"), high: tr("High"), ultra: tr("Ultra"), custom: tr("Custom") };

/** What is about to happen, and then it does. `back` returns to the page it was asked for on. */
export function askBenchmark(game: Game, back: () => void): void {
    dialog(
        game,
        t("Two minutes, hands off"),
        [
            t("The game will play itself through its heaviest moments with the picture as you have set it, and time every frame."),
            t("Then you get one file with the numbers in it. Nothing you see will count, and nothing is sent anywhere."),
        ],
        [bar(t("Not now"), () => game.ui.overlay(null), { slim: true }), bar(t("Start"), () => void run(game, back), { icon: ICONS.play, primary: true, slim: true })],
        () => game.ui.overlay(null)
    );
}

async function run(game: Game, back: () => void): Promise<void> {
    game.ui.overlay(null);
    const at = h("b", {});
    const name = h("span", {});
    const tag = h("div", { class: "bench-tag" }, at, name, h("i", {}, phrase(tr("{pause} to stop"))));
    document.getElementById("ui")!.append(tag);
    const test = new Benchmark(game, (i, what) => {
        at.textContent = `${i + 1}/${SCENES.length}`;
        name.textContent = shown(what);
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
    else game.ui.toast(t("Stopped. Nothing was saved."), 2600);
}

export const fileName = (r: Report) => `podium-party-benchmark-${r.picture.preset}-${String(r.picture.drawn).replace(" by ", "x")}-${r.when.slice(0, 16).replace(/[:T]/g, "-")}.json`;

const save = (game: Game, r: Report) => handOver(game, fileName(r), JSON.stringify(r, null, 1));

function results(game: Game, r: Report, back: () => void): void {
    const row = (name: string, s: { fps: number; low1: number; longest: number }, cls = "") => h("tr", { class: cls }, h("td", {}, name), h("td", {}, s.fps.toFixed(0)), h("td", {}, s.low1.toFixed(0)), h("td", {}, t("{n} ms", { n: s.longest.toFixed(0) })));
    const done = bar(t("Done"), back, { icon: ICONS.check, primary: true, slim: true });
    const el = h(
        "div",
        { class: "programme settings benchmark" },
        pageTitle(t("Benchmark"), `${shown(PRESET[r.picture.preset as keyof typeof PRESET])}, ${r.picture.drawn}`),
        h(
            "div",
            { class: "panel" },
            h(
                "table",
                {},
                h("thead", {}, h("tr", {}, h("th", {}, t("Frames a second")), h("th", {}, t("Usually")), h("th", {}, t("At worst")), h("th", {}, t("Longest wait")))),
                h("tbody", {}, ...r.scenes.map((s) => row(s.name, s)), row(t("Altogether"), r.overall, "all"))
            ),
            h("p", { class: "bench-file" }, ...rich(t("Saved as {file}. “At worst” is the slowest hundredth of it."), { file: h("b", {}, fileName(r)) })),
            h("div", { class: "set-foot" }, bar(t("Save it again"), () => save(game, r), { slim: true }), done)
        )
    );
    game.ui.show(el, { onBack: back, focus: done });
}
