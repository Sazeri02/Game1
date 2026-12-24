import type { Game } from "./game";
import { platform } from "../platform";
import { EVENT_INFOS, formatValue, type EventId } from "./types";
import { AWARDS, CIRCUIT_MEDALS, LEGS, TIERS, bankLeg, circuitDay, circuitPoints, circuitTotal, dailyCard, mostPoints, packCard, routeOf, ruleOf, running, targetMark, weekScore, weekday, type CircuitSave, type Hour, type Tier } from "./circuitRules";
import { bar, mainMenu, results, tallyMedals } from "../ui/screens";
import { icon, ICONS, pictogram } from "../ui/icons";
import { unlockRow } from "../ui/unlocks";
import { h } from "../ui/ui";
import { region, t, tn, tr } from "../text/t";
import { circuitBoards, dayBoard, weekBoard } from "./circuitBoards";
import "./circuit.css";

const HOURS: Record<Hour, string> = { day: tr("Day"), dusk: tr("Sunset"), night: tr("Night") };
/** Two letters or so for each day, Monday first. */
const DAYS = [tr("Mo"), tr("Tu"), tr("We"), tr("Th"), tr("Fr"), tr("Sa"), tr("Su")];

const TITLES: Record<Tier, string> = { Bronze: tr("Bronze circuit"), Silver: tr("Silver circuit"), Gold: tr("Gold circuit") };

function label(id: EventId, value: number) {
    const info = EVENT_INFOS[id];
    return info.unit === "time" ? t("{n} s", { n: formatValue(info, value) }) : formatValue(info, value);
}

function target(day: number, leg: number, tier: Tier) {
    const id = routeOf(day).events[leg];
    return (EVENT_INFOS[id].better === "low" ? "≤ " : "≥ ") + label(id, targetMark(day, leg, tier));
}

/** What meeting a target is worth on the day, before anything for style. */
const worth = (day: number, leg: number, tier: Tier, boost: boolean) => AWARDS[tier] * (ruleOf(day).worth?.[leg] ?? 1) * (boost ? 2 : 1);

export const points = (n: number) => n.toLocaleString(region());

async function play(game: Game, card: CircuitSave, tier: Tier, boost: boolean): Promise<void> {
    const { day } = card;
    const index = card.legs.length;
    const { events, hours, wet } = routeOf(day);
    const rule = ruleOf(day);
    const id = events[index];
    const player = game.playerCompetitor();
    player.circuitGoal = `${t(tier)} · ${target(day, index, tier)}${boost ? " ×2" : ""}`;
    const field = [player, ...game.makeOpponents(7, day * 61 + index)];
    game.pruneAthletes(new Set(field.map((c) => c.id)));
    game.ui.show(null);
    const outcome = await game.runEvent(id, field, {
        time: hours[index],
        rain: wet[index],
        house: { ...rule.house, look: rule.look, mirror: rule.mirror },
        // (the same day is the same wind and the same rivals for everybody who runs it)
        luck: day * 131 + index,
        onQuit: () => sunsetCircuit(game),
        again: () => void play(game, card, tier, boost),
    });
    if (!outcome) return;
    const me = outcome.playerRow;
    const value = me?.value ?? NaN;
    const leg = { tier, boost, mark: Number.isFinite(value) ? value : null };
    const score = circuitPoints(day, index, leg);
    // the day's own rule is the same for everybody; anything else that helped is not
    if (me?.assist && me.assist !== "House rules") card.helped = true;
    const total = bankLeg(card, leg);
    // Bank the stage before showing Continue. A refresh on results must never
    // count it twice, allow a missed double back, or erase a championship.
    tallyMedals(game, outcome);
    game.save.write();
    if (card.legs.length === LEGS) {
        game.honours.award("CIRCUIT_DONE");
        if (total >= CIRCUIT_MEDALS[2]) game.honours.award("CIRCUIT_GOLD");
        post(card, total);
    }
    results(game, outcome, {
        circuit: score ? t("{what} met · +{n} pts · {total} total", { what: t(tier), n: points(score), total: points(total) }) : t("{what} missed · +0 pts · {n} total", { what: t(tier), n: points(total) }),
        onContinue: async () => {
            await game.ui.fadeOut();
            game.ui.show(null);
            game.endEvent();
            await game.setVenue("stadium");
            game.enterMenus();
            // A leg belongs to its starting day until the result is acknowledged.
            // The next pick must use today's route, even if midnight passed mid-race.
            if (!refreshDay(game, card)) {
                show(game, card);
                if (card.legs.length === LEGS) game.audio.circuitCue("final");
            }
            game.ui.fadeIn();
        },
    });
    game.audio.circuitCue(score ? "win" : "miss");
}

/** Today's score, and the week's, go up for the world to see: only what was made without help. */
function post(card: CircuitSave, total: number): void {
    const service = platform.services;
    if (!service || card.helped) return;
    void service.submit(dayBoard(card.day), total, packCard(card));
    void service.submit(weekBoard(card.week.id), weekScore(card.week.days), [...card.week.days]);
}

