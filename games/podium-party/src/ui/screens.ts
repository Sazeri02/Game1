import { Vector3 } from "../engine/babylon";
import { ACCESSORIES, FREE_ACCESSORIES, GOLD_SPIKES, HAIR_COLORS, HAIR_STYLES, SHOE_COLORS, SKIN_TONES, type HairStyle } from "../characters/appearance";
import { ACCESSORY_NAMES, FOOTWEAR, FOOTWEAR_NAMES, VESTS, VEST_NAMES, type Footwear, type Vest } from "../characters/wardrobe";
import { CELEBRATIONS, type Celebration } from "../anim/clips";
import { PARTY_PIECE_IDS } from "../anim/partyPieces";
import { platform } from "../platform";
import { TOTAL_STARS } from "../game/notes";
import { noteRow } from "./noteRow";
import { WEEKS } from "../game/season/season";
import { SLOTS } from "../game/season/story";
import { UNLOCKS } from "../game/unlocks";
import { seasonFinale, seasonGamesSoFar, seasonGo, seasonLeave, seasonStart } from "./season";
import type { Ghost } from "../game/ghosts";
import { findGhost, ghostLine, ghostRow } from "./ghosts";
import { shown, t, tn, tr } from "../text/t";
import { choiceRow, unlockRow } from "./unlocks";
import { studio } from "./studio";
import type { Game } from "../game/game";
import { BLOOPERS, BLOOPER_IDS } from "../game/bloopers";
import { Championship } from "../game/championship";
import { NATIONS, flagDataUrl, nationByCode, shortName } from "../game/nations";
import { EVENT_INFOS, EVENT_ORDER, HALF_TIME, formatValue, isBetter, type Competitor, type EventId, type EventInfo, type EventOutcome, type ResultRow, type Difficulty, type StageId } from "../game/types";
import { pickLine, RIVALS } from "../game/rivals";
import { rivalTour, tourPoint } from "../game/tour";
import type { MoodName } from "../world/mood";
import { sunsetCircuit } from "../game/circuit";
import { PLAYTEST, playtestRows, savePlaytestLog } from "../game/playtest";
import { ICONS, icon, pictogram } from "./icons";
import { coast, poster } from "./posters";
import { portrait } from "./portrait";
import { nameEntry } from "./naming";
import { backBar, bar, capital, chip, helped, list, number, ordinal, pageTitle, slider } from "./parts";
import { controlsCard, settings as settingsPage } from "./settings";
import { saveNotice } from "./trouble";
import { rich } from "./dom";
import { h, lampDigits } from "./ui";
import { seatMark } from "./seat";
import { seatTag } from "./tone";
import { SEATS, type Seat } from "../core/input";
import { caps, phrase, worded } from "./glyphs";
import { joinScreen } from "./join";
import { eveningStrip, partyStart, playShow } from "./partyNight";
import { records as recordsPage } from "./records";
import { carryOver } from "./carryOver";
import { flashNote, newcomer } from "./firstRun";
import { fullGame } from "./fullGame";
import { filmReel, filmReplay } from "./film";
import mark from "./wordmark.svg";

export { bar, pageTitle } from "./parts";
export { flashNote } from "./firstRun";
export { brokeDown, cannotCarryOn, saveNotice } from "./trouble";
export { confirmImport } from "./settings";

// ======================================================================================
// Building blocks of the printed programme
// ======================================================================================

/** The lettering is one continuous die-cut, shared with the loading screen. */
function wordmark(small = false): HTMLElement {
    return h(
        "div",
        { class: `wordmark${small ? " small" : ""}` },
        small ? null : coast(),
        // (the game’s name is the same everywhere: from here on, not to be translated)
        h("img", { src: mark, alt: "Podium Party" }),
        h("div", { class: "tag" }, icon(ICONS.star), document.createTextNode(__PP_DEMO__ ? "Summer Games · Demo" : "Summer Games"), icon(ICONS.star))
        // to here
    );
}

let unmutedLevel = 1;

function quickControls(game: Game): HTMLElement {
    const s = game.save.data.settings;
    const audio = h("button", {
        "data-nav": true,
        onclick: () => {
            if (s.master > 0) {
                unmutedLevel = s.master;
                s.master = 0;
            } else s.master = unmutedLevel;
            game.applySettings();
            syncSound();
        },
    });
    const syncSound = () => {
        audio.replaceChildren(icon(s.master ? ICONS.sound : ICONS.muted));
        audio.title = s.master ? t("Mute") : t("Unmute");
        audio.setAttribute("aria-label", audio.title);
    };
    syncSound();
    // A toggle replaces its glyph during the click. Stop it here so the title's
    // tap-anywhere handler cannot mistake the detached SVG for the playfield.
    const controls = h("div", { class: "quick-controls", onclick: (e: MouseEvent) => e.stopPropagation() }, audio);
    if (!platform.windowModes.length) return controls;
    controls.append(h("button", {
        "data-nav": true,
        class: "full",
        "aria-label": t("Toggle full screen"),
        title: t("Toggle full screen"),
        onclick: async () => {
            const want = platform.window === "window" ? "fullscreen" : "window";
            if ((await platform.setWindow(want)) !== want) game.ui.toast(t("Full screen is unavailable"));
        },
    }, icon(ICONS.fullscreen), icon(ICONS.window)));
    return controls;
}

/** The event stamps and the local player count printed along the lower margin. */
function programmeStrip(): HTMLElement {
    return h(
        "div",
        { class: "programme-strip" },
        h("span", { class: "players" }, icon(ICONS.players), t("1–4 Players")),
        h("div", { class: "stamps", "aria-hidden": true }, ...EVENT_ORDER.map((id) =>
            h("span", { style: { color: EVENT_INFOS[id].color } }, pictogram(id))
        )),
        h("span", {}, tn(EVENT_ORDER.length, "{n} Event", "{n} Events"))
    );
}

export function medalDots(gold: number, silver: number, bronze: number): HTMLElement {
    const one = (kind: string, n: number, label: string) => h("span", { title: label, "aria-label": `${n} ${label}` }, h("span", { class: `medal-dot ${kind}` }), String(n));
    return h("div", { class: "medal-counts" }, one("gold", gold, t("Gold")), one("silver", silver, t("Silver")), one("bronze", bronze, t("Bronze")));
}

// ======================================================================================
// Title & main menu
// ======================================================================================
export function title(game: Game): void {
    game.enterMenus();
    game.setAttractMode("orbit");
    const start = h(
        "button",
        { class: "press-start", "data-nav": true },
        worded({ touch: tr("Tap to start"), gamepad: tr("Press {ok} to start"), keyboard: tr("Press {ok} to start") }),
        icon(ICONS.fast)
    );
    const el = h(
        "div",
        {
            class: "title-screen",
            onclick: (e: MouseEvent) => {
                game.audio.unlock();
                if (!(e.target as Element).closest("button")) game.audio.select();
                if (newcomer(game)) return void firstRace(game);
                game.audio.playMusic("menu");
                mainMenu(game);
            },
        },
        h("div", { class: "title-lockup" }, wordmark(), start),
        quickControls(game),
        programmeStrip()
    );
    game.ui.show(el, { focus: start });
    saveNotice(game);
    if (__PP_DEMO__ || !carryOver(game)) flashNote(game);
}

