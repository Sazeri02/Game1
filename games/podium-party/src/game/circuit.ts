import type { Game } from "./game";
import { EVENT_INFOS, formatValue, type EventId } from "./types";
import { AWARDS, STAGES, TIERS, bankLeg, circuitDay, circuitPoints, circuitTotal, dailyCard, dailyEvents, targetMark, type CircuitSave, type Tier } from "./circuitRules";
import { bar, mainMenu, results, tallyMedals } from "../ui/screens";
import { icon, ICONS, pictogram } from "../ui/icons";
import { h } from "../ui/ui";
import "./circuit.css";

const periods = ["Day", "Sunset", "Night"];
const thresholds = [300, 700, 1200];

function label(id: EventId, value: number) {
    const info = EVENT_INFOS[id];
    return formatValue(info, value) + (info.unit === "time" ? " s" : "");
}

function target(id: EventId, tier: Tier) {
    return (EVENT_INFOS[id].better === "low" ? "≤ " : "≥ ") + label(id, targetMark(id, tier));
}

async function play(game: Game, card: CircuitSave, tier: Tier, boost: boolean): Promise<void> {
    const index = card.legs.length;
    const id = dailyEvents(card.day)[index];
    const player = game.playerCompetitor();
    player.circuitGoal = `${tier} · ${target(id, tier)}${boost ? " ×2" : ""}`;
    const field = [player, ...game.makeOpponents(7, card.day * 61 + index)];
    game.pruneAthletes(new Set(field.map((c) => c.id)));
    game.ui.show(null);
    const outcome = await game.runEvent(id, field, { time: STAGES[index], onQuit: () => sunsetCircuit(game), again: () => void play(game, card, tier, boost) });
    if (!outcome) return;
    const value = outcome.playerRow?.value ?? NaN;
    const leg = { tier, boost, mark: Number.isFinite(value) ? value : null };
    const score = circuitPoints(id, leg);
    const total = bankLeg(card, leg);
    // Bank the stage before showing Continue. A refresh on results must never
    // count it twice, allow a missed double back, or erase a championship.
    tallyMedals(game, outcome);
    game.save.write();
    if (card.legs.length === 3) game.honours.award("CIRCUIT_DONE");
    if (card.legs.length === 3 && total >= thresholds[2]) game.honours.award("CIRCUIT_GOLD");
    results(game, outcome, {
        circuit: `${tier} ${score ? "met" : "missed"} · +${score} pts · ${total} total`,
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
                if (card.legs.length === 3) game.audio.circuitCue("final");
            }
            game.ui.fadeIn();
        },
    });
    game.audio.circuitCue(score ? "win" : "miss");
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
    game.ui.toast("A new circuit has opened. Pick today's target.");
    return true;
}

