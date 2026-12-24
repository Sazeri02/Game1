import type { Game } from "../game/game";
import { FRAME_CAPS, presetOf, type Preset } from "../game/machine";
import { SPEEDS, TEXT_SIZES, type Assist } from "../game/save";
import { EVENT_INFOS, type EventId } from "../game/types";
import { PAD_FAMILIES, type PadFamily } from "../core/keyNames";
import { platform, type WindowMode } from "../platform";
import { become } from "./career";
import { caps, phrase } from "./glyphs";
import { ICONS, pictogram } from "./icons";
import { backBar, bar, choice, dialog, handOver, pageTitle, slider, tabbed, toggle } from "./parts";
import { rebinding } from "./rebind";
import { copyLog } from "./trouble";
import { h } from "./ui";
import "./settings.css";
import { LANGUAGES } from "../text/languages";
import { locale, t, tn, tr } from "../text/t";

type Page = "display" | "audio" | "controls" | "access" | "game";
const PAGES: [Page, string][] = [["display", tr("Display")], ["audio", tr("Audio")], ["controls", tr("Controls")], ["access", tr("Accessibility")], ["game", tr("Game")]];
let page: Page = "display";

const WINDOWS: Record<WindowMode, string> = { window: tr("Window"), fullscreen: tr("Full screen") };
// (the names of other people's machines: not to be translated)
const PADS: Record<PadFamily, string> = { xbox: "Xbox", playstation: "PlayStation", switch: "Switch", deck: "Steam Deck" };

/**
 * Settings, as a screen from the main menu or as an overlay on the pause menu. `back` says where
 * leaving goes; during an event the save tools stay away (nobody should swap careers mid-race).
 */