/**
 * The opening race: straight from the title to the track, with no menu in between and only the beat to
 * learn (events/debut.ts). It counts like any other race.
 */
export async function firstRace(game: Game): Promise<void> {
    game.save.data.hints.push("debut");
    game.save.write();
    game.players = 1;
    const outcome = await game.runEvent("sprint", game.makeField(), { debut: true, rain: false, again: () => void firstRace(game), onQuit: () => mainMenu(game) });
    if (!outcome) return;
    tallyMedals(game, outcome);
    results(game, outcome, {
        onContinue: async () => {
            game.endEvent();
            await game.runCeremony(outcome);
            await game.ui.fadeOut();
            game.enterMenus();
            mainMenu(game);
            game.ui.fadeIn();
            game.ui.toast(tn(EVENT_ORDER.length, "That is the beat. There is an event built on it", "That is the beat. {number} events are built on it, in any order you like", { number: capital(number(EVENT_ORDER.length)) }), 5200);
        },
        onRetry: () => {
            game.endEvent();
            void firstRace(game);
        },
    });
}

export function mainMenu(game: Game): void {
    game.setAttractMode("menu");
    const p = game.playerCompetitor();
    const m = game.save.data.medals;
    const saved = game.save.data.games;
    const season = game.save.data.season;
    const mode = (label: string, detail: string, mark: keyof typeof ICONS, run: () => void) => {
        const b = bar(label, run, { icon: ICONS[mark], primary: mark === "podium" });
        b.classList.add("mode", mark);
        b.setAttribute("aria-label", label);
        b.setAttribute("aria-description", detail);
        b.lastElementChild!.setAttribute("data-detail", detail);
        if (mark === "dusk") b.append(coast());
        return b;
    };
    const first = saved
        ? mode(t("Resume the Games · {n}/{of}", { n: saved.results.length, of: saved.events.length }), t("Continue your championship"), "podium", () => resumeChampionship(game))
        : mode(t("Summer Games"), tn(EVENT_ORDER.length, "One-event championship", "{number}-event championship", { number: capital(number(EVENT_ORDER.length)) }), "podium", () => championshipStart(game));
    const el = h(
        "div",
        { class: "main-menu" },
        h(
            "div",
            { class: "left" },
            wordmark(true),
            h(
                "div",
                { class: "menu" },
                first,
                saved ? mode(t("New Summer Games"), t("Start a new championship"), "podium", () => championshipStart(game)) : null,
                __PP_DEMO__ ? null : season ? mode(t("Resume the Season"), t("Week {n} of {of} · {slot}", { n: season.week, of: WEEKS, slot: t(SLOTS[season.slot].name) }), "paper", () => seasonGo(game)) : mode(t("The Season"), t("Ten weeks on the air · Solo"), "paper", () => seasonStart(game)),
                mode(t("Party night"), __PP_DEMO__ ? t("Three events and a mascot dash · 2–4 players") : t("Seven events and a half-time show · 2–4 players"), "players", () => partyStart(game)),
                mode(t("Quick play"), t("Pick an event · 1–4 players"), "stopwatch", () => eventSelect(game)),
                mode(t("Sunset Circuit"), t("Daily score attack · Solo"), "dusk", () => sunsetCircuit(game)),
                __PP_DEMO__ ? mode(t("The full game"), t("What else is in the programme"), "star", () => fullGame(game)) : mode(t("Rival tour"), t("Best of three · Solo"), "flag", () => rivalTour(game)),
                bar(t("My athlete"), () => athleteEditor(game), { icon: ICONS.athlete }),
                bar(t("Records"), () => records(game), { icon: ICONS.records }),
                bar(t("How to play"), () => howToPlay(game), { icon: ICONS.help }),
                bar(t("Settings"), () => settings(game), { icon: ICONS.settings }),
                platform.quit ? bar(t("Quit"), platform.quit, { icon: ICONS.flag }) : null,
                PLAYTEST ? bar(t("Save playtest log · {n}", { n: playtestRows().length }), () => (savePlaytestLog(), mainMenu(game)), { icon: ICONS.records, slim: true }) : null
            ),
            h(
                "div",
                { class: "pass", "aria-label": t("Your accreditation") },
                portrait(p.appearance),
                h("div", { class: "identity" },
                    h("div", { class: "name" }, p.name),
                    h("div", { class: "nation" }, h("img", { class: "flag", src: flagDataUrl(p.nation), alt: "" }), p.nation.name)),
                medalDots(m.gold, m.silver, m.bronze)
            )
        ),
        quickControls(game)
    );
    game.ui.show(el, { onBack: () => title(game), focus: first });
}

