import { Vector3 } from "../engine/babylon";
import { ACCESSORIES, HAIR_COLORS, HAIR_STYLES, SHOE_COLORS, SKIN_TONES, type Accessory, type HairStyle } from "../characters/appearance";
import type { Game } from "../game/game";
import { Championship } from "../game/championship";
import { NATIONS, flagDataUrl, nationByCode, shortName } from "../game/nations";
import { EVENT_INFOS, EVENT_ORDER, formatValue, type Competitor, type EventId, type EventOutcome } from "../game/types";
import { h, keycaps } from "./ui";

function logo(sub = "SUMMER GAMES"): HTMLElement {
    const colors = ["#ff4d6d", "#ffd166", "#06d6a0", "#4cc9f0", "#9b5de5", "#ff9f1c"];
    const word = (w: string, off: number) => h("div", {}, ...w.split("").map((ch, i) => h("span", { style: { color: colors[(i + off) % colors.length], animationDelay: `${(i + off) * 0.08}s` } }, ch)));
    return h("div", { class: "logo" }, word("PODIUM", 0), word("PARTY!", 3), h("span", { class: "sub" }, sub));
}

function medalDots(gold: number, silver: number, bronze: number): HTMLElement {
    return h(
        "div",
        { class: "medal-counts" },
        h("span", {}, h("span", { class: "medal-dot gold" }), String(gold)),
        h("span", {}, h("span", { class: "medal-dot silver" }), String(silver)),
        h("span", {}, h("span", { class: "medal-dot bronze" }), String(bronze))
    );
}

// ---------------------------------------------------------------------------------------
export function title(game: Game): void {
    game.enterMenus();
    game.setAttractMode("orbit");
    const el = h(
        "div",
        { class: "title-screen", onclick: () => go() },
        logo(),
        h("div", { class: "press-start" }, game.input.lastDevice === "touch" || matchMedia("(pointer: coarse)").matches ? "Tap to start" : "Press SPACE / ENTER"),
        h("div", { class: "corner-note" }, "Pre-alpha · Babylon.js engine fork + Three.js characters")
    );
    let done = false;
    const hook = () => {
        if (game.input.pressed("action") || game.input.pressed("confirm")) go();
    };
    const go = () => {
        if (done) return;
        done = true;
        game.frameHooks.delete(hook);
        game.audio.unlock();
        game.audio.select();
        game.audio.playMusic("menu");
        mainMenu(game);
    };
    game.frameHooks.add(hook);
    game.ui.show(el);
}

export function mainMenu(game: Game): void {
    game.setAttractMode("orbit");
    const p = game.playerCompetitor();
    const m = game.save.data.medals;
    const el = h(
        "div",
        { class: "main-menu" },
        h(
            "div",
            {},
            logo(),
            h(
                "div",
                { class: "menu" },
                h("button", { class: "primary", "data-nav": true, onclick: () => championshipStart(game) }, "🏆 Summer Games"),
                h("button", { "data-nav": true, onclick: () => eventSelect(game) }, "⚡ Quick Play"),
                h("button", { "data-nav": true, onclick: () => athleteEditor(game) }, "🎨 My Athlete"),
                h("button", { "data-nav": true, onclick: () => records(game) }, "📜 Records"),
                h("button", { "data-nav": true, onclick: () => howToPlay(game) }, "❓ How to Play"),
                h("button", { "data-nav": true, onclick: () => settings(game) }, "⚙️ Settings")
            )
        ),
        h("div", { class: "profile-card panel" }, h("img", { src: flagDataUrl(p.nation) }), h("div", {}, h("div", { style: { fontSize: "22px", fontWeight: "700" } }, p.name), h("div", { class: "hint" }, p.nation.name)), medalDots(m.gold, m.silver, m.bronze))
    );
    game.ui.show(el, { onBack: () => title(game) });
}