/** Personal score attack. Runs are independent of the Summer Games checkpoint. */
export function sunsetCircuit(game: Game): void {
    game.championship = null;
    game.party = false;
    const save = game.save.data;
    save.circuit = dailyCard(circuitDay(), save.circuit);
    show(game, save.circuit);
}

function refreshDay(game: Game, card: CircuitSave): boolean {
    if (card.day === circuitDay()) return false;
    sunsetCircuit(game);
    game.save.write();
    game.ui.toast(t("A new circuit has opened. Pick today's target."));
    return true;
}

/** Today in a few lines, for a friend. Medals for what was met, and nothing about who, where or how to buy it. */
export function shareText(card: Pick<CircuitSave, "day" | "legs" | "streak">): string {
    const { day, legs } = card;
    const medal: Record<Tier, string> = { Bronze: "🥉", Silver: "🥈", Gold: "🥇" };
    const date = new Date(day * 86_400_000).toLocaleDateString(region(), { day: "numeric", month: "long", timeZone: "UTC" });
    const lines = legs.map((l, i) => {
        const id = routeOf(day).events[i];
        return `${circuitPoints(day, i, l) ? medal[l.tier] : "▫️"} ${t(EVENT_INFOS[id].name)} ${l.mark === null ? t("no mark") : label(id, l.mark)}${l.boost ? " ×2" : ""}`;
    });
    const n = running(card.streak, day);
    return [
        `Podium Party: Summer Games`, // not to be translated
        t("Sunset Circuit, {date}", { date }),
        t("“{name}”", { name: ruleOf(day).name }),
        ...lines,
        t("{n} points", { n: points(circuitTotal({ day, legs })) }) + (n > 1 ? " · " + tn(n, "{n} day running", "{n} days running") : ""),
    ].join("\n");
}

const streakLine = (card: CircuitSave): string => {
    const n = running(card.streak, card.day);
    if (!n) return "";
    if (card.streak.last === card.day) return card.streak.spared ? t("One missed day has been let off") : t("Miss one day and we shall say nothing about it");
    return card.day - card.streak.last === 2 ? t("Yesterday is forgiven. Today keeps it going") : t("Today keeps it going");
};

/** Monday to Sunday, and what each of them came to. */
export function weekStrip(card: CircuitSave): HTMLElement {
    const today = weekday(card.day);
    const { days } = card.week;
    const best = [...days].sort((a, b) => b - a)[4];
    let five = 0;
    return h("ol", { class: "sc-week", "aria-label": t("This week") }, days.map((n, i) => {
        const counts = n > 0 && n >= best && five++ < 5;
        return h("li", { class: `${i === today ? "today" : i > today ? "ahead" : ""}${counts ? " counts" : ""}` }, h("small", {}, t(DAYS[i])), h("b", {}, n ? points(n) : i > today ? "" : "–"));
    }));
}