// ======================================================================================
// Athlete editor
// ======================================================================================
export function athleteEditor(game: Game, onDone?: () => void, which: Seat = 1): void {
    game.setAttractMode("editor", which);
    const save = game.save;
    const prof = save.profile(which);
    const app = prof.appearance;
    const rebuild = () => {
        save.write();
        game.honours.award("KIT");
        game.refreshPlayer(which);
        game.setAttractMode("editor", which);
        // a celebration is shown as it is chosen
        if (show && show !== "any") game.athleteFor(game.human(which)).play(show, { fade: 0.2, restart: true });
        show = null;
    };
    let show: Celebration | "any" | null = null;
    const swatchRow = (colors: string[], current: () => string, set: (c: string) => void) => {
        const row = h("div", { class: "swatches" });
        const render = () => {
            row.innerHTML = "";
            for (const c of colors) {
                row.append(
                    h("div", {
                        class: `swatch${current() === c ? " selected" : ""}`,
                        style: { background: c },
                        "data-nav": true,
                        role: "button",
                        "aria-label": c,
                        "aria-pressed": String(current() === c),
                        tabindex: 0,
                        onclick: () => {
                            set(c);
                            render();
                            rebuild();
                        },
                    })
                );
            }
        };
        render();
        return row;
    };
    const chipRow = <T extends string>(items: readonly T[], current: () => T, set: (v: T) => void, label: (v: T) => string = (v) => v, earned?: (v: T) => string | null) =>
        choiceRow(game, { items, on: (v) => current() === v, set: (v) => (set(v), rebuild()), label, earned });
    const flags = h("div", { class: "flag-grid" });
    const renderFlags = () => {
        flags.innerHTML = "";
        for (const n of NATIONS) {
            flags.append(
                h("img", {
                    src: flagDataUrl(n),
                    title: n.name,
                    alt: n.name,
                    role: "button",
                    tabindex: 0,
                    "aria-pressed": String(prof.nation === n.code),
                    class: prof.nation === n.code ? "selected" : "",
                    "data-nav": true,
                    onclick: () => {
                        prof.nation = n.code;
                        app.accessoryColor = n.kit.accent;
                        nationLabel.textContent = shown(n.name);
                        renderFlags();
                        rebuild();
                    },
                })
            );
        }
    };
    const nationLabel = h("span", { class: "val" }, nationByCode(prof.nation).name);
    renderFlags();
    const nameField = h("button", {
        class: "name-input", "data-nav": true, "aria-label": t("Athlete name"),
        onclick: () => nameEntry(game, {
            title: t("What do we call you?"), value: prof.name, max: 16,
            done: (name) => {
                prof.name = name;
                nameField.firstChild!.textContent = name;
                save.write();
            },
            closed: () => game.ui.setFocus(nameField, false),
        }),
    }, h("span", {}, prof.name), h("small", {}, t("Change")));
    const buildSlider = slider(t("Build"), () => app.build, (v) => (app.build = v), { done: rebuild });
    const heightSlider = slider(t("Height"), () => (app.height - 0.92) / 0.16, (v) => (app.height = 0.92 + v * 0.16), { done: rebuild });
    const hairLabel: Record<HairStyle, string> = { crop: t("Crop"), spiky: t("Spiky"), ponytail: t("Ponytail"), bob: t("Bob"), afro: t("Afro"), buns: t("Buns"), mohawk: t("Mohawk"), long: t("Long"), curly: t("Curly"), bald: t("Bald") };
    const pieces: Record<Celebration, string> = { celebrateJump: t("Jump"), celebrateFlex: t("Flex"), celebrateAirplane: t("Aeroplane"), celebrateDance: t("Two-step"), robot: t("The robot"), bow: t("Take a bow"), guitar: t("Air guitar"), meantIt: t("I meant that"), tea: t("Tea break") };
    type Party = Celebration | "any";
    const done = () => {
        save.write();
        game.refreshPlayer(which);
        if (onDone) onDone();
        else mainMenu(game);
    };
    const tabs = h("div", { class: "tabs" }, ...SEATS.map((n) => {
        const tab = chip(n === 1 ? t("You") : `${seatTag(n)} ${shown(shortName(save.profile(n).name))}`, n === which, () => n !== which && athleteEditor(game, onDone, n));
        tab.setAttribute("aria-label", n === 1 ? t("Your athlete") : t("Player {n}’s athlete", { n }));
        return tab;
    }));
    const el = h(
        "div",
        { class: "editor" },
        h(
            "div",
            { class: "panel" },
            h("div", { class: "editor-head", "data-sticky": true }, h("h1", {}, which === 1 ? t("My athlete") : t("Player {n}", { n: which })), tabs),
            h("h3", {}, t("Name")),
            nameField,
            h("h3", {}, t("Nation"), nationLabel),
            flags,
            h("h3", {}, t("Skin")),
            swatchRow(SKIN_TONES, () => app.skin, (c) => (app.skin = c)),
            h("h3", {}, t("Hair")),
            chipRow(HAIR_STYLES, () => app.hairStyle, (v) => (app.hairStyle = v), (v) => hairLabel[v]),
            h("div", { style: { height: "10px" } }),
            swatchRow(HAIR_COLORS, () => app.hair, (c) => (app.hair = c)),
            h("h3", {}, t("Eyelashes")),
            chipRow(["yes", "no"] as const, () => (app.lashes ? "yes" : "no"), (v) => (app.lashes = v === "yes"), (v) => (v === "yes" ? t("On") : t("Off"))),
            h("h3", {}, t("Vest")),
            chipRow<Vest | "nation">(["nation", ...VESTS], () => app.vest ?? "nation", (v) => (app.vest = v === "nation" ? undefined : v), (v) => (v === "nation" ? t("Your nation’s") : t(VEST_NAMES[v])), (v) => (v === "nation" ? null : v)),
            h("h3", {}, t("On your feet")),
            chipRow<Footwear | "spikes">(["spikes", ...FOOTWEAR], () => app.footwear ?? "spikes", (v) => (app.footwear = v === "spikes" ? undefined : v), (v) => (v === "spikes" ? t("Spikes") : t(FOOTWEAR_NAMES[v])), (v) => (v === "spikes" ? null : v)),
            h("div", { style: { height: "10px" } }),
            swatchRow(save.unlocked("goldSpikes") ? [...SHOE_COLORS, GOLD_SPIKES] : SHOE_COLORS, () => app.shoes, (c) => ((app.shoes = c), (app.footwear = undefined))),
            h("h3", {}, t("Accessory")),
            chipRow(ACCESSORIES, () => app.accessory, (v) => (app.accessory = v), (v) => t(ACCESSORY_NAMES[v]), (v) => (FREE_ACCESSORIES.includes(v) ? null : v)),
            h("h3", {}, t("When you win")),
            chipRow<Party>(["any", ...CELEBRATIONS, ...PARTY_PIECE_IDS], () => app.party ?? "any", (v) => ((app.party = v === "any" ? undefined : v), (show = v)), (v) => (v === "any" ? t("Whatever feels right") : pieces[v]), (v) => ((PARTY_PIECE_IDS as string[]).includes(v) ? v : null)),
            h("h3", {}, t("Shape")),
            buildSlider,
            heightSlider,
            h("div", { class: "row editor-foot", "data-sticky": true }, bar(t("The studio"), () => (save.write(), studio(game, done)), { icon: ICONS.film }), bar(t("Done"), done, { icon: ICONS.check, primary: true }))
        )
    );
    game.ui.show(el, { onBack: done, focus: flags.querySelector("img.selected") as HTMLElement });
}

// ======================================================================================
// Event tickets & quick play
// ======================================================================================
export function ticket(game: Game, stage: StageId, onPick: () => void, opts: { badge?: HTMLElement | null; done?: boolean; meta?: HTMLElement | string; no?: number; sky?: HTMLElement | null } = {}): HTMLElement {
    if (stage === "halfTime") {
        return h(
            "div",
            { class: `ticket wild${opts.done ? " done" : ""}`, "data-nav": true, role: "button", tabindex: 0, "aria-label": HALF_TIME.name, onclick: onPick },
            h("div", { class: "field halfTime", style: { background: HALF_TIME.color } }, poster("halfTime"), opts.no ? h("span", { class: "no" }, String(opts.no).padStart(2, "0")) : null),
            h("div", { class: "name" }, HALF_TIME.name),
            h("div", { class: "meta" }, opts.meta ?? HALF_TIME.tagline),
            opts.sky ?? null
        );
    }
    const id = stage;
    const info = EVENT_INFOS[id];
    const pb = game.save.pbs(1)[id];
    // a party sees whose mark is the one to beat
    const bests = game.party ? SEATS.slice(0, game.players).map((s) => ({ s, v: game.save.pbs(s)[id] })).filter((b): b is { s: Seat; v: number } => b.v !== undefined).sort((a, b) => (isBetter(info, a.v, b.v) ? -1 : 1)) : [];
    const meta = opts.meta ?? (bests.length ? h("span", {}, ...rich(t("Best here {who} {mark}"), { who: seatMark(bests[0].s), mark: h("b", {}, formatValue(info, bests[0].v)) })) : pb !== undefined && !game.party ? h("span", {}, ...rich(t("Your best {mark}"), { mark: h("b", {}, formatValue(info, pb)) })) : info.tagline);
    const { babs, notes } = game.save.goals(id);
    const got = notes.filter((n) => n.done).length;
    const stars = h("div", { class: `stars${babs ? " babs" : ""}`, "aria-label": babs ? t("{n} of 3 on Babs’s list", { n: got }) : t("{n} of 3 coach’s notes", { n: got }) }, ...[0, 1, 2].map((i) => icon(babs ? ICONS.check : ICONS.star, `ico star${i < got ? " got" : ""}`)));
    return h(
        "div",
        { class: `ticket${opts.done ? " done" : ""}`, "data-nav": true, role: "button", tabindex: 0, "aria-label": info.name, onclick: onPick },
        h("div", { class: `field ${id}`, style: { background: info.color } },
            poster(id), h("span", { class: "no" }, String(opts.no ?? EVENT_ORDER.indexOf(id) + 1).padStart(2, "0")), stars
        ),
        opts.badge ?? null,
        h("div", { class: "name" }, info.name),
        h("div", { class: "meta" }, meta),
        opts.sky ?? null
    );
}