function show(game: Game, card: CircuitSave): void {
    const events = dailyEvents(card.day);
    const index = card.legs.length;
    const done = index === events.length;
    const id = events[Math.min(index, 2)];
    const total = circuitTotal(card);
    const doubleUsed = card.legs.some((l) => l.boost);
    const personal = game.save.pbs(1)[id];
    const date = new Date(card.day * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    const exit = () => mainMenu(game);
    game.setAttractMode("events");
    game.mood.set(STAGES[Math.min(index, 2)], 0.65);

    const schedule = h("ol", { class: "sc-route", "aria-label": "Today's stages" }, events.map((ev, i) => {
        const leg = card.legs[i];
        const points = leg && circuitPoints(ev, leg);
        return h("li", { class: `sc-stage ${STAGES[i]}${i === index ? " current" : ""}`, "aria-current": i === index ? "step" : null },
            h("div", { class: "sc-stamp" }, pictogram(ev)),
            h("div", { class: "sc-info" },
                h("small", {}, icon(ICONS[STAGES[i]]), `0${i + 1} · ${periods[i]}`),
                h("strong", {}, EVENT_INFOS[ev].short),
                leg ? h("span", {}, `${leg.tier}${leg.boost ? " ×2" : ""} · ${leg.mark === null ? "No mark" : label(ev, leg.mark)}`) : null
            ),
            leg ? h("b", { class: points ? "sc-made" : "sc-missed" }, `+${points}`) : i === index ? icon(ICONS.next) : null
        );
    }));

    const metric = (title: string, text: string) => h("div", {}, h("small", {}, title), h("b", {}, text));
    const score = h("div", { class: "sc-scores" },
        metric("Points", String(total)), metric("Today’s best", String(card.best ?? "–")), metric("All time", String(card.completed ? card.record : "–")));
    const box = h("section", { class: "sc-picks" });
    let tier: Tier = "Silver";
    let boost = false;
    let busy = false;
    const start = bar(done ? "Play again" : "Start event", () => {
        if (busy || refreshDay(game, card)) return;
        busy = true;
        if (done) {
            card.legs = [];
            sunsetCircuit(game);
            game.save.write();
        } else {
            void play(game, card, tier, boost);
        }
    }, { icon: done ? ICONS.retry : ICONS.play, primary: true });

    if (done) {
        const award = TIERS.filter((_, i) => total >= thresholds[i]).pop();
        box.classList.add("sc-finish");
        if (award) box.dataset.medal = award;
        box.append(
            icon(!award ? ICONS.flag : ICONS.medal),
            h("h2", {}, !award ? "Circuit complete" : `${award} circuit`),
            h("b", {}, `${total} / 2000`),
            h("p", {}, total === card.best ? "Your best run today" : `${(card.best ?? 0) - total} points from today’s best`),
            h("small", {}, `${card.completed} completed · New route at 00:00 UTC`)
        );
    } else {
        const choices = h("div", { class: "sc-options" });
        const bonus = h("button", {
            class: "sc-double", "data-nav": !doubleUsed, disabled: doubleUsed, "aria-label": "Double points",
            onclick: () => {
                boost = !boost;
                update();
            },
        }, h("strong", {}, "×2"), h("span", {}, doubleUsed ? "Double spent" : "Double points"), h("b"));
        const output = h("div", { class: "sc-offer", "aria-live": "polite" });
        const buttons = TIERS.map((name) => {
            const button = h("button", {
                class: `sc-option ${name.toLowerCase()}`, "data-nav": true, "aria-label": `${name} ${target(id, name)}`,
                onclick: () => {
                    tier = name;
                    update();
                },
            }, h("span", {}, icon(ICONS.medal), name), h("strong", {}, target(id, name)), h("b"));
            choices.append(button);
            return button;
        });
        function update(sound = true): void {
            if (sound) game.audio.circuitCue("pick");
            buttons.forEach((el, i) => {
                el.setAttribute("aria-pressed", String(TIERS[i] === tier));
                el.lastElementChild!.textContent = `+${AWARDS[TIERS[i]] * (boost ? 2 : 1)}`;
            });
            bonus.setAttribute("aria-pressed", String(boost));
            bonus.lastElementChild!.textContent = doubleUsed ? "Used" : boost ? "On" : "Off";
            output.textContent = `Hit ${target(id, tier)} for ${AWARDS[tier] * (boost ? 2 : 1)} pts. Miss for zero.`;
        }
        update(false);
        box.append(
            h("small", {}, `${EVENT_INFOS[id].name} · ${personal === undefined ? "No personal best" : "PB " + label(id, personal)}`),
            h("h2", {}, "Pick your target"),
            choices, bonus, output,
            h("p", {}, doubleUsed ? "Complete all three events to record your score." : "One double per run. Spend it on your strongest event.")
        );
    }

    const root = h("div", { class: "sunset-circuit" },
        h("div", { class: "sc-ticket" },
            h("div", { class: "sc-head" },
                h("div", {}, h("small", {}, `Daily challenge · ${date} UTC`), h("h1", {}, "Sunset Circuit")),
                score
            ),
            h("div", { class: "sc-stageboard" }, schedule, box),
            h("div", { class: "sc-footer" },
                bar("Back", exit, { slim: true, icon: ICONS.back }),
                h("div", { class: "sc-tiers" }, thresholds.map((n, i) =>
                    h("span", { title: TIERS[i], "aria-label": `${TIERS[i]} ${n}` }, icon(ICONS.medal), String(n)))),
                start
            )
        )
    );
    game.ui.show(root, { onBack: exit, focus: start });
}