// ---------------------------------------------------------------------------------------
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
    const chipRow = <T extends string>(items: readonly T[], current: () => T, set: (v: T) => void, label: (v: T) => string = (v) => v) => {
        const row = h("div", { class: "row wrap" });
        const render = () => {
            row.innerHTML = "";
            for (const it of items) {
                row.append(
                    h(
                        "button",
                        {
                            class: `chip${current() === it ? " selected" : ""}`,
                            "data-nav": true,
                            onclick: () => {
                                set(it);
                                render();
                                rebuild();
                            },
                        },
                        label(it)
                    )
                );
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
    const nationLabel = h("span", { style: { marginLeft: "8px", textTransform: "none", color: "#1b1f4b" } }, nationByCode(prof.nation).name);
    renderFlags();
    const nameInput = h("input", { class: "name-input", value: prof.name, maxlength: 16, oninput: (e: Event) => ((prof.name = (e.target as HTMLInputElement).value), save.write()) }) as HTMLInputElement;
    nameInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") nameInput.blur();
    });
    const buildSlider = h("input", { type: "range", min: 0, max: 100, value: Math.round(app.build * 100), onchange: (e: Event) => ((app.build = +(e.target as HTMLInputElement).value / 100), rebuild()) });
    const heightSlider = h("input", { type: "range", min: 0, max: 100, value: Math.round(((app.height - 0.92) / 0.16) * 100), onchange: (e: Event) => ((app.height = 0.92 + (+(e.target as HTMLInputElement).value / 100) * 0.16), rebuild()) });
    const hairLabel: Record<HairStyle, string> = { crop: "Crop", spiky: "Spiky", ponytail: "Ponytail", bob: "Bob", afro: "Afro", buns: "Buns", mohawk: "Mohawk", long: "Long", curly: "Curly", bald: "Bald" };
    const accLabel: Record<Accessory, string> = { none: "None", headband: "Headband", glasses: "Glasses", wristbands: "Wristbands" };
    const done = () => {
        nameInput.blur();
        save.write();
        game.refreshPlayer(which);
        if (onDone) onDone();
        else mainMenu(game);
    };
    const tabs = h(
        "div",
        { class: "tabs" },
        ...([1, 2] as const).map((n) => h("button", { class: `chip${n === which ? " selected" : ""}`, "data-nav": true, onclick: () => n !== which && athleteEditor(game, onDone, n) }, n === 1 ? "Player 1" : "Player 2 (party)"))
    );
    const el = h(
        "div",
        { class: "editor" },
        h(
            "div",
            { class: "panel" },
            h("div", { class: "title-bar", style: { fontSize: "34px", marginBottom: "6px" } }, "My Athlete"),
            tabs,
            h("h3", {}, "Name"),
            nameInput,
            h("h3", {}, "Nation", nationLabel),
            flags,
            h("h3", {}, "Skin"),
            swatchRow(SKIN_TONES, () => app.skin, (c) => (app.skin = c)),
            h("h3", {}, "Hair style"),
            chipRow(HAIR_STYLES, () => app.hairStyle, (v) => (app.hairStyle = v), (v) => hairLabel[v]),
            h("h3", {}, "Hair colour"),
            swatchRow(HAIR_COLORS, () => app.hair, (c) => (app.hair = c)),
            h("h3", {}, "Eyelashes"),
            chipRow(["yes", "no"] as const, () => (app.lashes ? "yes" : "no"), (v) => (app.lashes = v === "yes"), (v) => (v === "yes" ? "On" : "Off")),
            h("h3", {}, "Shoes"),
            swatchRow(SHOE_COLORS, () => app.shoes, (c) => (app.shoes = c)),
            h("h3", {}, "Accessory"),
            chipRow(ACCESSORIES, () => app.accessory, (v) => (app.accessory = v), (v) => accLabel[v]),
            h("h3", {}, "Build"),
            buildSlider,
            h("h3", {}, "Height"),
            heightSlider,
            h("div", { class: "row", style: { marginTop: "20px" } }, h("button", { class: "primary", "data-nav": true, onclick: done }, "✔ Done"))
        )
    );
    game.ui.show(el, { onBack: done, focus: flags.querySelector("img.selected") as HTMLElement });
}

