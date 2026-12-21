import { Vector3 } from "../engine/babylon";
import { ACCESSORIES, GOLD_SPIKES, HAIR_COLORS, HAIR_STYLES, LOCKED_ACCESSORIES, SHOE_COLORS, SKIN_TONES, type Accessory, type HairStyle } from "../characters/appearance";
import { NOTES, TOTAL_STARS, UNLOCKS, type Unlock } from "../game/notes";
import type { Game } from "../game/game";
import { Championship } from "../game/championship";
import { NATIONS, flagDataUrl, nationByCode, shortName } from "../game/nations";
import { EVENT_INFOS, EVENT_ORDER, formatValue, type Competitor, type EventId, type EventOutcome, type ResultRow, type Difficulty } from "../game/types";
import { pickLine } from "../game/rivals";
import { rivalTour, tourPoint } from "../game/tour";
import type { MoodName } from "../world/mood";
import { sunsetCircuit } from "../game/circuit";
import { PLAYTEST, playtestRows, savePlaytestLog } from "../game/playtest";
import { ICONS, icon, pictogram } from "./icons";
import { coast, poster } from "./posters";
import { portrait } from "./portrait";
import { h, keycaps, lampDigits } from "./ui";
import mark from "./wordmark.svg";
import sun from "./sun.svg";

// ======================================================================================
// Building blocks of the printed programme
// ======================================================================================

/** The lettering is one continuous die-cut, shared with the loading screen. */
function wordmark(small = false): HTMLElement {
    return h(
        "div",
        { class: `wordmark${small ? " small" : ""}` },
        small ? null : coast(),
        h("img", { src: mark, alt: "Podium Party" }),
        h("div", { class: "tag" }, icon(ICONS.star), "Summer Games", icon(ICONS.star))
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
        audio.title = s.master ? "Mute" : "Unmute";
        audio.setAttribute("aria-label", audio.title);
    };
    syncSound();
    // A toggle replaces its glyph during the click. Stop it here so the title's
    // tap-anywhere handler cannot mistake the detached SVG for the playfield.
    const controls = h("div", { class: "quick-controls", onclick: (e: MouseEvent) => e.stopPropagation() }, audio);
    if (!document.fullscreenEnabled) return controls;
    controls.append(h("button", {
        "data-nav": true,
        class: "full",
        "aria-label": "Toggle full screen",
        title: "Toggle full screen",
        onclick: async () => {
            try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else await document.documentElement.requestFullscreen();
            } catch {
                game.ui.toast("Full screen is unavailable");
            }
        },
    }, icon(ICONS.fullscreen), icon(ICONS.window)));
    return controls;
}

/** The event stamps and the local player count printed along the lower margin. */
function programmeStrip(): HTMLElement {
    return h(
        "div",
        { class: "programme-strip" },
        h("span", { class: "players" }, icon(ICONS.players), "1–2 Players"),
        h("div", { class: "stamps", "aria-hidden": true }, ...EVENT_ORDER.map((id) =>
            h("span", { style: { color: EVENT_INFOS[id].color } }, pictogram(id))
        )),
        h("span", {}, `${EVENT_ORDER.length} Events`)
    );
}

/** A slanted programme bar (button) with an optional icon. */
export function bar(label: string, onclick: () => void, opts: { icon?: string; primary?: boolean; slim?: boolean } = {}): HTMLButtonElement {
    const cls = ["bar", opts.primary ? "primary" : "", opts.slim ? "slim" : ""].filter(Boolean).join(" ");
    return h("button", { class: cls, "data-nav": true, onclick }, opts.icon ? icon(opts.icon) : null, h("span", {}, label));
}

function backBar(onclick: () => void): HTMLButtonElement {
    return bar("Back", onclick, { icon: ICONS.back, slim: true });
}

/** Page heading: big italic title on the left, optional context tag. */
export function pageTitle(title: string, sub?: string): HTMLElement {
    return h("div", { class: "page-title" }, h("img", { src: sun, alt: "" }), h("h1", {}, title), sub ? h("div", { class: "sub" }, sub) : null);
}

function medalDots(gold: number, silver: number, bronze: number): HTMLElement {
    const one = (kind: string, n: number, label: string) => h("span", { title: label, "aria-label": `${n} ${label}` }, h("span", { class: `medal-dot ${kind}` }), String(n));
    return h("div", { class: "medal-counts" }, one("gold", gold, "Gold"), one("silver", silver, "Silver"), one("bronze", bronze, "Bronze"));
}

function chip(label: string, selected: boolean, onclick: () => void): HTMLButtonElement {
    return h("button", { class: `chip${selected ? " selected" : ""}`, "aria-pressed": String(selected), "data-nav": true, onclick }, h("span", {}, label));
}