export function settings(game: Game, back: () => void, over = false): void {
    /** Pages hardly anybody opens are fetched when somebody does. */
    const open = <T>(page: Promise<T>, show: (page: T) => void) => void page.then(show).catch((e) => game.log.report("Settings", e));
    const s = game.save.data.settings;
    const m = game.machine.data;
    const applied = <T>(set: (v: T) => void) => (v: T) => {
        set(v);
        game.applySettings();
    };
    /** The same for what belongs to this machine. A part changed by hand makes the preset "custom". */
    const fitted = <T>(set: (v: T) => void) => (v: T) => {
        set(v);
        m.preset = presetOf(m);
        game.applyMachine();
    };
    /** ... and printed again, for the parts that change what the rest of the page says. */
    const picture = <T>(set: (v: T) => void) => (v: T) => {
        fitted(set)(v);
        again();
    };
    const pages: Record<Page, () => (HTMLElement | null)[]> = {
        display: () => [
            platform.windowModes.length
                ? choice(t("Window"), platform.windowModes.map((w) => [w, WINDOWS[w]] as const), () => platform.window, (v) => {
                      m.window = v;
                      // the window may refuse, or be changed by a key: print what it actually did
                      void platform.setWindow(v).then((got) => {
                          m.window = got;
                          game.machine.write();
                          if (body.isConnected && page === "display") again();
                      });
                  })
                : null,
            choice<Preset>(t("Quality"), [["low", t("Low")], ["medium", t("Medium")], ...(platform.services?.deck || m.preset === "deck" ? [["deck", PADS.deck] as const] : []), ["high", t("High")], ["ultra", t("Ultra")]], () => m.preset, (v) => {
                game.machine.use(v as Exclude<Preset, "custom">);
                game.applyMachine();
                again();
            }, m.picked === m.preset ? t("Picked for this computer the first time you played here.") : ""),
            slider(t("Resolution"), () => m.resolution, fitted((v) => (m.resolution = v)), { show: (v) => `${Math.round(v * 100)}%`, range: [0.5, 2, 0.05] }),
            toggle(t("Shadows"), () => m.shadows, picture((v) => (m.shadows = v))),
            toggle(t("Ink outlines"), () => m.post, picture((v) => ((m.post = v), (m.lens &&= v)))),
            toggle(t("Lens"), () => m.lens, picture((v) => ((m.lens = v), (m.post ||= v))), t("Focus, glow, and reflections on wet ground.")),
            choice(t("Crowd"), [["simple", t("Simple")], ["full", t("Full")]] as const, () => m.crowd, picture((v) => (m.crowd = v)), t("How many of them get a face when the camera comes close.")),
            choice(t("Smooth edges"), [[1, t("Off")], [2, "2×"], [4, "4×"]] as const, () => m.edges, picture((v) => (m.edges = v))),
            platform.setSync ? toggle(t("VSync"), () => m.vsync, fitted((v) => (platform.setSync!((m.vsync = v)))), t("Takes effect the next time you start the game.")) : null,
            choice(t("Frame cap"), FRAME_CAPS.map((f) => [f, f ? String(f) : t("No limit")] as const), () => m.cap as (typeof FRAME_CAPS)[number], fitted((v) => (m.cap = v))),
            over || __PP_DEMO__ ? null : h("div", { class: "option-row" }, h("span", { class: "label" }, t("How does it run here?")), bar(t("Benchmark"), () => open(import("./benchmark"), (p) => p.askBenchmark(game, () => settings(game, back))), { slim: true }), h("span", { class: "hint" }, t("Two minutes of the heaviest moments, and one file with the numbers."))),
        ],
        audio: () => [
            slider(t("Overall"), () => s.master, applied((v) => (s.master = v))),
            slider(t("Music"), () => s.music, applied((v) => (s.music = v))),
            slider(t("Effects"), () => s.sfx, applied((v) => (s.sfx = v))),
            slider(t("Crowd"), () => s.crowd, applied((v) => (s.crowd = v))),
            slider(t("Ray and Babs"), () => s.booth, applied((v) => (s.booth = v))),
        ],
        controls: () => [
            rebinding(game),
            choice(t("Print pad buttons as"), (["auto", ...PAD_FAMILIES] as const).map((f) => [f, f === "auto" ? t("Automatic") : PADS[f]] as const), () => m.pad, (v) => {
                m.pad = v;
                game.applyMachine();
                again();
            }),
            slider(t("Pad rumble"), () => s.rumble, applied((v) => (s.rumble = v)), { done: () => game.rumble.play("plant", 0) }),
        ],
        access: () => [
            choice<Assist>(t("Timing"), [[0, t("As designed")], [1, t("Kinder")], [2, t("Kinder still")], [3, t("Kindest")]], () => s.timing, applied((v) => (s.timing = v)), t("Every beat, board and release has more room. Your results carry a small mark, and that is all that changes.")),
            choice(t("Holding buttons"), [[false, t("Hold")], [true, t("Tap")]] as const, () => s.taps, applied((v) => (s.taps = v)), t("With Tap, one press begins a hold and the next one lets go.")),
            choice(t("Speed, playing alone"), SPEEDS.map((v) => [v, v === 1 ? t("Full") : `${Math.round(v * 100)}%`] as const), () => s.speed as (typeof SPEEDS)[number], applied((v) => (s.speed = v)), t("Slows the whole event down. Clocks and marks count the same.")),
            choice(t("Flashing lights"), [[true, t("Full")], [false, t("Reduced")]] as const, () => s.flashes, applied((v) => (s.flashes = v))),
            choice(t("Movement"), [[true, t("Full")], [false, t("Reduced")]] as const, () => s.motion, applied((v) => (s.motion = v)), t("Reduced stops the shaking, the speed lines and the sweeping changes of screen.")),
            toggle(t("Camera shake"), () => s.cameraShake, applied((v) => (s.cameraShake = v))),
            choice(t("Text"), TEXT_SIZES.map((v, i) => [v, [t("As printed"), t("Large"), t("Largest")][i]] as const), () => s.textSize as (typeof TEXT_SIZES)[number], applied((v) => (s.textSize = v))),
            toggle(t("High contrast"), () => s.contrast, applied((v) => (s.contrast = v))),
            toggle(t("Sounds in words"), () => s.soundCues, applied((v) => (s.soundCues = v)), t("The gun, the whistle and the crowd, written on screen as they happen.")),
            toggle(t("Mono sound"), () => s.mono, applied((v) => (s.mono = v))),
            h("div", { class: "option-row" }, h("span", { class: "label" }, t("Late picture or sound?")), bar(t("Check the timing"), () => open(import("./calibrate"), (p) => p.calibrate(game, () => settings(game, back, over), over)), { slim: true }), h("span", { class: "hint" }, m.displayLag || m.audioLag ? t("Allowing for {n} ms of picture and {audioLag} ms of sound.", { n: m.displayLag, audioLag: m.audioLag }) : t("For televisions and wireless headphones. It takes half a minute."))),
        ],
        game: () => [
            over ? null : languages(game),
            toggle(t("Instant replays"), () => s.replays, applied((v) => (s.replays = v))),
            toggle(t("Pause when the window loses focus"), () => s.pauseOnBlur, applied((v) => (s.pauseOnBlur = v))),
            over ? null : saveTools(game),
            h("div", { class: "option-row" }, h("span", { class: "label" }, t("Something wrong?")), bar(t("Copy details"), () => void copyLog(game), { slim: true }), platform.openLogs ? bar(t("Show the files"), platform.openLogs, { slim: true }) : null, h("span", { class: "hint" }, t("Nothing is sent anywhere. Paste it into a message to us."))),
            over ? null : h("div", { class: "option-row" }, h("span", { class: "label" }, t("Who made this?")), bar(t("Credits"), () => open(import("./credits"), (p) => p.credits(game, () => settings(game, back))), { slim: true })),
        ],
    };
    const { tabs, body, show } = tabbed(PAGES, (to) => {
        page = to;
        game.input.capture = null;
        return pages[to]();
    });
    /** Prints the page again after one choice changed others on it, leaving the focus where it was. */
    const again = () => {
        const items = () => Array.from(body.querySelectorAll<HTMLElement>("[data-nav]"));
        const at = items().indexOf(game.ui.focused!);
        const top = body.scrollTop;
        show(page);
        body.scrollTop = top;
        if (at >= 0) game.ui.setFocus(items()[at] ?? null, false);
    };
    const leave = () => {
        game.input.capture = null;
        back();
    };
    show(page);
    const el = h("div", { class: "programme settings" }, pageTitle(t("Settings")), h("div", { class: "panel" }, tabs, body, h("div", { class: "set-foot" }, backBar(leave))));
    const focus = tabs.querySelector<HTMLElement>(".selected");
    if (over) game.ui.overlay(el, { onBack: leave, focus });
    else game.ui.show(el, { onBack: leave, focus });
}