// ---------------------------------------------------------------------------------------
function eventCard(game: Game, id: EventId, onPick: () => void, extra?: HTMLElement | null, done = false): HTMLElement {
    const info = EVENT_INFOS[id];
    const pb = game.save.data.personalBests[id];
    return h(
        "div",
        { class: `card${done ? " done" : ""}`, "data-nav": true, onclick: onPick },
        h("div", { class: "band", style: { background: info.color } }),
        extra ?? null,
        h("div", { class: "icon" }, info.icon),
        h("div", { class: "name" }, info.name),
        h("div", { class: "meta" }, pb !== undefined ? `Best: ${formatValue(info, pb)}` : info.tagline)
    );
}

function playersChips(game: Game): HTMLElement {
    const row = h("div", { class: "row panel", style: { padding: "8px 14px" } });
    const render = () => {
        row.innerHTML = "";
        row.append(h("span", { style: { fontSize: "16px" } }, "Players:"));
        for (const n of [1, 2]) {
            row.append(
                h(
                    "button",
                    {
                        class: `chip${(game.party ? 2 : 1) === n ? " selected" : ""}`,
                        "data-nav": true,
                        onclick: () => {
                            game.party = n === 2;
                            render();
                            hint.style.display = game.party ? "block" : "none";
                        },
                    },
                    n === 1 ? "1P" : "2P Party"
                )
            );
        }
    };
    const hint = h("div", { class: "panel", style: { padding: "8px 14px", fontSize: "15px", display: game.party ? "block" : "none", marginTop: "12px" } }, "Party controls — P1: ", keycaps(["A", "D", "W"]), " · P2: ", keycaps(["←", "→", "↑"]), " · or two gamepads. Field events take turns.");
    render();
    const wrap = h("div", {}, row);
    (wrap as any).hint = hint;
    return wrap;
}

export function eventSelect(game: Game): void {
    game.championship = null;
    game.setAttractMode("events");
    const players = playersChips(game);
    const el = h(
        "div",
        {},
        h("div", { class: "title-bar" }, "Quick Play"),
        h("div", { class: "cards" }, ...EVENT_ORDER.map((id) => eventCard(game, id, () => void playQuick(game, id)))),
        h("div", { class: "row wrap", style: { marginTop: "24px", justifyContent: "center" } }, h("button", { "data-nav": true, onclick: () => mainMenu(game) }, "◀ Back"), players, difficultyChips(game)),
        (players as any).hint
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

function difficultyChips(game: Game): HTMLElement {
    const row = h("div", { class: "row panel", style: { padding: "8px 14px" } });
    const render = () => {
        row.innerHTML = "";
        row.append(h("span", { style: { fontSize: "16px" } }, "Rivals:"));
        for (const d of ["easy", "normal", "hard"] as const) {
            row.append(
                h(
                    "button",
                    {
                        class: `chip${game.save.data.settings.difficulty === d ? " selected" : ""}`,
                        "data-nav": true,
                        onclick: () => {
                            game.save.data.settings.difficulty = d;
                            game.save.write();
                            render();
                        },
                    },
                    d[0].toUpperCase() + d.slice(1)
                )
            );
        }
    };
    render();
    return row;
}

async function playQuick(game: Game, id: EventId, field?: Competitor[]): Promise<void> {
    const f = field ?? (game.party ? [game.playerCompetitor(), game.player2Competitor(), ...game.makeOpponents(6)] : [game.playerCompetitor(), ...game.makeOpponents(7)]);
    game.pruneAthletes(new Set([...f.map((c) => c.id), "player", "player2", ...Array.from({ length: 6 }, (_, i) => `demo-${i}`)]));
    const outcome = await game.runEvent(id, f);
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
            void playQuick(game, id, f);
        },
    });
}