/** A ticket with no event on it: the lucky dip, or the ceremony the schedule is heading for. */
export function wildTicket(id: "lucky" | "ceremony", name: string, meta: string, onPick?: () => void): HTMLElement {
    const inner = [h("div", { class: `field ${id}` }, poster(id)), h("div", { class: "name" }, name), h("div", { class: "meta" }, meta)];
    return onPick
        ? h("div", { class: "ticket wild", "data-nav": true, role: "button", tabindex: 0, "aria-label": name, onclick: onPick }, ...inner)
        : h("div", { class: "ticket wild still" }, ...inner);
}

/** Event, hour and weather all out of the drum. The last one drawn is left out of the next draw. */
let lastDip: EventId | null = null;
function luckyDip(game: Game): void {
    const draw = <T>(from: readonly T[]) => from[Math.floor(Math.random() * from.length)];
    lastDip = draw(EVENT_ORDER.filter((id) => id !== lastDip));
    const sky = { time: draw(["day", "dusk", "night"] as const), rain: Math.random() < 0.35 };
    void playQuick(game, lastDip, undefined, sky);
}

function playersGroup(game: Game, onChange: () => void): HTMLElement {
    const row = h("div", { class: "group" });
    const render = () => {
        row.innerHTML = "";
        row.append(h("span", { class: "label" }, t("Players")));
        const set = (players: number) => {
            game.players = players;
            render();
            onChange();
            game.ui.setFocus(row.querySelector(".selected"), false);
        };
        row.append(
            chip(t("Solo"), !game.party, () => set(1)),
            chip(game.party ? t("Party of {n}", { n: number(game.players) }) : t("Party"), game.party, () => joinScreen(game, { done: set, cancel: () => set(game.players) }))
        );
    };
    render();
    return row;
}

export const LEVELS: Record<Difficulty, string> = { easy: tr("Easy"), normal: tr("Normal"), hard: tr("Hard"), legend: tr("Legend") };

export function difficultyGroup(game: Game): HTMLElement {
    const row = h("div", { class: "group" });
    const render = () => {
        row.innerHTML = "";
        row.append(h("span", { class: "label" }, t("Rivals")));
        const levels: Difficulty[] = game.save.unlocked("legend") ? ["easy", "normal", "hard", "legend"] : ["easy", "normal", "hard"];
        for (const d of levels) {
            row.append(
                chip(LEVELS[d], game.save.data.settings.difficulty === d, () => {
                    game.save.data.settings.difficulty = d;
                    game.save.write();
                    render();
                })
            );
        }
    };
    render();
    return row;
}

export function eventSelect(game: Game): void {
    game.championship = null;
    game.setAttractMode("events");
    const hint = h("div", { class: "note who-plays" });
    const ghosts = ghostRow(game);
    const syncHint = () => {
        hint.style.display = game.party ? "" : "none";
        ghosts.style.display = game.party ? "none" : "";
        hint.replaceChildren(...SEATS.slice(0, game.players).map((s) => h("span", {}, seatMark(s), caps(["left", "right", "action"], s))), h("span", {}, t("Race side by side, or take turns in the field.")));
    };
    const tickets = h("div", { class: `tickets ${EVENT_ORDER.length > 5 ? "many" : "few"}` });
    const time = h("div", { class: "group sky-group session-time", role: "group", "aria-label": t("Time of day") }, h("span", { class: "label" }, t("Time")));
    for (const [id, label] of [["day", t("Day")], ["dusk", t("Sunset")], ["night", t("Night")]] as const) {
        const button = chip(label, game.sessionTime === id, () => {
            game.setSessionTime(id);
            el.dataset.light = game.sessionTime;
            for (const c of time.querySelectorAll(".chip")) {
                c.classList.toggle("selected", c === button);
                c.setAttribute("aria-pressed", String(c === button));
            }
        });
        button.prepend(icon(ICONS[id]));
        time.append(button);
    }
    // the pool has a roof: rain is for the stadium events
    const sky = h("div", { class: "group sky-group session-sky", role: "group", "aria-label": t("Weather") }, h("span", { class: "label" }, t("Sky")));
    for (const [rain, label] of [[false, t("Dry")], [true, t("Rain")]] as const) {
        const button = chip(label, game.sessionRain === rain, () => {
            game.setSessionRain(rain);
            for (const c of sky.querySelectorAll(".chip")) {
                c.classList.toggle("selected", c === button);
                c.setAttribute("aria-pressed", String(c === button));
            }
        });
        button.prepend(icon(rain ? ICONS.rain : ICONS.day));
        sky.append(button);
    }
    const refresh = () => {
        syncHint();
        tickets.replaceChildren(...EVENT_ORDER.map((id) => ticket(game, id, () => void playQuick(game, id))), game.party ? ticket(game, "halfTime", () => void playShow(game)) : "", wildTicket("lucky", t("Lucky dip"), t("Any event, any hour, any weather."), () => luckyDip(game)));
    };
    refresh();
    const heading = pageTitle(t("Quick play"));
    heading.append(time, sky);
    const el = h(
        "div",
        { class: "programme quick-play", "data-light": game.sessionTime },
        heading,
        tickets,
        h("div", { class: "options-bar" }, backBar(() => mainMenu(game)), playersGroup(game, refresh), difficultyGroup(game)),
        hint,
        ghosts
    );
    game.ui.show(el, { onBack: () => mainMenu(game), focus: tickets.firstElementChild as HTMLElement });
}

/** An event on its own. `chase` is a particular race to run it against; otherwise it is whoever was picked in quick play. */
export async function playQuick(game: Game, id: EventId, field?: Competitor[], sky?: { time: MoodName; rain: boolean }, chase?: Ghost): Promise<void> {
    const ghost = chase ?? (await findGhost(game, id));
    // (the ghost has a lane, and somebody has to do without one)
    const f = field && field.length === (ghost ? 7 : 8) ? field : game.makeField(ghost ? 7 : 8);
    game.pruneAthletes(new Set([...f.map((c) => c.id), ...game.humans().map((c) => c.id), "demo-1", "demo-2"]));
    const outcome = await game.runEvent(id, f, { time: sky?.time, rain: sky?.rain, ghost, again: () => void playQuick(game, id, f, sky, chase) });
    if (!outcome) return;
    tallyMedals(game, outcome);
    results(game, outcome, {
        strip: ghostLine(outcome) ?? undefined,
        onContinue: async () => {
            game.endEvent();
            await game.runCeremony(outcome);
            await game.ui.fadeOut();
            game.enterMenus();
            eventSelect(game);
            game.ui.fadeIn();
        },
        onRetry: async () => {
            game.endEvent();
            void playQuick(game, id, f, sky, chase);
        },
    });
}