function ordinal(n: number): string {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// ======================================================================================
// Title & main menu
// ======================================================================================
export function title(game: Game): void {
    game.enterMenus();
    game.setAttractMode("orbit");
    const touch = game.input.lastDevice === "touch" || matchMedia("(pointer: coarse)").matches;
    const start = h(
        "button",
        { class: "press-start", "data-nav": true },
        h("span", {}, touch ? "Tap to start" : game.input.lastDevice === "gamepad" ? "Press A to start" : "Press space to start"),
        icon(ICONS.fast)
    );
    const el = h(
        "div",
        {
            class: "title-screen",
            onclick: (e: MouseEvent) => {
                game.audio.unlock();
                if (!(e.target as Element).closest("button")) game.audio.select();
                game.audio.playMusic("menu");
                mainMenu(game);
            },
        },
        h("div", { class: "title-lockup" }, wordmark(), start),
        quickControls(game),
        programmeStrip()
    );
    game.ui.show(el, { focus: start });
}

export function mainMenu(game: Game): void {
    game.setAttractMode("menu");
    const p = game.playerCompetitor();
    const m = game.save.data.medals;
    const saved = game.save.data.games;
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
        ? mode(`Resume the Games · ${saved.results.length}/${saved.events?.length ?? 8}`, "Continue your championship", "podium", () => resumeChampionship(game))
        : mode("Summer Games", "Nine-event championship", "podium", () => championshipStart(game));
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
                saved ? mode("New Summer Games", "Start a new championship", "podium", () => championshipStart(game)) : null,
                mode("Quick play", "Pick an event · 1–2 players", "stopwatch", () => eventSelect(game)),
                mode("Sunset Circuit", "Daily score attack · Solo", "dusk", () => sunsetCircuit(game)),
                mode("Rival tour", "Best of three · Solo", "flag", () => rivalTour(game)),
                bar("My athlete", () => athleteEditor(game), { icon: ICONS.athlete }),
                bar("Records", () => records(game), { icon: ICONS.records }),
                bar("How to play", () => howToPlay(game), { icon: ICONS.help }),
                bar("Settings", () => settings(game), { icon: ICONS.settings }),
                PLAYTEST ? bar(`Save playtest log · ${playtestRows().length}`, () => (savePlaytestLog(), mainMenu(game)), { icon: ICONS.records, slim: true }) : null
            ),
            h(
                "div",
                { class: "pass", "aria-label": "Your accreditation" },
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
export function athleteEditor(game: Game, onDone?: () => void, which: 1 | 2 = 1): void {
    game.setAttractMode("editor", which);
    const save = game.save;
    const prof = which === 2 ? save.data.profile2 : save.data.profile;
    const app = prof.appearance;
    const rebuild = () => {
        save.write();
        game.refreshPlayer(which);
        game.setAttractMode("editor", which);
    };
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
    const chipRow = <T extends string>(items: readonly T[], current: () => T, set: (v: T) => void, label: (v: T) => string = (v) => v, lock: (v: T) => number = () => 0) => {
        const row = h("div", { class: "option-row" });
        const render = () => {
            row.innerHTML = "";
            for (const it of items) {
                const stars = lock(it);
                const c = chip(label(it), current() === it, () => {
                    if (stars) return locked(stars);
                    set(it);
                    render();
                    rebuild();
                });
                if (stars) {
                    c.classList.add("locked");
                    c.innerHTML = "";
                    c.append(h("span", {}, label(it)), icon(ICONS.star, "ico star"), h("span", {}, String(stars)));
                }
                row.append(c);
            }
        };
        render();
        return row;
    };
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
                        nationLabel.textContent = n.name;
                        renderFlags();
                        rebuild();
                    },
                })
            );
        }
    };
    const nationLabel = h("span", { class: "val" }, nationByCode(prof.nation).name);
    renderFlags();
    const nameInput = h("input", { class: "name-input", value: prof.name, maxlength: 16, "aria-label": "Athlete name", oninput: (e: Event) => ((prof.name = (e.target as HTMLInputElement).value), save.write()) }) as HTMLInputElement;
    nameInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") nameInput.blur();
    });
    const buildSlider = h("input", { type: "range", min: 0, max: 100, value: Math.round(app.build * 100), "aria-label": "Build", onchange: (e: Event) => ((app.build = +(e.target as HTMLInputElement).value / 100), rebuild()) });
    const heightSlider = h("input", { type: "range", min: 0, max: 100, value: Math.round(((app.height - 0.92) / 0.16) * 100), "aria-label": "Height", onchange: (e: Event) => ((app.height = 0.92 + (+(e.target as HTMLInputElement).value / 100) * 0.16), rebuild()) });
    const hairLabel: Record<HairStyle, string> = { crop: "Crop", spiky: "Spiky", ponytail: "Ponytail", bob: "Bob", afro: "Afro", buns: "Buns", mohawk: "Mohawk", long: "Long", curly: "Curly", bald: "Bald" };
    const accLabel: Record<Accessory, string> = { none: "None", headband: "Headband", glasses: "Glasses", wristbands: "Wristbands", shades: "Shades", sweatbands: "Sweatbands", laurel: "Laurel" };
    // earned kit: locked items show how many stars they need
    const need = (id: Unlock["id"]) => UNLOCKS.find((u) => u.id === id)!.stars;
    const lockedAcc = (a: Accessory) => {
        const id = LOCKED_ACCESSORIES[a];
        return id && !save.unlocked(id) ? need(id) : 0;
    };
    const locked = (stars: number) => {
        game.audio.bad();
        game.ui.toast(`Earn ${stars} stars from the coach's notes to unlock this`);
    };
    const done = () => {
        nameInput.blur();
        save.write();
        game.refreshPlayer(which);
        if (onDone) onDone();
        else mainMenu(game);
    };
    const tabs = h("div", { class: "tabs" }, ...([1, 2] as const).map((n) => chip(n === 1 ? "Player 1" : "Player 2 (party)", n === which, () => n !== which && athleteEditor(game, onDone, n))));
    const el = h(
        "div",
        { class: "editor" },
        h(
            "div",
            { class: "panel" },
            h("div", { class: "editor-head" }, h("h1", {}, "My athlete"), tabs),
            h("h3", {}, "Name"),
            nameInput,
            h("h3", {}, "Nation", nationLabel),
            flags,
            h("h3", {}, "Skin"),
            swatchRow(SKIN_TONES, () => app.skin, (c) => (app.skin = c)),
            h("h3", {}, "Hair"),
            chipRow(HAIR_STYLES, () => app.hairStyle, (v) => (app.hairStyle = v), (v) => hairLabel[v]),
            h("div", { style: { height: "10px" } }),
            swatchRow(HAIR_COLORS, () => app.hair, (c) => (app.hair = c)),
            h("h3", {}, "Eyelashes"),
            chipRow(["yes", "no"] as const, () => (app.lashes ? "yes" : "no"), (v) => (app.lashes = v === "yes"), (v) => (v === "yes" ? "On" : "Off")),
            h("h3", {}, "Spikes"),
            swatchRow(save.unlocked("goldSpikes") ? [...SHOE_COLORS, GOLD_SPIKES] : SHOE_COLORS, () => app.shoes, (c) => (app.shoes = c)),
            h("h3", {}, "Accessory"),
            chipRow(ACCESSORIES, () => app.accessory, (v) => (app.accessory = v), (v) => accLabel[v], lockedAcc),
            h("h3", {}, "Build"),
            buildSlider,
            h("h3", {}, "Height"),
            heightSlider,
            h("div", { class: "row editor-foot" }, bar("Done", done, { icon: ICONS.check, primary: true }))
        )
    );
    game.ui.show(el, { onBack: done, focus: flags.querySelector("img.selected") as HTMLElement });
}