function tallyMedals(game: Game, o: EventOutcome): void {
    const r = o.playerRow;
    if (!r || !isFinite(r.value)) return;
    const m = game.save.data.medals;
    if (r.rank === 1) m.gold++;
    else if (r.rank === 2) m.silver++;
    else if (r.rank === 3) m.bronze++;
    game.save.write();
}

// ---------------------------------------------------------------------------------------
export function results(game: Game, o: EventOutcome, actions: { onContinue: () => void; onRetry?: () => void }): void {
    const info = EVENT_INFOS[o.eventId];
    game.hud.clear();
    game.audio.playMusic("results");
    let used = false;
    const once = (fn: () => void) => () => {
        if (used) return;
        used = true;
        fn();
    };
    const rows = o.rows.map((r, i) =>
        h(
            "tr",
            { class: r.competitor.isPlayer ? "player" : "", style: { animationDelay: `${i * 0.06}s` } },
            h("td", {}, h("span", { class: `rank-badge r${isFinite(r.value) ? r.rank : 9}` }, isFinite(r.value) ? String(r.rank) : "-")),
            h("td", {}, h("div", { class: "row" }, h("img", { class: "flag", src: flagDataUrl(r.competitor.nation) }), h("span", {}, r.competitor.name), r.competitor.isPlayer ? h("span", { class: "stamp pb" }, game.party ? `P${r.competitor.playerIndex}` : "YOU") : null)),
            h("td", { style: { fontSize: "14px", opacity: "0.75" } }, r.note ?? ""),
            h("td", {}, r.display, r.note?.includes("WR") ? h("span", { class: "stamp" }, "RECORD") : null)
        )
    );
    const me = o.playerRow;
    let headline = !me ? "Results" : !isFinite(me.value) ? "No mark..." : me.rank === 1 ? "🥇 GOLD!" : me.rank === 2 ? "🥈 Silver!" : me.rank === 3 ? "🥉 Bronze!" : `${me.rank}th place`;
    const humans = o.rows.filter((r) => r.competitor.isPlayer);
    if (game.party && humans.length === 2) {
        const [a, b] = humans; // rows are sorted best-first
        headline = isFinite(a.value) && a.value !== b.value ? `${a.competitor.name} wins the duel!` : "It's a tie!";
    }
    const cont = h("button", { class: "primary", "data-nav": true, onclick: once(() => actions.onContinue()) }, "Continue ▶");
    const el = h(
        "div",
        {},
        h("div", { class: "title-bar" }, headline),
        h(
            "div",
            { class: "panel results" },
            h("div", { class: "row", style: { marginBottom: "8px" } }, h("span", { style: { fontSize: "30px" } }, info.icon), h("strong", { style: { fontSize: "24px" } }, info.name), h("div", { class: "spacer" }), o.newRecord ? h("span", { class: "stamp" }, "NEW RECORD!") : o.personalBest ? h("span", { class: "stamp pb" }, "PERSONAL BEST") : null),
            h("table", { class: "standings" }, ...rows),
            h("div", { class: "row", style: { marginTop: "14px", justifyContent: "flex-end" } }, actions.onRetry ? h("button", { "data-nav": true, onclick: once(() => actions.onRetry!()) }, "↻ Retry") : null, cont)
        )
    );
    if (o.newRecord) game.audio.record();
    game.ui.show(el, { focus: cont });
}