export function tallyMedals(game: Game, o: EventOutcome): void {
    game.save.recordRivalry(o);
    const r = o.playerRow;
    if (!r || !isFinite(r.value)) return;
    const m = game.save.data.medals;
    if (r.rank === 1) m.gold++;
    else if (r.rank === 2) m.silver++;
    else if (r.rank === 3) m.bronze++;
    game.save.write();
}

// ======================================================================================
// Results: the broadcast results board
// ======================================================================================
export function results(game: Game, o: EventOutcome, actions: { onContinue: () => void; onRetry?: () => void; tourScore?: string; circuit?: string; /** a line about more than the event */ strip?: HTMLElement }): void {
    const info = EVENT_INFOS[o.eventId];
    game.hud.clear();
    game.audio.playMusic("results");
    let used = false;
    const once = (fn: () => void) => () => {
        if (used) return;
        used = true;
        fn();
    };
    const rows = o.rows.map((r, i) => {
        const placed = isFinite(r.value);
        // a team shares one place and one mark, printed once
        const mate = r.team !== undefined && i > 0 && o.rows[i - 1].team === r.team;
        const notes = (r.note ?? "").split(", ").filter(Boolean);
        const stamps = notes.filter((n) => n === "WR" || n === "PB");
        const plain = notes.filter((n) => n !== "WR" && n !== "PB").join(", ");
        return h(
            "tr",
            { class: `${r.competitor.isPlayer ? "player" : ""}${mate ? " mate" : ""}`, style: { animationDelay: `${0.15 + i * 0.05}s` } },
            h("td", { class: "rk" }, h("span", { class: `rank${placed && r.rank <= 3 ? ` r${r.rank}` : ""}` }, placed ? String(r.rank) : "–")),
            h("td", { class: "nation" }, h("img", { class: "flag", src: flagDataUrl(r.competitor.nation), alt: r.competitor.nation.name })),
            h("td", { class: "nm" }, r.competitor.name, r.competitor.isPlayer ? (game.party ? seatMark(r.competitor.playerIndex!) : h("span", { class: "stamp you" }, t("You"))) : null),
            h("td", { class: "nt" }, plain, r.assist ? h("span", { class: "stamp assist", title: t("This was on when the mark was set") }, helped(r.assist)) : null, ...stamps.map((s) => h("span", { class: `stamp${s === "PB" ? " pb" : ""}` }, s === "WR" ? t("Record") : t("PB")))),
            h("td", { class: "mk" }, lampDigits(r.display))
        );
    });
    const me = o.playerRow;
    let headline = !me ? t("Results") : !isFinite(me.value) ? t("No mark") : me.rank === 1 ? t("Gold") : me.rank === 2 ? t("Silver") : me.rank === 3 ? t("Bronze") : t("{place} place", { place: ordinal(me.rank) });
    const humans = o.rows.filter((r) => r.competitor.isPlayer);
    if (game.party && humans.length > 1) {
        const [a, b] = humans; // rows are sorted best-first
        headline = !isFinite(a.value) ? t("Nobody at all") : a.team !== undefined ? teamHeadline(humans) : a.value === b.value ? t("Dead heat") : ahead(a, humans.length);
    }
    const medalColor = me && isFinite(me.value) && me.rank <= 3 && !game.party ? ["var(--gold)", "var(--silver)", "var(--bronze)"][me.rank - 1] : "var(--paper)";
    // coach's notes: what was earned today, what is still to do
    const was = game.save.goals(o.eventId);
    const earned = game.save.earnNotes(o);
    game.honours.event(o);
    const fresh = game.save.claim(o.bloopers?.length ? 1 : 2);
    const notesEl = h(
        "div",
        { class: "res-notes" },
        h("div", { class: "nh" }, was.babs ? t("Babs’s list") : t("Coach’s notes")),
        ...was.notes.map((n) => noteRow({ ...n, done: n.done || earned.includes(n) }, was.babs, earned.includes(n))),
        !was.babs && game.save.listed(o.eventId) ? h("div", { class: "note-row fresh" }, icon(ICONS.check, "ico star"), h("span", {}, t("The coach is happy. Babs has a list of her own."))) : null,
        ...(o.bloopers ?? []).map((id) => h("div", { class: "unlock blooper" }, icon(ICONS.blooper, "ico star"), h("span", {}, t("New blooper: {name}", { name: BLOOPERS[id].name })), h("small", {}, t("{n} of {of}", { n: game.save.data.bloopers.indexOf(id) + 1, of: BLOOPER_IDS.length })))),
        ...fresh.map(unlockRow)
    );
    if (earned.length || fresh.length) game.audio.perfect();
    // a word from the rival who matters most in this result
    const quote = rivalQuote(game, o, actions.tourScore);
    const stars = game.save.stars;
    const next = UNLOCKS.find((u) => u.track === "stars" && stars < u.need);
    const progress = h("div", { class: "star-progress" },
        icon(ICONS.star),
        h("span", {}, h("b", {}, `${stars} / ${TOTAL_STARS}`), next ? t("{thing} at {n} stars", { thing: t(next.name), n: next.need }) : t("All rewards unlocked")),
        h("div", { class: "progress" }, h("div", { style: { width: `${100 * stars / TOTAL_STARS}%` } }))
    );
    const cont = bar(t("Continue"), once(() => actions.onContinue()), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "score-screen", "data-light": game.hud.el.dataset.light },
        h(
            "div",
            { class: "board results" },
            h(
                "div",
                { class: "head" },
                h("div", { class: `badge ${info.id}`, style: { background: info.color } }, poster(info.id)),
                h("div", { class: "titles" },
                    h("div", { class: "ev" }, t("{event} final", { event: info.name })),
                    h("h1", { class: "headline", style: { color: medalColor } }, medalColor !== "var(--paper)" ? icon(ICONS.medal) : null, headline)
                ),
                h("div", { class: "flags" }, o.newRecord ? h("span", { class: "stamp" }, t("New record")) : o.personalBest ? h("span", { class: "stamp pb" }, t("Personal best")) : null),
                me && isFinite(me.value) && !game.party ? h("div", { class: "final-mark" }, lampDigits(me.display),
                    h("small", {}, info.unit === "time" ? t("Your time") : info.unit === "distance" ? t("Your mark") : t("Your score"))) : null
            ),
            actions.circuit ? h("div", { class: "circuit-score" }, icon(ICONS.dusk), actions.circuit) : (actions.strip ?? null),
            h("table", { class: "standings", "aria-label": t("Event results") }, ...rows),
            h("div", { class: "res-extra" }, notesEl, quote),
            h("div", { class: "foot" }, progress, filmReplay(game, o.eventId, () => (game.audio.playMusic("results"), game.ui.show(el, { focus: cont }))), actions.onRetry ? bar(game.party ? t("Rematch") : t("Retry"), once(() => actions.onRetry!()), { icon: ICONS.retry, slim: true }) : null, cont)
        )
    );
    if (o.newRecord) game.audio.record();
    game.ui.show(el, { focus: cont });
    // where that puts them in the world, if anybody out there is keeping count
    void game.honours.post(o).then((r) => {
        if (!r?.improved || !r.rank || !el.isConnected) return;
        el.querySelector(".flags")!.append(h("span", { class: "stamp world" }, t("{place} in the world", { place: ordinal(r.rank) })));
    });
}