// ======================================================================================
// Event tickets & quick play
// ======================================================================================
function ticket(game: Game, id: EventId, onPick: () => void, opts: { badge?: HTMLElement | null; done?: boolean; meta?: HTMLElement | string; no?: number } = {}): HTMLElement {
    const info = EVENT_INFOS[id];
    const pb = game.save.pbs(1)[id];
    const pb2 = game.save.pbs(2)[id];
    const both = game.party && (pb !== undefined || pb2 !== undefined);
    const meta = opts.meta ?? (both ? h("span", {}, "P1 ", h("b", {}, pb !== undefined ? formatValue(info, pb) : "–"), " · P2 ", h("b", {}, pb2 !== undefined ? formatValue(info, pb2) : "–")) : pb !== undefined ? h("span", {}, "Your best ", h("b", {}, formatValue(info, pb))) : info.tagline);
    const got = NOTES[id].filter((n) => game.save.hasNote(id, n.id)).length;
    const stars = h("div", { class: "stars", "aria-label": `${got} of 3 coach's notes` }, ...[0, 1, 2].map((i) => icon(ICONS.star, `ico star${i < got ? " got" : ""}`)));
    return h(
        "div",
        { class: `ticket${opts.done ? " done" : ""}`, "data-nav": true, role: "button", tabindex: 0, "aria-label": info.name, onclick: onPick },
        h("div", { class: `field ${id}`, style: { background: info.color } },
            poster(id), h("span", { class: "no" }, String(opts.no ?? EVENT_ORDER.indexOf(id) + 1).padStart(2, "0")), stars
        ),
        opts.badge ?? null,
        h("div", { class: "name" }, info.name),
        h("div", { class: "meta" }, meta)
    );
}

/** A ticket with no event on it: the lucky dip, or the ceremony the schedule is heading for. */
function wildTicket(id: "lucky" | "ceremony", name: string, meta: string, onPick?: () => void): HTMLElement {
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
        row.append(h("span", { class: "label" }, "Players"));
        for (const n of [1, 2]) {
            row.append(
                chip(n === 1 ? "Solo" : "Two-player party", (game.party ? 2 : 1) === n, () => {
                    game.party = n === 2;
                    render();
                    onChange();
                })
            );
        }
    };
    render();
    return row;
}