// ---------------------------------------------------------------------------------------
export function championshipStart(game: Game): void {
    game.party = false;
    game.setAttractMode("events");
    const begin = () => {
        game.championship = new Championship(game);
        game.save.data.championships.played++;
        game.save.write();
        championshipHub(game);
    };
    const el = h(
        "div",
        {},
        h("div", { class: "title-bar" }, "🏆 Summer Games"),
        h(
            "div",
            { class: "panel", style: { width: "min(620px, 92vw)", textAlign: "center" } },
            h("p", { style: { fontSize: "19px", marginTop: 0 } }, `Represent ${game.save.nation.name} across all seven events against the same seven rivals. Top 3 in each event win medals for the table. Can you top the medal table?`),
            h("div", { class: "row", style: { justifyContent: "center", margin: "10px 0 18px" } }, difficultyChips(game)),
            h("div", { class: "row", style: { justifyContent: "center" } }, h("button", { "data-nav": true, onclick: () => mainMenu(game) }, "◀ Back"), h("button", { class: "primary", "data-nav": true, onclick: begin }, "Begin the Games!"))
        )
    );
    game.ui.show(el, { onBack: () => mainMenu(game), focus: el.querySelector("button.primary") as HTMLElement });
}

function medalTableEl(game: Game, ch: Championship): HTMLElement {
    const table = h("table", { class: "medal-table" });
    table.append(h("tr", {}, h("td", {}, "#"), h("td", { class: "nm" }, "Nation"), h("td", {}, h("span", { class: "medal-dot gold" })), h("td", {}, h("span", { class: "medal-dot silver" })), h("td", {}, h("span", { class: "medal-dot bronze" }))));
    ch.medalTable().forEach((r, i) =>
        table.append(
            h(
                "tr",
                { class: r.isPlayer ? "player" : "" },
                h("td", {}, String(i + 1)),
                h("td", { class: "nm" }, h("div", { class: "row" }, h("img", { class: "flag", src: flagDataUrl(r.nation), style: { width: "36px", height: "24px" } }), r.nation.name)),
                h("td", {}, String(r.gold)),
                h("td", {}, String(r.silver)),
                h("td", {}, String(r.bronze))
            )
        )
    );
    void game;
    return table;
}