const ahead = (a: ResultRow, of: number): string => t(of === 2 ? "{name} takes the duel" : "{name} beats the sofa", { name: shortName(a.competitor.name) });

/** One team between them, or sides: who is allowed to be smug. */
function teamHeadline(humans: readonly ResultRow[]): string {
    const [a] = humans;
    const winners = humans.filter((r) => r.team === a.team);
    if (winners.length < humans.length) return winners.length > 1 ? t("{names} take it", { names: winners.map((r) => shortName(r.competitor.name)).join(" & ") }) : ahead(a, humans.length);
    return t(humans.length === 2 ? "{medal}, the pair of you" : humans.length === 3 ? "{medal}, all three of you" : "{medal}, all four of you", { medal: [t("Gold"), t("Silver"), t("Bronze")][a.rank - 1] ?? ordinal(a.rank) });
}

function rivalQuote(game: Game, o: EventOutcome, tourScore?: string): HTMLElement | null {
    if (game.party) return eveningStrip(game, o.eventId);
    const me = o.playerRow;
    const winner = o.rows[0];
    let speaker: ResultRow | undefined;
    let line = "";
    if (tourScore && me) {
        speaker = o.rows.find((r) => r.competitor.tourOpponent);
        const rv = speaker?.competitor.rival;
        if (rv && speaker) {
            const result = tourPoint(o);
            line = result === "Draw" ? t("A draw. No point this time.") : pickLine(result === "You" ? rv.lines.beaten : rv.lines.win);
        }
    } else if (me && me.rank === 1 && isFinite(me.value)) {
        speaker = o.rows.find((r) => r.competitor.rival && r !== me && (me.team === undefined || r.team !== me.team));
        if (speaker) line = pickLine(speaker.competitor.rival!.lines.beaten);
    } else if (winner?.competitor.rival) {
        speaker = winner;
        line = pickLine(winner.competitor.rival.lines.win);
    }
    if (!speaker || !line) return null;
    const rv = speaker.competitor.rival!;
    const rec = game.save.data.rivalry[rv.id] ?? { w: 0, l: 0 };
    return h(
        "div",
        { class: "res-quote" },
        h("div", { class: "speaker" }, portrait(speaker.competitor.appearance), h("img", { class: "flag", src: flagDataUrl(speaker.competitor.nation), alt: speaker.competitor.nation.name })),
        h("div", {}, h("q", {}, line), h("div", { class: "who" }, `${speaker.competitor.name}, ${t(rv.nickname)}`), h("div", { class: "h2h" }, tourScore ?? t("You {mine}, {rival} {theirs} head to head", { mine: rec.w, rival: shortName(rv.name), theirs: rec.l })))
    );
}