/** Every language under its own name, with a globe for whoever cannot read the one it is in. */
function languages(game: Game): HTMLElement {
    const row = choice(t("Language"), LANGUAGES.map((l) => [l.code, l.name, l.code] as const), () => locale, (code) => {
        if (code === locale) return;
        game.save.data.settings.language = code;
        game.save.write();
        // the boards round the stadium are printed as it is built, so it is built again
        try {
            sessionStorage.setItem(BACK_TO_SETTINGS, "1");
        } catch {
            // (a page that may keep nothing starts from the front)
        }
        location.reload();
    }, "", ICONS.language);
    row.classList.add("languages");
    return row;
}
const BACK_TO_SETTINGS = "pp-language";

/** After a change of language: the page it was changed on, to look at it. */
export function backFromLanguage(game: Game): void {
    try {
        if (!sessionStorage.getItem(BACK_TO_SETTINGS)) return;
        sessionStorage.removeItem(BACK_TO_SETTINGS);
    } catch {
        return;
    }
    page = "game";
    settings(game, () => game.home());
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
        h("span", { class: "label" }, t("Your save")),
        bar(t("Export"), () => exportSave(game), { slim: true }),
        bar(t("Import"), () => file.click(), { slim: true }),
        bar(t("Start over"), () => confirmStartOver(game), { slim: true }),
        file,
        h("span", { class: "hint" }, t("Keep a copy, carry your career to another computer, or begin a new one."))
    );
}