function show(game: Game, card: CircuitSave): void {
    const { day } = card;
    const { events, hours, wet } = routeOf(day);
    const rule = ruleOf(day);
    const index = card.legs.length;
    const done = index === events.length;
    const now = Math.min(index, LEGS - 1);
    const id = events[now];
    const total = circuitTotal(card);
    const doubleUsed = !!rule.noDouble || card.legs.some((l) => l.boost);
    const personal = game.save.pbs(1)[id];
    const date = new Date(day * 86_400_000).toLocaleDateString(region(), { day: "numeric", month: "short", timeZone: "UTC" });
    const exit = () => mainMenu(game);
    game.setAttractMode("events");
    game.mood.set(hours[now], 0.65);

    const schedule = h("ol", { class: "sc-route", "aria-label": t("Today’s stages") }, events.map((ev, i) => {
        const leg = card.legs[i];
        const made = leg && circuitPoints(day, i, leg);
        return h("li", { class: `sc-stage ${hours[i]}${wet[i] ? " wet" : ""}${i === index ? " current" : ""}`, "aria-current": i === index ? "step" : null },
            h("div", { class: "sc-stamp" }, pictogram(ev)),
            h("div", { class: "sc-info" },
                h("small", {}, icon(ICONS[hours[i]]), t(HOURS[hours[i]]), wet[i] ? icon(ICONS.rain) : null, wet[i] ? t("Rain") : null),
                h("strong", {}, t(EVENT_INFOS[ev].short)),
                leg ? h("span", {}, `${t(leg.tier)}${leg.boost ? " ×2" : ""} · ${leg.mark === null ? t("No mark") : label(ev, leg.mark)}`) : null
            ),
            leg ? h("b", { class: made ? "sc-made" : "sc-missed" }, `+${made}`) : i === index ? icon(ICONS.next) : (rule.worth?.[i] ?? 1) === 2 ? h("b", { class: "sc-worth" }, "×2") : null
        );
    }));

    const metric = (title: string, text: string) => h("div", {}, h("small", {}, title), h("b", {}, text));
    const days = running(card.streak, day);
    const score = h("div", { class: "sc-scores" },
        metric(t("Points"), points(total)), metric(t("Today’s best"), card.best === null ? "–" : points(card.best)), metric(t("Days running"), days ? String(days) : "–"));
    const today = h("div", { class: "sc-rule" }, icon(ICONS[rule.icon]), h("strong", {}, t(rule.name)), h("span", {}, t(rule.what)));
    const box = h("section", { class: "sc-picks" });
    let tier: Tier = tr("Silver");
    let boost = false;
    let busy = false;
    const share = done ? bar(t("Copy result"), () => {
        const text = shareText(card);
        void platform.copy(text).then((ok) => game.ui.toast(ok ? t("Copied. Paste it wherever your friends are.") : t("It would not go on the clipboard. Sorry."), 3000));
    }, { icon: ICONS.paper, slim: true }) : null;
    const start = bar(done ? t("Play again") : t("Start event"), () => {
        if (busy || refreshDay(game, card)) return;
        busy = true;
        if (done) {
            card.legs = [];
            card.helped = false;
            sunsetCircuit(game);
            game.save.write();
        } else {
            void play(game, card, tier, boost);
        }
    }, { icon: done ? ICONS.retry : ICONS.play, primary: true });

    if (done) {
        const award = TIERS.filter((_, i) => total >= CIRCUIT_MEDALS[i]).pop();
        const fresh = game.save.claim(1);
        box.classList.add("sc-finish");
        if (award) box.dataset.medal = award;
        box.append(
            h("div", { class: "sc-won" }, icon(!award ? ICONS.flag : ICONS.medal), h("div", {},
                h("h2", {}, !award ? t("Circuit complete") : t(TITLES[award])),
                h("b", {}, points(total), h("small", {}, ` / ${points(mostPoints(day))}`)))),
            h("p", {}, total === card.best ? t("Your best run today") : t("{n} points from today’s best", { n: points((card.best ?? 0) - total) })),
            weekStrip(card),
            h("p", { class: "sc-streak" }, days > 1 ? h("strong", {}, tn(days, "{n} day running", "{n} days running")) : null, days > 1 ? " · " : null, streakLine(card)),
            ...fresh.map(unlockRow)
        );
    } else {
        const choices = h("div", { class: "sc-options" });
        const mislaid = !!rule.noDouble;
        const bonus = h("button", {
            class: "sc-double", "data-nav": !doubleUsed, disabled: doubleUsed, "aria-label": t("Double points"),
            onclick: () => {
                boost = !boost;
                update();
            },
        }, h("strong", {}, "×2"), h("span", {}, mislaid ? t("Mislaid") : doubleUsed ? t("Double spent") : t("Double points")), h("b"));
        const output = h("div", { class: "sc-offer", "aria-live": "polite" });
        const buttons = TIERS.map((name) => {
            const button = h("button", {
                class: `sc-option ${name.toLowerCase()}`, "data-nav": true, "aria-label": `${t(name)} ${target(day, now, name)}`,
                onclick: () => {
                    tier = name;
                    update();
                },
            }, h("span", {}, icon(ICONS.medal), t(name)), h("strong", {}, target(day, now, name)), h("b"));
            choices.append(button);
            return button;
        });
        function update(sound = true): void {
            if (sound) game.audio.circuitCue("pick");
            buttons.forEach((el, i) => {
                el.setAttribute("aria-pressed", String(TIERS[i] === tier));
                el.lastElementChild!.textContent = `+${worth(day, now, TIERS[i], boost)}`;
            });
            bonus.setAttribute("aria-pressed", String(boost));
            bonus.lastElementChild!.textContent = mislaid ? "" : doubleUsed ? t("Used") : boost ? t("On") : t("Off");
            output.textContent = t("{target} for {n} pts, and up to 100 more for style. Miss for zero.", { target: target(day, now, tier), n: worth(day, now, tier, boost) });
        }
        update(false);
        box.append(
            h("small", {}, `${t(EVENT_INFOS[id].name)} · ${personal === undefined ? t("No personal best") : t("PB {mark}", { mark: label(id, personal) })}`),
            h("h2", {}, t("Pick your target")),
            choices, bonus, output,
            h("p", {}, days && !card.legs.length && card.best === null ? `${tn(days, "{n} day running", "{n} days running")}. ${streakLine(card)}.` : doubleUsed ? t("Complete all three events to record your score.") : t("One double per run. Spend it on your strongest event."))
        );
    }

    const root = h("div", { class: "sunset-circuit" },
        h("div", { class: "sc-ticket" },
            h("div", { class: "sc-head" },
                h("div", {}, h("small", {}, t("Daily challenge · {date} UTC", { date })), h("h1", {}, t("Sunset Circuit"))),
                score
            ),
            today,
            h("div", { class: "sc-stageboard" }, schedule, box),
            h("div", { class: "sc-footer" },
                bar(t("Back"), exit, { slim: true, icon: ICONS.back }),
                bar(t("Scores"), () => circuitBoards(game, card, () => show(game, card)), { slim: true, icon: ICONS.records }),
                share ?? h("div", { class: "sc-tiers" }, CIRCUIT_MEDALS.map((n, i) =>
                    h("span", { title: t(TIERS[i]), "aria-label": `${t(TIERS[i])} ${n}` }, icon(ICONS.medal), points(n)))),
                start
            )
        )
    );
    game.ui.show(root, { onBack: exit, focus: start });
}