export function difficultyGroup(game: Game): HTMLElement {
    const row = h("div", { class: "group" });
    const render = () => {
        row.innerHTML = "";
        row.append(h("span", { class: "label" }, "Rivals"));
        const levels: Difficulty[] = game.save.unlocked("legend") ? ["easy", "normal", "hard", "legend"] : ["easy", "normal", "hard"];
        for (const d of levels) {
            row.append(
                chip(d[0].toUpperCase() + d.slice(1), game.save.data.settings.difficulty === d, () => {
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
    const hint = h("div", { class: "note" }, "P1 ", keycaps(["A", "D", "W"]), "  P2 ", keycaps(["←", "→", "↑"]), "  or two gamepads. Race together or take turns in field events.");
    const syncHint = () => (hint.style.display = game.party ? "block" : "none");
    const tickets = h("div", { class: "tickets" });
    const time = h("div", { class: "group sky-group session-time", role: "group", "aria-label": "Time of day" }, h("span", { class: "label" }, "Time"));
    for (const [id, label] of [["day", "Day"], ["dusk", "Sunset"], ["night", "Night"]] as const) {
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
    const sky = h("div", { class: "group sky-group session-sky", role: "group", "aria-label": "Weather" }, h("span", { class: "label" }, "Sky"));
    for (const [rain, label] of [[false, "Dry"], [true, "Rain"]] as const) {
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
        tickets.replaceChildren(...EVENT_ORDER.map((id) => ticket(game, id, () => void playQuick(game, id))), wildTicket("lucky", "Lucky dip", "Any event, any hour, any weather.", () => luckyDip(game)));
    };
    refresh();
    const heading = pageTitle("Quick play");
    heading.append(time, sky);
    const el = h(
        "div",
        { class: "programme quick-play", "data-light": game.sessionTime },
        heading,
        tickets,
        h("div", { class: "options-bar" }, backBar(() => mainMenu(game)), playersGroup(game, refresh), difficultyGroup(game)),
        hint
    );
    game.ui.show(el, { onBack: () => mainMenu(game), focus: tickets.firstElementChild as HTMLElement });
}

async function playQuick(game: Game, id: EventId, field?: Competitor[], sky?: { time: MoodName; rain: boolean }): Promise<void> {
    const f = field ?? (game.party ? [game.playerCompetitor(), game.player2Competitor(), ...game.makeOpponents(6)] : [game.playerCompetitor(), ...game.makeOpponents(7)]);
    game.pruneAthletes(new Set([...f.map((c) => c.id), "player", "player2", "demo-1", "demo-2"]));
    const outcome = await game.runEvent(id, f, undefined, sky?.time, sky && sky.rain);
    if (!outcome) return;
    tallyMedals(game, outcome);
    results(game, outcome, {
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
            void playQuick(game, id, f, sky);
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
export function results(game: Game, o: EventOutcome, actions: { onContinue: () => void; onRetry?: () => void; tourScore?: string; circuit?: string }): void {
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
        const notes = (r.note ?? "").split(", ").filter(Boolean);
        const stamps = notes.filter((n) => n === "WR" || n === "PB");
        const plain = notes.filter((n) => n !== "WR" && n !== "PB").join(", ");
        return h(
            "tr",
            { class: r.competitor.isPlayer ? "player" : "", style: { animationDelay: `${0.15 + i * 0.05}s` } },
            h("td", { class: "rk" }, h("span", { class: `rank${placed && r.rank <= 3 ? ` r${r.rank}` : ""}` }, placed ? String(r.rank) : "–")),
            h("td", { class: "nation" }, h("img", { class: "flag", src: flagDataUrl(r.competitor.nation), alt: r.competitor.nation.name })),
            h("td", { class: "nm" }, r.competitor.name, r.competitor.isPlayer ? h("span", { class: "stamp you" }, game.party ? `P${r.competitor.playerIndex}` : "You") : null),
            h("td", { class: "nt" }, plain, ...stamps.map((s) => h("span", { class: `stamp${s === "PB" ? " pb" : ""}` }, s === "WR" ? "Record" : "PB"))),
            h("td", { class: "mk" }, lampDigits(r.display))
        );
    });
    const me = o.playerRow;
    let headline = !me ? "Results" : !isFinite(me.value) ? "No mark" : me.rank === 1 ? "Gold" : me.rank === 2 ? "Silver" : me.rank === 3 ? "Bronze" : `${ordinal(me.rank)} place`;
    const humans = o.rows.filter((r) => r.competitor.isPlayer);
    if (game.party && humans.length === 2) {
        const [a, b] = humans; // rows are sorted best-first
        headline = isFinite(a.value) && a.value !== b.value ? `${shortName(a.competitor.name)} takes the duel` : "Dead heat";
    }
    const medalColor = me && isFinite(me.value) && me.rank <= 3 && !game.party ? ["var(--gold)", "var(--silver)", "var(--bronze)"][me.rank - 1] : "var(--paper)";
    // coach's notes: what was earned today, what is still to do
    const earned = game.save.earnNotes(o);
    const notesEl = h(
        "div",
        { class: "res-notes" },
        h("div", { class: "nh" }, "Coach's notes"),
        ...NOTES[o.eventId].map((n) => {
            const fresh = earned.notes.includes(n);
            const done = game.save.hasNote(o.eventId, n.id);
            return h("div", { class: `note-row${done ? " done" : ""}${fresh ? " fresh" : ""}` }, icon(ICONS.star, "ico star"), h("span", {}, n.text), fresh ? h("span", { class: "stamp pb" }, "New") : null);
        }),
        ...earned.unlocks.map((u) => h("div", { class: "unlock" }, icon(ICONS.star, "ico star"), h("span", {}, `${u.name} unlocked (${u.what})`)))
    );
    if (earned.notes.length) game.audio.perfect();
    // a word from the rival who matters most in this result
    const quote = rivalQuote(game, o, actions.tourScore);
    const stars = game.save.stars;
    const next = UNLOCKS.find((u) => stars < u.stars);
    const progress = h("div", { class: "star-progress" },
        icon(ICONS.star),
        h("span", {}, h("b", {}, `${stars} / ${TOTAL_STARS}`), next ? `${next.name} at ${next.stars} stars` : "All rewards unlocked"),
        h("div", { class: "progress" }, h("div", { style: { width: `${100 * stars / TOTAL_STARS}%` } }))
    );
    const cont = bar("Continue", once(() => actions.onContinue()), { icon: ICONS.next, primary: true });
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
                    h("div", { class: "ev" }, `${info.name} final`),
                    h("h1", { class: "headline", style: { color: medalColor } }, medalColor !== "var(--paper)" ? icon(ICONS.medal) : null, headline)
                ),
                h("div", { class: "flags" }, o.newRecord ? h("span", { class: "stamp" }, "New record") : o.personalBest ? h("span", { class: "stamp pb" }, "Personal best") : null),
                me && isFinite(me.value) && !game.party ? h("div", { class: "final-mark" }, lampDigits(me.display),
                    h("small", {}, info.unit === "time" ? "Your time" : info.unit === "distance" ? "Your mark" : "Your score")) : null
            ),
            actions.circuit ? h("div", { class: "circuit-score" }, icon(ICONS.dusk), actions.circuit) : null,
            h("table", { class: "standings", "aria-label": "Event results" }, ...rows),
            h("div", { class: "res-extra" }, notesEl, quote),
            h("div", { class: "foot" }, progress, actions.onRetry ? bar("Retry", once(() => actions.onRetry!()), { icon: ICONS.retry, slim: true }) : null, cont)
        )
    );
    if (o.newRecord) game.audio.record();
    game.ui.show(el, { focus: cont });
}

function rivalQuote(game: Game, o: EventOutcome, tourScore?: string): HTMLElement | null {
    if (game.party) return duelLine(game, o);
    const me = o.playerRow;
    const winner = o.rows[0];
    let speaker: ResultRow | undefined;
    let line = "";
    if (tourScore && me) {
        speaker = o.rows.find((r) => r.competitor.tourOpponent);
        const rv = speaker?.competitor.rival;
        if (rv && speaker) {
            const result = tourPoint(o);
            line = result === "Draw" ? "A draw. No point this time." : pickLine(result === "You" ? rv.lines.beaten : rv.lines.win);
        }
    } else if (me && me.rank === 1 && isFinite(me.value)) {
        speaker = o.rows.find((r) => r.competitor.rival && r !== me);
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
        h("div", {}, h("q", {}, line), h("div", { class: "who" }, `${speaker.competitor.name}, ${rv.nickname}`), h("div", { class: "h2h" }, tourScore ?? `You ${rec.w}, ${shortName(rv.name)} ${rec.l} head to head`))
    );
}

/** Party results: the two players' running duel, in this event and over every event. */
function duelLine(game: Game, o: EventOutcome): HTMLElement | null {
    const d = game.save.data.duel[o.eventId];
    const all = game.save.duelTotal;
    if (!d) return null;
    const p1 = shortName(game.save.data.profile.name);
    const p2 = shortName(game.save.data.profile2.name);
    return h(
        "div",
        { class: "res-quote" },
        h("div", {}, h("div", { class: "who" }, "Party duel"), h("div", { class: "h2h" }, `${EVENT_INFOS[o.eventId].name}: ${p1} ${d.p1}, ${p2} ${d.p2}`), h("div", { class: "h2h" }, `Every event: ${p1} ${all.p1}, ${p2} ${all.p2}`))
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
                const rec = game.save.rivals(1)[rv.id];
                const rec2 = ch.party ? game.save.rivals(2)[rv.id] : undefined;
                const recText = ch.party ? (rec || rec2 ? `P1 ${rec ? `${rec.w}–${rec.l}` : "–"} · P2 ${rec2 ? `${rec2.w}–${rec2.l}` : "–"}` : "") : rec ? `${rec.w}–${rec.l}` : "";
                return h(
                    "div",
                    { class: "rival" },
                    h("img", { class: "flag", src: flagDataUrl(c.nation), alt: c.nation.name }),
                    h("div", {}, h("div", { class: "nm" }, c.name), h("div", { class: "nick" }, rv.nickname), h("div", { class: "persona" }, rv.persona)),
                    recText ? h("div", { class: "rec" }, recText) : null
                );
            })
    );
    const go = bar("Begin the Games", begin, { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme championship" },
        pageTitle("Summer Games", "Nine events, one medal table"),
        h(
            "div",
            { class: "panel" },
            h(
                "p",
                { style: { fontSize: "var(--t1)", margin: "0 0 14px", lineHeight: "1.35" } },
                ch.party
                    ? "Face six rivals and each other across nine events. You each have a place on the medal table. Finish on top to win the Games."
                    : `Represent ${game.save.nation.name} against seven rivals. The top three in each event earn medals. Finish on top of the table to win the Games.`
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
    game.party = cp.party;
    game.save.data.settings.difficulty = cp.difficulty;
    const ch = new Championship(game, cp);
    game.championship = ch;
    game.reel.clear();
    game.hype.restore(cp.hype);
    championshipHub(game);
}

function medalTableEl(ch: Championship): HTMLElement {
    const table = h("table", { class: "medal-table" });
    table.append(h("tr", { class: "head" }, h("td", {}, ""), h("td", { class: "nm" }, "Nation"), h("td", {}, h("span", { class: "medal-dot gold", title: "Gold" })), h("td", {}, h("span", { class: "medal-dot silver", title: "Silver" })), h("td", {}, h("span", { class: "medal-dot bronze", title: "Bronze" }))));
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

export function championshipHub(game: Game): void {
    const ch = game.championship;
    if (!ch) return mainMenu(game);
    if (ch.finished) {
        // the broadcast cuts the Games together before the final table
        if (!ch.reelShown && game.reel.size > 0 && game.save.data.settings.replays) {
            ch.reelShown = true;
            void game.reel.run(game).then(() => {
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
        // in a two-player Games the better medal of the two shows on the ticket
        const medals = (ch.party ? [1, 2] : [1]).map((p) => ch.playerMedal(id, p)).filter((m) => !!m);
        const medal = medals.sort((a, b) => ["gold", "silver", "bronze"].indexOf(a!) - ["gold", "silver", "bronze"].indexOf(b!))[0];
        const badge = medal ? h("span", { class: `medal-badge medal-dot ${medal}`, title: medal }) : null;
        const res = ch.results.get(id);
        const said = (p: number, who: string) => {
            const r = ch.row(id, p);
            return r ? h("span", {}, `${who} `, h("b", {}, r.display), isFinite(r.value) ? `, ${ordinal(r.rank)}` : "") : null;
        };
        const meta = res ? (ch.party ? h("span", {}, said(1, "P1"), " · ", said(2, "P2")) : (said(1, "You") ?? "Done")) : i === ch.index ? "Up next" : `Event ${i + 1}`;
        const c = ticket(game, id, () => (i === ch.index ? void playChampionship(game) : game.audio.bad()), { badge, done: !!res, meta, no: i + 1 });
        if (i === ch.index) c.classList.add("current");
        return c;
    });
    const play = bar(`Next: ${EVENT_INFOS[next].name}`, () => void playChampionship(game), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme schedule" },
        pageTitle("Summer Games", `Event ${ch.index + 1} of ${ch.events.length}`),
        h("div", { class: "hub" }, h("div", { class: "tickets" }, ...cards, wildTicket("ceremony", "The ceremony", "Medals and highlights")), h("div", { class: "panel" }, h("h3", {}, "Medal table"), medalTableEl(ch))),
        h("div", { class: "row actions" }, bar("Leave the Games", () => confirmQuit(game), { slim: true }), play)
    );
    game.ui.show(el, { onBack: () => confirmQuit(game), focus: play });
}

function confirmQuit(game: Game): void {
    const leave = (abandon: boolean) => {
        game.ui.overlay(null);
        if (abandon) game.save.checkpoint(null);
        // The checkpoint stores standings. Release the live pose buffers and
        // prop clones now, as a resumed Games starts a fresh highlight reel.
        game.reel.clear();
        game.championship = null;
        mainMenu(game);
    };
    const stay = bar("Stay", () => game.ui.overlay(null), { slim: true });
    const el = h(
        "div",
        { class: "veil" },
        h(
            "div",
            { class: "panel dialog" },
            h("h2", {}, "Leave the Summer Games?"),
            h("p", {}, "The Games save after every event. Resume from the main menu or abandon this run to start again."),
            h(
                "div",
                { class: "row", style: { justifyContent: "flex-end", gap: "26px" } },
                stay,
                bar("Abandon", () => leave(true), { slim: true }),
                bar("Save and leave", () => leave(false), { primary: true, slim: true })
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
    ch.field[0] = game.playerCompetitor();
    if (ch.party) ch.field[1] = game.player2Competitor();
    game.party = ch.party;
    const outcome = await game.runEvent(id, ch.field);
    if (!outcome) return;
    ch.record(outcome);
    tallyMedals(game, outcome);
    // checkpoint after every result: a closed tab or a crash resumes from the next event
    game.save.checkpoint(ch.checkpoint(game));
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

export function championshipFinal(game: Game): void {
    const ch = game.championship!;
    const table = ch.medalTable();
    const myRank = table.findIndex((r) => r.isPlayer) + 1;
    const top = table[myRank - 1];
    if (myRank === 1 && !ch.party) game.save.data.championships.won++;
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
    const finish = bar("Finish", () => ((game.stadium.crowd.waving = false), (game.championship = null), game.audio.playMusic("menu"), mainMenu(game)), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        { class: "programme final" },
        pageTitle(
            ch.party ? (myRank === 1 ? `Player ${top.player} wins the Games` : `Player ${top.player} wins the head to head`) : myRank === 1 ? `${game.save.nation.name} win the Games` : `${game.save.nation.name} finish ${ordinal(myRank)}`,
            ch.party ? `Final medal table · the better human finished ${ordinal(myRank)}` : "Final medal table"
        ),
        h("div", { class: "panel" }, medalTableEl(ch), h("div", { class: "row", style: { marginTop: "18px", justifyContent: "flex-end" } }, finish))
    );
    game.ui.show(el, { focus: finish });
}

// ======================================================================================
// Records, how to play, settings, pause
// ======================================================================================
export function records(game: Game): void {
    const showP2 = Object.keys(game.save.pbs(2)).length > 0;
    const duel = game.save.duelTotal;
    const rows = EVENT_ORDER.map((id) => {
        const info = EVENT_INFOS[id];
        const rec = game.save.record(id);
        const pb = game.save.pbs(1)[id];
        const pb2 = game.save.pbs(2)[id];
        const holder = rec.name && rec.name !== "World Record" ? shortName(rec.name) : "Real-world mark";
        return h(
            "tr",
            {},
            h("td", { style: { width: "46px" } }, h("span", { class: "ico", style: { background: info.color } }, pictogram(id, "picto"))),
            h("td", {}, info.name),
            h("td", {}, h("span", { class: "num" }, formatValue(info, rec.value)), h("div", { class: "hint" }, holder)),
            h("td", {}, pb !== undefined ? h("span", { class: "num" }, formatValue(info, pb)) : h("span", { class: "hint" }, "Not yet")),
            showP2 ? h("td", {}, pb2 !== undefined ? h("span", { class: "num" }, formatValue(info, pb2)) : h("span", { class: "hint" }, "Not yet")) : null
        );
    });
    const m = game.save.data.medals;
    const c = game.save.data.championships;
    const el = h(
        "div",
        { class: "programme records" },
        pageTitle("Records"),
        h(
            "div",
            { class: "panel" },
            h("table", { class: "ledger compact" }, h("tr", {}, h("th", {}, ""), h("th", {}, "Event"), h("th", {}, "Game record"), h("th", {}, showP2 ? `${shortName(game.save.data.profile.name)} (P1)` : "Your best"), showP2 ? h("th", {}, `${shortName(game.save.data.profile2.name)} (P2)`) : null), ...rows),
            duel.p1 + duel.p2 > 0 ? h("div", { class: "row", style: { marginTop: "8px", gap: "12px" } }, h("strong", {}, "Party duels"), h("span", { class: "num" }, `P1 ${duel.p1} – ${duel.p2} P2`)) : null,
            h("div", { class: "row", style: { marginTop: "10px", gap: "20px" } }, h("strong", {}, "Career medals"), medalDots(m.gold, m.silver, m.bronze), h("div", { class: "spacer" }), h("span", {}, `Games won ${c.won} of ${c.played}`)),
            h(
                "div",
                { class: "star-track" },
                h("div", { class: "row", style: { gap: "10px" } }, h("strong", {}, "Coach's notes"), icon(ICONS.star, "ico star got"), h("span", { class: "num" }, `${game.save.stars} of ${TOTAL_STARS}`)),
                h("div", { class: "track" }, ...UNLOCKS.map((u) => h("div", { class: `step${game.save.stars >= u.stars ? " got" : ""}` }, h("div", { class: "n" }, String(u.stars)), h("div", { class: "t" }, u.name))))
            ),
            h("div", { class: "row", style: { marginTop: "12px", paddingLeft: "10px" } }, backBar(() => mainMenu(game)))
        )
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function howToPlay(game: Game): void {
    const el = h(
        "div",
        { class: "programme guide" },
        pageTitle("How to play"),
        h(
            "div",
            { class: "panel scroll", tabindex: 0 },
            h("p", { style: { marginTop: 0, fontSize: "var(--t1)", lineHeight: "1.5" } }, "Keyboard: ", keycaps(["←", "→"]), " or ", keycaps(["A", "D"]), " are the two run buttons, ", keycaps(["SPACE"]), " is the action button and ", keycaps(["ESC"]), " pauses. Gamepad: ", keycaps(["A", "B"]), " or the triggers run, ", keycaps(["X"]), " is action. On touch screens the buttons appear when you need them."),
            h(
                "div",
                { class: "how-systems" },
                h("div", {}, h("strong", {}, "The crowd"), h("p", {}, "The stripe under the event name is the crowd. Perfect starts, take-offs, boards, releases and strokes light it up; fouls cool it down. Light all five bands for SHOWTIME: for a few seconds every timing window is kinder.")),
                h("div", {}, h("strong", {}, "Showboating"), h("p", {}, "Clear of the field late in the 100m? Hold ", keycaps(["SPACE"]), " to play to the crowd. They love it, but you slow down, and the rivals know it.")),
                h("div", {}, h("strong", {}, "Your rivals"), h("p", {}, "The same faces turn up everywhere, and they compete the way they talk. The Comet starts fast and fades; The Diesel finishes like a train. Records shows your head-to-head.")),
                h("div", {}, h("strong", {}, "Coach's notes"), h("p", {}, "Every event has three goals. Each one earns a star, and stars unlock kit and, eventually, the Legend rivals."))
            ),
            ...EVENT_ORDER.map((id) => {
                const info = EVENT_INFOS[id];
                return h("div", { class: "how-row" }, h("span", { class: "ico", style: { background: info.color } }, pictogram(id, "picto")), h("strong", {}, info.name), h("span", { class: "hint", style: { fontSize: "var(--t0)" } }, info.tagline), h("div", {}, ...info.controls.map((c) => h("div", { class: "row", style: { marginTop: "6px" } }, keycaps(c.keys), h("span", {}, c.text)))));
            })
        ),
        h("div", { class: "row actions" }, backBar(() => mainMenu(game)))
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function settings(game: Game): void {
    const s = game.save.data.settings;
    const slider = (label: string, get: () => number, set: (v: number) => void) =>
        h("label", { class: "slider" }, label, h("input", {
            type: "range", min: 0, max: 100, value: Math.round(get() * 100), "aria-label": label,
            oninput: (e: Event) => {
                const input = e.target as HTMLInputElement;
                set(+input.value / 100);
                input.nextElementSibling!.textContent = input.value;
                game.applySettings();
            }
        }), h("b", {}, String(Math.round(get() * 100))));
    const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => {
        const row = h("div", { class: "option-row", style: { margin: "10px 0" } });
        const render = () => {
            row.innerHTML = "";
            row.append(h("span", { class: "label" }, label), chip("On", get(), () => (set(true), render(), game.applySettings())), chip("Off", !get(), () => (set(false), render(), game.applySettings())));
        };
        render();
        return row;
    };
    const res = h("div", { class: "option-row", style: { margin: "10px 0" } });
    const renderRes = () => {
        res.innerHTML = "";
        res.append(h("span", { class: "label" }, "Resolution"));
        for (const [v, l] of [
            [0.6, "Low"],
            [0.8, "Medium"],
            [1, "High"],
        ] as [number, string][]) {
            res.append(chip(l, Math.abs(s.resolution - v) < 0.01, () => ((s.resolution = v), game.applySettings(), renderRes())));
        }
    };
    renderRes();
    const el = h(
        "div",
        { class: "programme settings" },
        pageTitle("Settings"),
        h(
            "div",
            { class: "panel" },
            slider("Master volume", () => s.master, (v) => (s.master = v)),
            slider("Music", () => s.music, (v) => (s.music = v)),
            slider("Effects and crowd", () => s.sfx, (v) => (s.sfx = v)),
            h("div", { style: { height: "8px" } }),
            toggle("Shadows", () => s.shadows, (v) => (s.shadows = v)),
            toggle("Ink outlines", () => s.post, (v) => (s.post = v)),
            toggle("Camera shake", () => s.cameraShake, (v) => (s.cameraShake = v)),
            toggle("Instant replays", () => s.replays, (v) => (s.replays = v)),
            res,
            h("div", { class: "row", style: { marginTop: "18px", paddingLeft: "10px" } }, backBar(() => mainMenu(game)))
        )
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function pause(game: Game): void {
    const resume = bar("Resume", () => game.resume(), { icon: ICONS.play, primary: true });
    const el = h("div", { class: "veil" }, wordmark(true), h("div", { class: "menu" }, resume, bar("Quit event", () => void game.quitEvent(), { icon: ICONS.back })));
    game.ui.overlay(el, { onBack: () => game.resume(), focus: resume });
}