function exportSave(game: Game): void {
    handOver(game, `podium-party-save-${new Date().toISOString().slice(0, 10)}.json`, game.save.exportText());
}

function confirmStartOver(game: Game): void {
    const close = () => game.ui.overlay(null);
    const go = () => {
        become(game, game.save.blank());
        close();
        game.front();
    };
    dialog(
        game,
        t("Start over from nothing?"),
        [t("Medals, stars, records, kit and names all go, for everybody on this computer. Your settings stay."), t("We will keep one copy of the career you have now, just in case. Export it first if you know you want it back.")],
        [bar(t("Keep mine"), close, { primary: true, slim: true }), bar(t("Start over"), go, { slim: true })],
        close
    );
}

/** Shows whose career is in the file before it replaces the one in play. */
export function confirmImport(game: Game, text: string): void {
    const close = () => game.ui.overlay(null);
    const got = game.save.inspect(text);
    if ("error" in got) {
        const why = got.error === "newer" ? t("It was made by a newer version of the game. Update this one first.") : t("That file is not a Podium Party save, or it has been damaged.");
        return dialog(game, t("We cannot use that one"), [why, t("Nothing has been changed.")], [bar(t("Never mind"), close, { primary: true, slim: true })], close);
    }
    const { data } = got;
    const stars = Object.values(data.notes).reduce((n, l) => n + (l?.length ?? 0), 0);
    const use = () => {
        become(game, data);
        close();
        settings(game, () => game.home());
        game.ui.toast(t("That career is yours now"), 3000);
    };
    dialog(
        game,
        t("Carry on as {name}?", { name: data.profile.name }),
        [
            tn(stars, "{gold} gold, {silver} silver, {bronze} bronze and {n} star.", "{gold} gold, {silver} silver, {bronze} bronze and {n} stars.", { ...data.medals, n: stars }),
            ...(got.bad.length ? [t("A few details in it could not be read and will be reset.")] : []),
            t("This replaces the career you have now. We will keep a copy of that, just in case."),
        ],
        [bar(t("Keep mine"), close, { slim: true }), bar(t("Use this save"), use, { icon: ICONS.check, primary: true, slim: true })],
        close
    );
}

/** The controls: this event's first if one is being played, then the ones that never change. */
export function controlsCard(game: Game, back: () => void, id?: EventId): void {
    const info = id && EVENT_INFOS[id];
    const line = (cues: string[], text: string) => h("div", { class: "ctl-row" }, caps(cues), h("span", {}, phrase(text)));
    const el = h(
        "div",
        { class: "programme settings controls-card" },
        pageTitle(t("Controls")),
        h(
            "div",
            { class: "panel" },
            info ? h("div", { class: "ctl-event" }, h("span", { class: "ico", style: { background: info.color } }, pictogram(info.id, "picto")), h("div", {}, h("strong", {}, info.name), ...info.controls.map((c) => h("div", { class: "row" }, caps(c.keys), phrase(c.text))))) : null,
            line(["left", "right"], t("The two run buttons, left foot and right")),
            line(["action"], t("Action: jump, throw, draw, breathe")),
            line(["showtime"], t("Call SHOWTIME, once all five bands are lit")),
            line(["pause"], t("Pause")),
            h("div", { class: "set-foot" }, backBar(back), h("span", { class: "hint" }, t("Every button can be changed in Settings, Controls.")))
        )
    );
    game.ui.overlay(el, { onBack: back });
}
