import { Vector3 } from "../engine/babylon";
import { ACCESSORIES, GOLD_SPIKES, HAIR_COLORS, HAIR_STYLES, LOCKED_ACCESSORIES, SHOE_COLORS, SKIN_TONES, type Accessory, type HairStyle } from "../characters/appearance";
import { NOTES, TOTAL_STARS, UNLOCKS, type Unlock } from "../game/notes";
import type { Game } from "../game/game";
import { Championship } from "../game/championship";
import { NATIONS, flagDataUrl, nationByCode, shortName } from "../game/nations";
import { EVENT_INFOS, EVENT_ORDER, formatValue, type Competitor, type EventId, type EventOutcome, type ResultRow, type Difficulty } from "../game/types";
import { pickLine } from "../game/rivals";
import { PLAYTEST, playtestRows, savePlaytestLog } from "../game/playtest";
import { ICONS, icon, pictogram } from "./icons";
import { h, keycaps, lampDigits } from "./ui";

// ======================================================================================
// Building blocks of the printed programme
// ======================================================================================

/** The wordmark: two heavy italic words with the podium stripe slashing behind them. */
function wordmark(small = false): HTMLElement {
    return h("div", { class: `wordmark${small ? " small" : ""}`, role: "img", "aria-label": "Podium Party, Summer Games" }, h("div", { class: "slash" }), h("span", { class: "w" }, "PODIUM"), h("span", { class: "w" }, "PARTY"), h("span", { class: "tag" }, "Summer Games"));
}

/** A slanted programme bar (button) with an optional icon. */
function bar(label: string, onclick: () => void, opts: { icon?: string; primary?: boolean; slim?: boolean } = {}): HTMLButtonElement {
    const cls = ["bar", opts.primary ? "primary" : "", opts.slim ? "slim" : ""].filter(Boolean).join(" ");
    return h("button", { class: cls, "data-nav": true, onclick }, opts.icon ? icon(opts.icon) : null, h("span", {}, label));
}

function backBar(onclick: () => void): HTMLButtonElement {
    return bar("Back", onclick, { icon: ICONS.back, slim: true });
}

/** Page heading: big italic title on the left, optional context tag. */
function pageTitle(title: string, sub?: string): HTMLElement {
    return h("div", { class: "page-title" }, h("h1", {}, title), sub ? h("div", { class: "sub" }, h("span", {}, sub)) : null);
}

function medalDots(gold: number, silver: number, bronze: number): HTMLElement {
    const one = (kind: string, n: number, label: string) => h("span", { title: label }, h("span", { class: `medal-dot ${kind}` }), String(n));
    return h("div", { class: "medal-counts" }, one("gold", gold, "Gold"), one("silver", silver, "Silver"), one("bronze", bronze, "Bronze"));
}

function chip(label: string, selected: boolean, onclick: () => void): HTMLButtonElement {
    return h("button", { class: `chip${selected ? " selected" : ""}`, "data-nav": true, onclick }, h("span", {}, label));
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
    const el = h("div", { class: "title-screen", onclick: () => go() }, wordmark(), h("div", { class: "press-start" }, h("span", { class: "lamp" }), h("span", {}, touch ? "TAP TO START" : "PRESS SPACE")));
    let done = false;
    const hook = () => {
        // another screen took over (e.g. a deep link into an event): retire quietly
        if (!el.isConnected) {
            done = true;
            game.frameHooks.delete(hook);
            return;
        }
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
    const saved = game.save.data.games;
    const first = saved
        ? bar(`Resume the Games · ${saved.results.length} of ${saved.events?.length ?? 8} done`, () => resumeChampionship(game), { icon: ICONS.podium, primary: true })
        : bar("Summer Games", () => championshipStart(game), { icon: ICONS.podium, primary: true });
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
                saved ? bar("New Summer Games", () => championshipStart(game), { icon: ICONS.podium }) : null,
                bar("Quick play", () => eventSelect(game), { icon: ICONS.stopwatch }),
                bar("My athlete", () => athleteEditor(game), { icon: ICONS.athlete }),
                bar("Records", () => records(game), { icon: ICONS.records }),
                bar("How to play", () => howToPlay(game), { icon: ICONS.help }),
                bar("Settings", () => settings(game), { icon: ICONS.settings }),
                PLAYTEST ? bar(`Save playtest log · ${playtestRows().length}`, () => (savePlaytestLog(), mainMenu(game)), { icon: ICONS.records, slim: true }) : null
            )
        ),
        h(
            "div",
            { class: "right" },
            h(
                "div",
                { class: "pass", "aria-label": "Your accreditation" },
                h("div", { class: "band" }),
                h("div", { class: "body" }, h("img", { class: "flag", src: flagDataUrl(p.nation), alt: p.nation.name }), h("div", { class: "name" }, p.name), h("div", { class: "nation" }, p.nation.name), h("div", { class: "medals" }, medalDots(m.gold, m.silver, m.bronze)))
            )
        )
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
            h("div", { class: "row", style: { marginBottom: "6px" } }, h("div", { class: "page-title", style: { padding: "0", margin: "0" } }, h("h1", { style: { fontSize: "var(--t5)" } }, "My athlete")), h("div", { class: "spacer" }), tabs),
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
            h("div", { class: "row", style: { marginTop: "22px", justifyContent: "flex-end", paddingRight: "8px" } }, bar("Done", done, { icon: ICONS.check, primary: true }))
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
        { class: `ticket${opts.done ? " done" : ""}`, "data-nav": true, role: "button", "aria-label": info.name, onclick: onPick },
        h("div", { class: "field", style: { background: info.color } }, opts.no ? h("span", { class: "no" }, String(opts.no)) : null, pictogram(id), stars),
        opts.badge ?? null,
        h("div", { class: "name" }, info.name),
        h("div", { class: "meta" }, meta)
    );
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