// ======================================================================================
// Summer Games (championship)
// ======================================================================================
export function championshipStart(game: Game): void {
    game.setAttractMode("events");
    // the field is drawn now, so you meet your rivals before the Games begin
    const ch = new Championship(game);
    const begin = () => {
        game.championship = ch;
        game.reel.clear();
        game.save.data.championships.played++;
        // a new Games replaces any one in progress
        game.save.checkpoint(ch.checkpoint(game));
        championshipHub(game);
    };
    const field = h(
        "div",
        { class: "field-list" },
        ...ch.field
            .filter((c) => c.rival)
            .map((c) => {
                const rv = c.rival!;
                const recText = ch.humans.map((s) => [s, game.save.rivals(s)[rv.id]] as const).filter(([, r]) => r).map(([s, r]) => `${ch.party ? `P${s} ` : ""}${r.w}–${r.l}`).join(" · ");
                return h(
                    "div",
                    { class: "rival" },
                    h("img", { class: "flag", src: flagDataUrl(c.nation), alt: c.nation.name }),
                    h("div", {}, h("div", { class: "nm" }, c.name), h("div", { class: "nick" }, rv.nickname), h("div", { class: "persona" }, rv.persona)),
                    recText ? h("div", { class: "rec" }, recText) : null
                );
            })
    );
    const go = bar(t("Begin the Games"), begin, { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme championship" },
        pageTitle(t("Summer Games"), tn(ch.events.length, "One event, one medal table", "{number} events, one medal table", { number: capital(number(ch.events.length)) })),
        h(
            "div",
            { class: "panel" },
            h(
                "p",
                { style: { fontSize: "var(--t1)", margin: "0 0 14px", lineHeight: "1.35" } },
                ch.party
                    ? tn(ch.events.length, "Face {rivals} rivals and each other. You each have a place on the medal table. Finish on top to win the Games.", "Face {rivals} rivals and each other across {number} events. You each have a place on the medal table. Finish on top to win the Games.", { rivals: number(8 - ch.humans.length), number: number(ch.events.length) })
                    : t("Represent {nation} against seven rivals. The top three in each event earn medals. Finish on top of the table to win the Games.", { nation: game.save.nation.name })
            ),
            field,
            // re-draw the field for the other player count
            h("div", { class: "options-bar" }, playersGroup(game, () => championshipStart(game)), difficultyGroup(game)),
            h("div", { class: "row actions" }, backBar(() => mainMenu(game)), go)
        )
    );
    game.ui.show(el, { onBack: () => mainMenu(game), focus: go });
}

/** Picks up the Summer Games saved after its last result: same field, same table, same momentum. */
function resumeChampionship(game: Game): void {
    const cp = game.save.data.games;
    if (!cp) return championshipStart(game);
    // more than one were playing this: find out what each of them is holding today
    const players = cp.party ? Math.max(2, cp.field.filter((c) => c.isPlayer).length) : 1;
    if (players > 1 && game.input.joined !== players) return joinScreen(game, { need: players, done: () => resumeChampionship(game), cancel: () => mainMenu(game) });
    game.players = players;
    game.save.data.settings.difficulty = cp.difficulty;
    const ch = new Championship(game, cp);
    game.championship = ch;
    game.reel.clear();
    game.hype.restore(cp.hype);
    championshipHub(game);
}

export function medalTableEl(ch: Championship): HTMLElement {
    const table = h("table", { class: "medal-table" });
    table.append(h("tr", { class: "head" }, h("td", {}, ""), h("td", { class: "nm" }, t("Nation")), h("td", {}, h("span", { class: "medal-dot gold", title: t("Gold") })), h("td", {}, h("span", { class: "medal-dot silver", title: t("Silver") })), h("td", {}, h("span", { class: "medal-dot bronze", title: t("Bronze") }))));
    ch.medalTable().forEach((r, i) =>
        table.append(
            h(
                "tr",
                { class: r.isPlayer ? "player" : "" },
                h("td", {}, String(i + 1)),
                h("td", { class: "nm" }, h("div", { class: "row", style: { gap: "8px" } }, h("img", { class: "flag", src: flagDataUrl(r.nation), alt: "" }), r.label)),
                h("td", {}, String(r.gold)),
                h("td", {}, String(r.silver)),
                h("td", {}, String(r.bronze))
            )
        )
    );
    return table;
}

/** A finished event on the schedule: how the friends came home, best first. */
function partyLine(ch: Championship, id: EventId): HTMLElement {
    const rows = ch.results.get(id)!.rows.filter((r) => r.competitor.isPlayer);
    return h("span", { class: "party-line" }, ...rows.map((r) => h("span", {}, seatMark(r.competitor.playerIndex!), ` ${isFinite(r.value) ? ordinal(r.rank) : r.display}`)));
}

/** The hour and the weather an event is down for, along the foot of its ticket. */
function outlook(ch: Championship, i: number): HTMLElement {
    const id = ch.events[i];
    const time = ch.timeOf(i);
    const hour = { day: t("Afternoon"), dusk: t("Sunset"), night: t("Floodlit") }[time];
    const indoors = EVENT_INFOS[id].venue === "pool";
    const wet = ch.showers.includes(id);
    return h("div", { class: `sky${wet ? " wet" : ""}` }, icon(wet ? ICONS.rain : ICONS[time]), t(indoors ? "{hour}, indoors" : wet ? "{hour}, rain" : "{hour}, dry", { hour }));
}

/** The booth reads the forecast: what is still to come, not what has already fallen. */
function forecastLine(ch: Championship): HTMLElement {
    const wet = ch.events.slice(ch.index).filter((id) => ch.showers.includes(id)).map((id) => EVENT_INFOS[id].name);
    const said = wet.length === 0 ? t("Dry from here to the ceremony. Don’t thank me.") : wet[0] === EVENT_INFOS[ch.next!].name ? t("Rain on the {event}, and that is next. Shorter grip, softer feet.", { event: wet[0] }) : wet.length > 1 ? t("Rain expected for the {event}, and again for the {other}. Bring a coat.", { event: wet[0], other: list(wet.slice(1)) }) : t("Rain expected for the {event}. Bring a coat.", { event: wet[0] });
    return h("div", { class: "note forecast" }, icon(wet.length ? ICONS.rain : ICONS.day), h("b", {}, t("Forecast")), h("span", {}, said));
}

export function championshipHub(game: Game): void {
    const ch = game.championship;
    if (!ch) return mainMenu(game);
    if (ch.finished) {
        // the broadcast cuts the Games together before the final table
        if (!ch.reelShown && game.reel.size > 0 && game.save.data.settings.replays) {
            ch.reelShown = true;
            void game.reel.run(game).catch((e) => game.log.report("The highlight reel", e)).then(() => {
                game.enterMenus();
                championshipFinal(game);
                game.ui.fadeIn();
            });
            return;
        }
        return championshipFinal(game);
    }
    game.setAttractMode("events");
    const next = ch.next!;
    const cards = ch.events.map((id, i) => {
        // in a party's Games the best medal among them shows on the ticket
        const medals = ch.humans.map((p) => ch.playerMedal(id, p)).filter((m) => !!m);
        const medal = medals.sort((a, b) => ["gold", "silver", "bronze"].indexOf(a!) - ["gold", "silver", "bronze"].indexOf(b!))[0];
        const badge = medal ? h("span", { class: `medal-badge medal-dot ${medal}`, title: medal }) : null;
        const res = ch.results.get(id);
        const said = (p: number, who: string) => {
            const r = ch.row(id, p);
            return r ? h("span", {}, `${shown(who)} `, h("b", {}, r.display), isFinite(r.value) ? `, ${ordinal(r.rank)}` : "") : null;
        };
        const meta = res ? (ch.party ? partyLine(ch, id) : (said(1, t("You")) ?? t("Done"))) : i === ch.index ? t("Up next") : t("Event {n}", { n: i + 1 });
        const c = ticket(game, id, () => (i === ch.index ? void playChampionship(game) : game.audio.bad()), { badge, done: !!res, meta, no: i + 1, sky: res ? null : outlook(ch, i) });
        if (i === ch.index) c.classList.add("current");
        return c;
    });
    const play = bar(t("Next: {event}", { event: EVENT_INFOS[next].name }), () => void playChampionship(game), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme schedule" },
        pageTitle(t("Summer Games"), t("Event {n} of {of}", { n: ch.index + 1, of: ch.events.length })),
        h("div", { class: "hub" }, h("div", { class: `tickets${cards.length > 9 ? " many" : ""}` }, ...cards, wildTicket("ceremony", t("The ceremony"), t("Medals and highlights"))), h("div", { class: "panel" }, h("h3", {}, t("Medal table")), medalTableEl(ch))),
        forecastLine(ch),
        h("div", { class: "row actions" }, bar(t("Leave the Games"), () => confirmQuit(game), { slim: true }), play)
    );
    game.ui.show(el, { onBack: () => confirmQuit(game), focus: play });
}

function confirmQuit(game: Game): void {
    const ch = game.championship;
    const leave = (abandon: boolean) => {
        game.ui.overlay(null);
        if (abandon) game.save.checkpoint(null);
        if (ch?.season) seasonLeave(game);
        // The checkpoint stores standings. Release the live pose buffers and
        // prop clones now, as a resumed Games starts a fresh highlight reel.
        game.reel.clear();
        game.championship = null;
        mainMenu(game);
    };
    const stay = bar(t("Stay"), () => game.ui.overlay(null), { slim: true });
    const el = h(
        "div",
        { class: "veil" },
        h(
            "div",
            { class: "panel dialog" },
            h("h2", {}, t("Leave the Summer Games?")),
            h("p", {}, ch?.season ? t("The Season saves after every event. It will all be here when you come back.") : t("The Games save after every event. Resume from the main menu or abandon this run to start again.")),
            h(
                "div",
                { class: "row", style: { justifyContent: "flex-end", gap: "26px" } },
                stay,
                ch?.season ? null : bar(t("Abandon"), () => leave(true), { slim: true }),
                bar(t("Save and leave"), () => leave(false), { primary: true, slim: true })
            )
        )
    );
    game.ui.overlay(el, { onBack: () => game.ui.overlay(null), focus: stay });
}

async function playChampionship(game: Game): Promise<void> {
    const ch = game.championship;
    if (!ch || ch.finished) return;
    const id = ch.next!;
    // keep the players' looks in sync with the editor
    for (const s of ch.humans) ch.field[s - 1] = game.human(s);
    game.players = ch.humans.length;
    const outcome = await game.runEvent(id, ch.field, { again: () => void playChampionship(game), house: ch.season && { level: ch.season.level } });
    if (!outcome) return;
    ch.record(outcome);
    tallyMedals(game, outcome);
    // checkpoint after every result: a closed tab or a crash resumes from the next event
    if (ch.season) seasonGamesSoFar(game, ch.checkpoint(game));
    else game.save.checkpoint(ch.checkpoint(game));
    if (Array.from(ch.results.values()).filter((r) => r.playerRow?.rank === 1 && isFinite(r.playerRow.value)).length >= 3) game.honours.award("HAT_TRICK");
    results(game, outcome, {
        onContinue: async () => {
            game.endEvent();
            await game.runCeremony(outcome);
            await game.ui.fadeOut();
            game.enterMenus();
            championshipHub(game);
            game.ui.fadeIn();
        },
    });
}

/** After the last board of a Games or a party night: back to the menu, or what the demo has to say for itself. */
export const curtain = (game: Game): void => (__PP_DEMO__ ? fullGame(game, true) : mainMenu(game));

export function championshipFinal(game: Game): void {
    const ch = game.championship!;
    const table = ch.medalTable();
    const myRank = table.findIndex((r) => r.isPlayer) + 1;
    const top = table[myRank - 1];
    if (ch.season) return seasonFinale(game, myRank);
    if (myRank === 1 && !ch.party) game.save.data.championships.won++;
    game.honours.games(myRank === 1);
    // the Games is over: nothing left to resume
    game.save.checkpoint(null);
    game.audio.playMusic("finale");
    game.mood.set("night", 0.6);
    game.audio.cheer(1, 4);
    game.stadium.crowd.cheer(1.2, 0.6);
    game.stadium.crowd.waving = true;
    game.fx.confettiRain(game.cam.target.add(new Vector3(0, 6, 0)), 12, 8);
    game.fx.fireworks(new Vector3(0, 50, 0), 12, 90);
    game.cameraFlashes(120, 3);
    const finish = bar(t("Finish"), () => (game.reel.clear(), (game.stadium.crowd.waving = false), (game.championship = null), game.audio.playMusic("menu"), curtain(game)), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme final" },
        pageTitle(
            ch.party ? t(myRank === 1 ? "Player {n} wins the Games" : "Player {n} leads the sofa home", { n: top.player! }) : t(myRank === 1 ? "{nation} win the Games" : "{nation} finish {place}", { nation: game.save.nation.name, place: ordinal(myRank) }),
            ch.party ? t("Final medal table · the best of you finished {place}", { place: ordinal(myRank) }) : t("Final medal table")
        ),
        h("div", { class: "panel" }, medalTableEl(ch), h("div", { class: "row", style: { marginTop: "18px", justifyContent: "flex-end" } }, filmReel(game, () => game.ui.show(el, { focus: finish })), finish))
    );
    game.ui.show(el, { focus: finish });
}

// ======================================================================================
// Records, how to play, settings, pause
// ======================================================================================
export function records(game: Game): void {
    recordsPage(game, () => mainMenu(game));
}

export function howToPlay(game: Game): void {
    const el = h(
        "div",
        { class: "programme guide" },
        pageTitle(t("How to play")),
        h(
            "div",
            { class: "panel scroll", tabindex: 0, "data-nav": true, "data-scroll": true },
            h("p", { class: "how-lead" }, worded({
                keyboard: tr("{left} and {right} are your feet, {action} is the action button and {pause} pauses."),
                gamepad: tr("{left} and {right} are your feet, and so are the triggers and the D-pad. {action} is the action button and {pause} pauses."),
                touch: tr("The buttons appear on the screen when you need them."),
            }), " ", t("Every one of them can be changed in Settings.")),
            h(
                "div",
                { class: "how-systems" },
                h("div", {}, h("strong", {}, t("The crowd")), h("p", {}, phrase(tr("The stripe under the event name is the crowd. Perfect starts, take-offs, boards, releases and strokes light it up; fouls cool it down. Light all five bands and SHOWTIME is yours to call with {showtime}, or a tap on the stripe. For eight seconds every timing window is kinder. Save it for when it matters.")))),
                h("div", {}, h("strong", {}, t("Showboating")), h("p", {}, phrase(tr("Clear of the field late in the 100m? Hold {action} to play to the crowd. They love it, but you slow down, and the rivals know it.")))),
                h("div", {}, h("strong", {}, t("Your rivals")), h("p", {}, t("The same faces turn up everywhere, and they compete the way they talk. The Comet starts fast and fades; The Diesel finishes like a train. Records keeps the score between you."))),
                h("div", {}, h("strong", {}, t("Coach's notes")), h("p", {}, t("Every event has three goals. Each one earns a star, and stars unlock kit and, eventually, the Legend rivals."))),
                h("div", {}, h("strong", {}, t("Company")), h("p", {}, t("Up to four can play on one screen, on pads and either half of the keyboard. Races are side by side; for the rest you take turns, and whoever is waiting calls the mark. Party night picks the events for you, with a Half-time Show in the middle."))),
                h("div", {}, h("strong", {}, t("Proof")), h("p", {}, t("Any replay can be saved as a film, from the results board. So can the highlights at the end of a Summer Games or a party night.")))
            ),
            ...EVENT_ORDER.map((id) => {
                const info = EVENT_INFOS[id];
                return h("div", { class: "how-row" }, h("span", { class: "ico", style: { background: info.color } }, pictogram(id, "picto")), h("strong", {}, info.name), h("span", { class: "hint", style: { fontSize: "var(--t0)" } }, info.tagline), h("div", {}, ...info.controls.map((c) => h("div", { class: "row", style: { marginTop: "6px" } }, caps(c.keys), phrase(c.text)))));
            })
        ),
        h("div", { class: "row actions" }, backBar(() => mainMenu(game)), bar(t("Run the opening race"), () => void firstRace(game), { icon: ICONS.play, slim: true }))
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function settings(game: Game): void {
    settingsPage(game, () => mainMenu(game));
}

/** The pause menu. `why` is a line for a pause the player did not ask for. */
export function pause(game: Game, why?: string, at = t("Resume")): void {
    const back = (to: string) => () => pause(game, undefined, to);
    const items = [
        bar(t("Resume"), () => game.resume(), { icon: ICONS.play, primary: true }),
        game.canRestart ? bar(t("Restart event"), () => void game.restartEvent(), { icon: ICONS.retry }) : null,
        bar(t("Settings"), () => settingsPage(game, back(t("Settings")), true), { icon: ICONS.settings }),
        bar(t("Controls"), () => controlsCard(game, back(t("Controls")), game.eventId), { icon: ICONS.help }),
        bar(t("Quit event"), () => void game.quitEvent(), { icon: ICONS.back }),
        platform.quit ? bar(t("Quit to desktop"), platform.quit, { icon: ICONS.flag }) : null,
    ].filter((b): b is HTMLButtonElement => !!b);
    const el = h("div", { class: "veil pause" }, wordmark(true), why ? h("p", { class: "why", role: "alert" }, why) : null, h("div", { class: "menu" }, ...items));
    game.ui.overlay(el, { onBack: () => game.resume(), focus: items.find((b) => b.textContent === at) ?? items[0] });
}