export function championshipHub(game: Game): void {
    const ch = game.championship;
    if (!ch) return mainMenu(game);
    if (ch.finished) return championshipFinal(game);
    game.setAttractMode("events");
    const next = ch.next!;
    const cards = ch.events.map((id, i) => {
        const medal = ch.playerMedal(id);
        const badge = medal ? h("span", { class: `medal-badge medal-dot ${medal}`, style: { width: "30px", height: "30px" } }) : null;
        const res = ch.results.get(id);
        const c = eventCard(game, id, () => (i === ch.index ? void playChampionship(game) : game.audio.bad()), badge, !!res);
        if (res?.playerRow) (c.querySelector(".meta") as HTMLElement).textContent = `You: ${res.playerRow.display} (${isFinite(res.playerRow.value) ? "#" + res.playerRow.rank : "-"})`;
        if (i === ch.index) c.style.outline = "5px dashed #ff4d6d";
        return c;
    });
    const play = h("button", { class: "primary", "data-nav": true, onclick: () => void playChampionship(game) }, `▶ Next: ${EVENT_INFOS[next].name}`);
    const el = h(
        "div",
        { style: { overflowY: "auto", padding: "20px 0" } },
        h("div", { class: "title-bar" }, `Summer Games · Event ${ch.index + 1} of ${ch.events.length}`),
        h("div", { class: "row", style: { alignItems: "flex-start", gap: "22px", flexWrap: "wrap", justifyContent: "center" } }, h("div", { class: "cards", style: { width: "min(700px, 92vw)", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" } }, ...cards), h("div", { class: "panel", style: { width: "min(340px, 92vw)" } }, h("h3", { style: { marginTop: 0 } }, "Medal table"), medalTableEl(game, ch))),
        h("div", { class: "row", style: { marginTop: "22px" } }, h("button", { "data-nav": true, onclick: () => confirmQuit(game) }, "Quit Games"), play)
    );
    game.ui.show(el, { onBack: () => confirmQuit(game), focus: play });
}

function confirmQuit(game: Game): void {
    const el = h(
        "div",
        { class: "pause-veil" },
        h("div", { class: "panel", style: { textAlign: "center" } }, h("h2", { style: { marginTop: 0 } }, "Leave the Summer Games?"), h("p", {}, "Your progress in this Games will be lost."), h("div", { class: "row", style: { justifyContent: "center" } }, h("button", { "data-nav": true, onclick: () => game.ui.overlay(null) }, "Stay"), h("button", { class: "primary", "data-nav": true, onclick: () => (game.ui.overlay(null), (game.championship = null), mainMenu(game)) }, "Leave")))
    );
    game.ui.overlay(el, { onBack: () => game.ui.overlay(null) });
}

async function playChampionship(game: Game): Promise<void> {
    const ch = game.championship;
    if (!ch || ch.finished) return;
    const id = ch.next!;
    // keep the player's look in sync with the editor
    ch.field[0] = game.playerCompetitor();
    const outcome = await game.runEvent(id, ch.field);
    if (!outcome) return;
    ch.record(outcome);
    tallyMedals(game, outcome);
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
    if (myRank === 1) {
        game.save.data.championships.won++;
        game.save.write();
    }
    game.audio.playMusic("finale");
    game.audio.cheer(1, 4);
    game.stadium.crowd.cheer(1.2, 0.6);
    game.stadium.crowd.waving = true;
    game.fx.confettiRain(game.cam.target.add(new Vector3(0, 6, 0)), 12, 8);
    game.fx.fireworks(new Vector3(0, 50, 0), 12, 90);
    game.cameraFlashes(120, 3);
    const el = h(
        "div",
        {},
        h("div", { class: "title-bar", style: { fontSize: "50px" } }, myRank === 1 ? `${game.save.nation.name} tops the table!` : `${game.save.nation.name} finishes #${myRank}`),
        h("div", { class: "panel", style: { width: "min(560px, 92vw)" } }, medalTableEl(game, ch), h("div", { class: "row", style: { marginTop: "16px", justifyContent: "flex-end" } }, h("button", { class: "primary", "data-nav": true, onclick: () => ((game.stadium.crowd.waving = false), (game.championship = null), game.audio.playMusic("menu"), mainMenu(game)) }, "Finish ▶")))
    );
    game.ui.show(el);
}

// ---------------------------------------------------------------------------------------
export function records(game: Game): void {
    const rows = EVENT_ORDER.map((id) => {
        const info = EVENT_INFOS[id];
        const rec = game.save.record(id);
        const pb = game.save.data.personalBests[id];
        return h(
            "tr",
            {},
            h("td", {}, info.icon),
            h("td", {}, info.name),
            h("td", {}, formatValue(info, rec.value), h("div", { class: "hint" }, rec.name ? shortName(rec.name) : "")),
            h("td", {}, pb !== undefined ? formatValue(info, pb) : "—")
        );
    });
    const m = game.save.data.medals;
    const el = h(
        "div",
        {},
        h("div", { class: "title-bar" }, "Records"),
        h(
            "div",
            { class: "panel", style: { width: "min(720px, 94vw)" } },
            h("table", { class: "standings" }, h("tr", {}, h("td", {}, ""), h("td", {}, "Event"), h("td", {}, "Record"), h("td", {}, "Your best")), ...rows),
            h("div", { class: "row", style: { marginTop: "12px" } }, h("strong", {}, "Career medals"), medalDots(m.gold, m.silver, m.bronze), h("div", { class: "spacer" }), h("span", {}, `Games won: ${game.save.data.championships.won}/${game.save.data.championships.played}`)),
            h("div", { class: "row", style: { marginTop: "14px", justifyContent: "flex-end" } }, h("button", { "data-nav": true, onclick: () => mainMenu(game) }, "◀ Back"))
        )
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function howToPlay(game: Game): void {
    const el = h(
        "div",
        {},
        h("div", { class: "title-bar" }, "How to Play"),
        h(
            "div",
            { class: "panel", style: { width: "min(820px, 94vw)", maxHeight: "72vh", overflowY: "auto" } },
            h("p", { style: { marginTop: 0 } }, "Keyboard, gamepad and touch are all supported. Keyboard: ", keycaps(["←", "→"]), " (or ", keycaps(["A", "D"]), ") are the two mash buttons, ", keycaps(["SPACE"]), " is the action button, ", keycaps(["ESC"]), " pauses. Gamepad: ", keycaps(["A", "B"]), " / triggers mash, ", keycaps(["X"]), " action."),
            ...EVENT_ORDER.map((id) => {
                const info = EVENT_INFOS[id];
                return h("div", { style: { padding: "10px 0", borderTop: "3px dashed #e3e6ff" } }, h("div", { class: "row" }, h("span", { style: { fontSize: "30px" } }, info.icon), h("strong", { style: { fontSize: "21px" } }, info.name), h("span", { class: "hint" }, info.tagline)), ...info.controls.map((c) => h("div", { class: "row", style: { marginTop: "6px" } }, keycaps(c.keys), h("span", {}, c.text))));
            })
        ),
        h("div", { class: "row", style: { marginTop: "16px" } }, h("button", { "data-nav": true, onclick: () => mainMenu(game) }, "◀ Back"))
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function settings(game: Game): void {
    const s = game.save.data.settings;
    const slider = (label: string, get: () => number, set: (v: number) => void) =>
        h("div", { style: { margin: "10px 0" } }, h("div", { class: "row" }, h("strong", {}, label)), h("input", { type: "range", min: 0, max: 100, value: Math.round(get() * 100), oninput: (e: Event) => (set(+(e.target as HTMLInputElement).value / 100), game.applySettings()) }));
    const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => {
        const b = h("button", { class: `chip${get() ? " selected" : ""}`, "data-nav": true, onclick: () => (set(!get()), b.classList.toggle("selected", get()), (b.textContent = `${label}: ${get() ? "On" : "Off"}`), game.applySettings()) }, `${label}: ${get() ? "On" : "Off"}`);
        return b;
    };
    const res = h("div", { class: "row wrap" });
    const renderRes = () => {
        res.innerHTML = "";
        res.append(h("strong", {}, "Resolution"));
        for (const [v, l] of [
            [0.6, "Low"],
            [0.8, "Medium"],
            [1, "High"],
        ] as [number, string][]) {
            res.append(h("button", { class: `chip${Math.abs(s.resolution - v) < 0.01 ? " selected" : ""}`, "data-nav": true, onclick: () => ((s.resolution = v), game.applySettings(), renderRes()) }, l));
        }
    };
    renderRes();
    const el = h(
        "div",
        {},
        h("div", { class: "title-bar" }, "Settings"),
        h(
            "div",
            { class: "panel", style: { width: "min(520px, 94vw)" } },
            slider("Master volume", () => s.master, (v) => (s.master = v)),
            slider("Music", () => s.music, (v) => (s.music = v)),
            slider("Effects & crowd", () => s.sfx, (v) => (s.sfx = v)),
            h("div", { class: "row wrap", style: { margin: "14px 0" } }, toggle("Shadows", () => s.shadows, (v) => (s.shadows = v)), toggle("Post FX", () => s.post, (v) => (s.post = v)), toggle("Camera shake", () => s.cameraShake, (v) => (s.cameraShake = v))),
            res,
            h("div", { class: "row", style: { marginTop: "16px", justifyContent: "flex-end" } }, h("button", { "data-nav": true, onclick: () => mainMenu(game) }, "◀ Back"))
        )
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function pause(game: Game): void {
    const el = h(
        "div",
        { class: "pause-veil" },
        h("div", { class: "title-bar" }, "Paused"),
        h("div", { class: "menu" }, h("button", { class: "primary", "data-nav": true, onclick: () => game.resume() }, "▶ Resume"), h("button", { "data-nav": true, onclick: () => void game.quitEvent() }, "Quit event"))
    );
    game.ui.overlay(el, { onBack: () => game.resume() });
}