function difficultyGroup(game: Game): HTMLElement {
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
    const hint = h("div", { class: "note" }, "Player 1 uses ", keycaps(["A", "D", "W"]), ", player 2 uses ", keycaps(["←", "→", "↑"]), " (or two gamepads). Races are head to head; field events take turns.");
    const syncHint = () => (hint.style.display = game.party ? "block" : "none");
    syncHint();
    const tickets = EVENT_ORDER.map((id) => ticket(game, id, () => void playQuick(game, id)));
    const el = h(
        "div",
        {},
        pageTitle("Quick play", "Any event, any time"),
        h("div", { class: "tickets" }, ...tickets),
        h("div", { class: "options-bar" }, backBar(() => mainMenu(game)), playersGroup(game, syncHint), difficultyGroup(game)),
        hint
    );
    game.ui.show(el, { onBack: () => mainMenu(game), focus: tickets[0] });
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
    const rows = o.rows.map((r, i) => {
        const placed = isFinite(r.value);
        const notes = (r.note ?? "").split(", ").filter(Boolean);
        const stamps = notes.filter((n) => n === "WR" || n === "PB");
        const plain = notes.filter((n) => n !== "WR" && n !== "PB").join(", ");
        return h(
            "tr",
            { class: r.competitor.isPlayer ? "player" : "", style: { animationDelay: `${0.15 + i * 0.05}s` } },
            h("td", { class: "rk" }, h("span", { class: `rank${placed && r.rank <= 3 ? ` r${r.rank}` : ""}` }, placed ? String(r.rank) : "–")),
            h("td", { style: { width: "44px" } }, h("img", { class: "flag", src: flagDataUrl(r.competitor.nation), alt: r.competitor.nation.name })),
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
    const quote = rivalQuote(game, o);
    const cont = bar("Continue", once(() => actions.onContinue()), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        {},
        h(
            "div",
            { class: "board results" },
            h(
                "div",
                { class: "head" },
                h("div", { class: "badge", style: { background: info.color } }, pictogram(info.id)),
                h("div", { class: "titles" }, h("div", { class: "ev" }, `${info.name} final`), h("div", { class: "headline", style: { color: medalColor } }, headline)),
                h("div", { class: "flags" }, o.newRecord ? h("span", { class: "stamp" }, "New record") : o.personalBest ? h("span", { class: "stamp pb" }, "Personal best") : null)
            ),
            h("table", { class: "standings" }, ...rows),
            h("div", { class: "res-extra" }, notesEl, quote),
            h("div", { class: "foot" }, actions.onRetry ? bar("Retry", once(() => actions.onRetry!()), { icon: ICONS.retry, slim: true }) : null, cont)
        )
    );
    if (o.newRecord) game.audio.record();
    game.ui.show(el, { focus: cont });
}

function rivalQuote(game: Game, o: EventOutcome): HTMLElement | null {
    if (game.party) return duelLine(game, o);
    const me = o.playerRow;
    const winner = o.rows[0];
    let speaker: ResultRow | undefined;
    let line = "";
    if (me && me.rank === 1 && isFinite(me.value)) {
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
        h("img", { class: "flag", src: flagDataUrl(speaker.competitor.nation), alt: "" }),
        h("div", {}, h("q", {}, line), h("div", { class: "who" }, `${speaker.competitor.name}, ${rv.nickname}`), h("div", { class: "h2h" }, `You ${rec.w}, ${shortName(rv.name)} ${rec.l} head to head`))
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
        {},
        pageTitle("Summer Games", "Eight events, one medal table"),
        h(
            "div",
            { class: "panel scroll", style: { width: "min(820px, 94vw)", maxHeight: "78vh" } },
            h(
                "p",
                { style: { fontSize: "var(--t1)", margin: "0 0 14px", lineHeight: "1.35" } },
                ch.party
                    ? "Player 1 and Player 2 go head to head in all eight events against these six. Each of you keeps your own row on the medal table; the higher of you takes the bragging rights, the top of the table takes the Games."
                    : `You compete for ${game.save.nation.name} in all eight events against these seven. The top three in each event take medals for their nation. Top the table to win the Games.`
            ),
            field,
            // re-draw the field for the other player count
            h("div", { class: "options-bar", style: { justifyContent: "flex-start", marginTop: "0" } }, playersGroup(game, () => championshipStart(game)), difficultyGroup(game)),
            h("div", { class: "row", style: { marginTop: "24px", justifyContent: "space-between", paddingLeft: "10px" } }, backBar(() => mainMenu(game)), go)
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
        { class: "scroll", style: { padding: "20px 0" } },
        pageTitle("Summer Games", `Event ${ch.index + 1} of ${ch.events.length}`),
        h("div", { class: "hub" }, h("div", { class: "tickets" }, ...cards), h("div", { class: "panel", style: { width: "min(330px, 92vw)" } }, h("h3", { style: { margin: "0 0 8px", fontFamily: "var(--font-display)", fontStyle: "italic", fontWeight: "800", fontSize: "var(--t2)" } }, "Medal table"), medalTableEl(ch))),
        h("div", { class: "row", style: { marginTop: "26px", gap: "28px" } }, bar("Leave the Games", () => confirmQuit(game), { slim: true }), play)
    );
    game.ui.show(el, { onBack: () => confirmQuit(game), focus: play });
}

function confirmQuit(game: Game): void {
    const stay = bar("Stay", () => game.ui.overlay(null), { slim: true });
    const el = h(
        "div",
        { class: "veil" },
        h(
            "div",
            { class: "panel dialog" },
            h("h2", {}, "Leave the Summer Games?"),
            h("p", {}, "The Games is saved after every event: resume it from the main menu. Abandon it to start again."),
            h(
                "div",
                { class: "row", style: { justifyContent: "flex-end", gap: "26px" } },
                stay,
                bar("Abandon", () => (game.ui.overlay(null), game.save.checkpoint(null), (game.championship = null), mainMenu(game)), { slim: true }),
                bar("Save and leave", () => (game.ui.overlay(null), (game.championship = null), mainMenu(game)), { primary: true, slim: true })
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
    game.mood.set("dusk", 2.5);
    game.audio.cheer(1, 4);
    game.stadium.crowd.cheer(1.2, 0.6);
    game.stadium.crowd.waving = true;
    game.fx.confettiRain(game.cam.target.add(new Vector3(0, 6, 0)), 12, 8);
    game.fx.fireworks(new Vector3(0, 50, 0), 12, 90);
    game.cameraFlashes(120, 3);
    const finish = bar("Finish", () => ((game.stadium.crowd.waving = false), (game.championship = null), game.mood.set("day", 1.2), game.audio.playMusic("menu"), mainMenu(game)), { icon: ICONS.next, primary: true });
    const el = h(
        "div",
        {},
        pageTitle(
            ch.party ? (myRank === 1 ? `Player ${top.player} wins the Games` : `Player ${top.player} wins the head to head`) : myRank === 1 ? `${game.save.nation.name} win the Games` : `${game.save.nation.name} finish ${ordinal(myRank)}`,
            ch.party ? `Final medal table · the better human finished ${ordinal(myRank)}` : "Final medal table"
        ),
        h("div", { class: "panel", style: { width: "min(560px, 92vw)" } }, medalTableEl(ch), h("div", { class: "row", style: { marginTop: "18px", justifyContent: "flex-end" } }, finish))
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
        {},
        pageTitle("Records"),
        h(
            "div",
            { class: "panel", style: { width: "min(720px, 94vw)", padding: "16px 24px" } },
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
        {},
        pageTitle("How to play"),
        h(
            "div",
            { class: "panel scroll", style: { width: "min(820px, 94vw)", maxHeight: "70vh" } },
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
        h("div", { class: "row", style: { marginTop: "20px", alignSelf: "flex-start", paddingLeft: "calc(3vw + 34px)" } }, backBar(() => mainMenu(game)))
    );
    game.ui.show(el, { onBack: () => mainMenu(game) });
}

export function settings(game: Game): void {
    const s = game.save.data.settings;
    const slider = (label: string, get: () => number, set: (v: number) => void) =>
        h("div", { style: { margin: "12px 0" } }, h("div", { class: "row", style: { fontWeight: "700", fontSize: "var(--t1)" } }, label), h("input", { type: "range", min: 0, max: 100, value: Math.round(get() * 100), "aria-label": label, oninput: (e: Event) => (set(+(e.target as HTMLInputElement).value / 100), game.applySettings()) }));
    const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => {
        const row = h("div", { class: "option-row", style: { margin: "10px 0" } });
        const render = () => {
            row.innerHTML = "";
            row.append(h("span", { class: "label", style: { minWidth: "150px" } }, label), chip("On", get(), () => (set(true), render(), game.applySettings())), chip("Off", !get(), () => (set(false), render(), game.applySettings())));
        };
        render();
        return row;
    };
    const res = h("div", { class: "option-row", style: { margin: "10px 0" } });
    const renderRes = () => {
        res.innerHTML = "";
        res.append(h("span", { class: "label", style: { minWidth: "150px" } }, "Resolution"));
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
        {},
        pageTitle("Settings"),
        h(
            "div",
            { class: "panel", style: { width: "min(540px, 94vw)" } },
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
