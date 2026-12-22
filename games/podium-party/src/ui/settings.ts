import type { Game } from "../game/game";
import { EVENT_INFOS, type EventId } from "../game/types";
import { ICONS, pictogram } from "./icons";
import { backBar, bar, choice, dialog, pageTitle, slider, toggle } from "./parts";
import { copyLog } from "./trouble";
import { h, keycaps } from "./ui";
import "./settings.css";

type Page = "display" | "audio" | "access" | "game";
const PAGES: [Page, string][] = [["display", "Display"], ["audio", "Audio"], ["access", "Comfort"], ["game", "Game"]];
let page: Page = "display";

/**
 * Settings, as a screen from the main menu or as an overlay on the pause menu. `back` says where
 * leaving goes; during an event the save tools stay away (nobody should swap careers mid-race).
 */
export function settings(game: Game, back: () => void, over = false): void {
    const s = game.save.data.settings;
    const applied = <T>(set: (v: T) => void) => (v: T) => {
        set(v);
        game.applySettings();
    };
    const body = h("div", { class: "set-body" });
    const pages: Record<Page, () => (HTMLElement | null)[]> = {
        display: () => [
            choice("Resolution", [[0.6, "Low"], [0.8, "Medium"], [1, "High"]] as const, () => [0.6, 0.8, 1].find((v) => Math.abs(v - s.resolution) < 0.01) ?? 1, applied<number>((v) => (s.resolution = v))),
            toggle("Shadows", () => s.shadows, applied((v) => (s.shadows = v))),
            toggle("Ink outlines", () => s.post, applied((v) => (s.post = v))),
        ],
        audio: () => [
            slider("Overall", () => s.master, applied((v) => (s.master = v))),
            slider("Music", () => s.music, applied((v) => (s.music = v))),
            slider("Effects and crowd", () => s.sfx, applied((v) => (s.sfx = v))),
        ],
        access: () => [
            toggle("Camera shake", () => s.cameraShake, applied((v) => (s.cameraShake = v))),
        ],
        game: () => [
            toggle("Instant replays", () => s.replays, applied((v) => (s.replays = v))),
            toggle("Pause when the window loses focus", () => s.pauseOnBlur, applied((v) => (s.pauseOnBlur = v))),
            over ? null : saveTools(game),
            h("div", { class: "option-row" }, h("span", { class: "label" }, "Something wrong?"), bar("Copy details", () => void copyLog(game), { slim: true }), h("span", { class: "hint" }, "Nothing is sent anywhere. Paste it into a message to us.")),
        ],
    };
    const show = (to: Page) => {
        page = to;
        body.replaceChildren(...pages[to]().filter((e): e is HTMLElement => !!e));
        for (const b of tabs.querySelectorAll<HTMLElement>("[role=tab]")) {
            b.classList.toggle("selected", b.dataset.page === to);
            b.setAttribute("aria-selected", String(b.dataset.page === to));
        }
    };
    const tabs = h("div", { class: "set-tabs", role: "tablist" }, ...PAGES.map(([id, label]) => h("button", { class: "chip", role: "tab", "data-nav": true, "data-page": id, onclick: () => show(id) }, h("span", {}, label))));
    show(page);
    const el = h("div", { class: "programme settings" }, pageTitle("Settings"), h("div", { class: "panel" }, tabs, body, h("div", { class: "set-foot" }, backBar(back))));
    const focus = tabs.querySelector<HTMLElement>(".selected");
    if (over) game.ui.overlay(el, { onBack: back, focus });
    else game.ui.show(el, { onBack: back, focus });
}

/** Taking a career to another computer, or keeping a spare. */
function saveTools(game: Game): HTMLElement {
    const file = h("input", { type: "file", accept: ".json,application/json", hidden: true });
    file.addEventListener("change", async () => {
        const picked = file.files?.[0];
        file.value = "";
        if (picked) confirmImport(game, await picked.text());
    });
    return h(
        "div",
        { class: "option-row" },
        h("span", { class: "label" }, "Your save"),
        bar("Export", () => exportSave(game), { slim: true }),
        bar("Import", () => file.click(), { slim: true }),
        file,
        h("span", { class: "hint" }, "Keep a copy, or carry your career to another computer.")
    );
}

function exportSave(game: Game): void {
    const name = `podium-party-save-${new Date().toISOString().slice(0, 10)}.json`;
    const url = URL.createObjectURL(new Blob([game.save.exportText()], { type: "application/json" }));
    h("a", { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    game.ui.toast(`Saved as ${name}`, 3200);
}

/** Shows whose career is in the file before it replaces the one in play. */
export function confirmImport(game: Game, text: string): void {
    const close = () => game.ui.overlay(null);
    const got = game.save.inspect(text);
    if ("error" in got) {
        const why = got.error === "newer" ? "It was made by a newer version of the game. Update this one first." : "That file is not a Podium Party save, or it has been damaged.";
        return dialog(game, "We cannot use that one", [why, "Nothing has been changed."], [bar("Never mind", close, { primary: true, slim: true })], close);
    }
    const { data } = got;
    const stars = Object.values(data.notes).reduce((n, l) => n + (l?.length ?? 0), 0);
    const use = () => {
        game.championship = null;
        game.party = false;
        game.save.adopt(data);
        game.refreshPlayer(1);
        game.refreshPlayer(2);
        game.applySettings();
        close();
        settings(game, () => game.home());
        game.ui.toast("That career is yours now", 3000);
    };
    dialog(
        game,
        `Carry on as ${data.profile.name}?`,
        [
            `${data.medals.gold} gold, ${data.medals.silver} silver, ${data.medals.bronze} bronze and ${stars} ${stars === 1 ? "star" : "stars"}.${got.bad.length ? " A few details in it could not be read and will be reset." : ""}`,
            "This replaces the career you have now. We will keep a copy of that, just in case.",
        ],
        [bar("Keep mine", close, { slim: true }), bar("Use this save", use, { icon: ICONS.check, primary: true, slim: true })],
        close
    );
}

/** The controls: this event's first if one is being played, then the ones that never change. */
export function controlsCard(game: Game, back: () => void, id?: EventId): void {
    const info = id && EVENT_INFOS[id];
    const line = (keys: string[], pad: string[], text: string) => h("div", { class: "ctl-row" }, keycaps(keys), keycaps(pad), h("span", {}, text));
    const el = h(
        "div",
        { class: "programme settings controls-card" },
        pageTitle("Controls"),
        h(
            "div",
            { class: "panel" },
            info ? h("div", { class: "ctl-event" }, h("span", { class: "ico", style: { background: info.color } }, pictogram(info.id, "picto")), h("div", {}, h("strong", {}, info.name), ...info.controls.map((c) => h("div", { class: "row" }, keycaps(game.hud.deviceKeys(c.keys)), h("span", {}, c.text))))) : null,
            h("div", { class: "ctl-row head" }, h("span", {}, "Keyboard"), h("span", {}, "Pad"), h("span", {}, "")),
            line(["←", "→"], ["A", "B"], "The two run buttons. A and D do the same, and so do the triggers"),
            line(["SPACE"], ["X"], "Action: jump, throw, draw, breathe"),
            line(["SHIFT"], ["SELECT"], "Call SHOWTIME, once all five bands are lit"),
            line(["ESC"], ["START"], "Pause"),
            h("div", { class: "set-foot" }, backBar(back))
        )
    );
    game.ui.overlay(el, { onBack: back });
}
