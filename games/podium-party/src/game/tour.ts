import type { Game } from "./game";
import { flagDataUrl, nationByCode } from "./nations";
import { pickRivals, rivalCompetitor, RIVALS, type Rival } from "./rivals";
import { EVENT_INFOS, EVENT_ORDER, isBetter, type Difficulty, type EventId, type EventOutcome } from "./types";
import { mainMenu, results, tallyMedals, difficultyGroup, bar } from "../ui/screens";
import { icon, ICONS, pictogram } from "../ui/icons";
import { h } from "../ui/ui";
import "./tour.css";
import { t } from "../text/t";

// The rival gets their two strongest events. The player can counterpick the middle leg.
// EVENT_ORDER breaks ties, so each rival always has the same itinerary.
function specialties(rival: Rival): EventId[] {
    return [...EVENT_ORDER].sort((a, b) => (rival.aptitude[b] ?? 0) - (rival.aptitude[a] ?? 0));
}

type Point = "You" | "Rival" | "Draw";
type Series = { events: EventId[]; points: Point[] };

// (names of results in the code, not words on the screen: from here on, not to be translated)
export function tourPoint(outcome: EventOutcome): Point {
    const info = EVENT_INFOS[outcome.eventId];
    const rival = outcome.rows.find((r) => r.competitor.tourOpponent);
    const us = outcome.playerRow?.value ?? NaN;
    const them = rival?.value ?? NaN;
    if (isBetter(info, us, them)) return "You";
    if (isBetter(info, them, us)) return "Rival";
    // level marks: the vault still splits them on countback
    const gap = isFinite(us) && isFinite(them) ? (outcome.playerRow?.rank ?? 0) - (rival?.rank ?? 0) : 0;
    return gap < 0 ? "You" : gap > 0 ? "Rival" : "Draw";
}
// to here

function scoreOf(series: Series) {
    const won = series.points.filter((p) => p === "You").length;
    const lost = series.points.filter((p) => p === "Rival").length;
    return { won, lost, done: won === 2 || lost === 2 || series.points.length === 3 };
}

function stamp(game: Game, rival: Rival): void {
    const levels: Difficulty[] = ["easy", "normal", "hard", "legend"];
    const { tour, settings } = game.save.data;
    if (levels.indexOf(settings.difficulty) > levels.indexOf(tour[rival.id])) {
        tour[rival.id] = settings.difficulty;
        game.save.write();
    }
}

async function playLeg(game: Game, index: number, series: Series): Promise<void> {
    const rv = RIVALS[index];
    const player = game.playerCompetitor();
    const field = [player, ...[rv, ...pickRivals(6, index + 1976, [rv.nation, player.nation.code])].map((r) => rivalCompetitor(r, game.save.data.settings.difficulty))];
    field[1].tourOpponent = true;
    game.pruneAthletes(new Set(field.map((c) => c.id)));
    game.ui.show(null);
    // a decider is always run late and in the rain: that is how anyone remembers them
    const decider = series.points.length === 2;
    const outcome = await game.runEvent(series.events[series.points.length], field, {
        time: decider ? "night" : undefined,
        rain: decider || undefined,
        onQuit: () => rivalTour(game, index),
        // a breakdown is not a walkover: the series stands, with this leg still to play
        onBroken: () => rivalTour(game, index, series),
    });
    if (!outcome) return;
    tallyMedals(game, outcome);
    series.points.push(tourPoint(outcome));
    const { won, lost } = scoreOf(series);
    if (won === 2) {
        stamp(game, rv);
        game.honours.award("TOUR_WIN");
    }
    results(game, outcome, {
        tourScore: t("You {won} – {lost} {name}", { won, lost, name: rv.name }),
        onContinue: async () => {
            await game.ui.fadeOut();
            game.ui.show(null);
            game.endEvent();
            await game.setVenue("stadium");
            game.enterMenus();
            rivalTour(game, index, series);
            game.ui.fadeIn();
        },
    });
}

/** A single-player cup against one particular rival, within a normal eight-person final. */
export function rivalTour(game: Game, index = 0, progress?: Series): void {
    game.championship = null;
    game.party = false;
    const rv = RIVALS[index];
    const rival = rivalCompetitor(rv, game.save.data.settings.difficulty);
    game.showRival(rival);
    const [first, last] = specialties(rv);
    const options = EVENT_ORDER.filter((id) => id !== first && id !== last);
    const series = progress ?? { events: [first, options[0], last], points: [] };
    const n = series.points.length;
    const { won, lost, done } = scoreOf(series);
    const exit = () => mainMenu(game);
    const { tour } = game.save.data;
    const count = RIVALS.filter((r) => tour[r.id]).length;
    const score = won === 2 ? t("Tour win") : lost === 2 ? t("Rival wins") : done ? t("No stamp") : t("You vs rival");

    const leg = (id: EventId, i: number) => {
        const info = EVENT_INFOS[id];
        const label = series.points[i] ?? (i === 1 ? t("Your pick") : i === 0 ? t("Opening") : t("Decider"));
        return h("div", { class: "tour-leg" + (!done && i === n ? " up" : "") },
            h("small", {}, label), pictogram(id), h("strong", {}, info.short));
    };
    const legs = h("div", { class: "tour-legs" }, series.events.map(leg));
    // Changing the pick never rebuilds the roster or restarts the portrait animation.
    const pick = h("button", {
        class: "tour-pick", "data-nav": true, "aria-label": t("Switch your event"),
        onclick: () => {
            const id = options[(options.indexOf(series.events[1]) + 1) % options.length];
            series.events[1] = id;
            pick.replaceChildren(leg(id, 1), icon(ICONS.retry));
        },
    }, leg(series.events[1], 1), icon(ICONS.retry));
    if (!n) legs.children[1].replaceWith(pick);

    const flags = n ? null : h("div", { class: "tour-flags" }, RIVALS.map((r, i) => {
        const button = h("button", {
            "aria-label": r.name, title: r.name, "aria-pressed": String(i === index), "data-nav": true,
            onclick: () => rivalTour(game, i),
        }, h("img", { src: flagDataUrl(nationByCode(r.nation)), alt: "" }), tour[r.id] ? icon(ICONS.star) : null);
        return button;
    }));
    let starting = false;
    const play = bar(done ? t("Choose rival") : n ? t("Play {name}", { name: EVENT_INFOS[series.events[n]].short }) : t("Challenge"), () => {
        if (starting) return;
        starting = true;
        if (done) rivalTour(game, index);
        else void playLeg(game, index, series);
    }, { icon: ICONS.next, primary: true });
    const card = h("div", { class: "tour-card" },
        h("div", { class: "tour-mast" }, h("strong", {}, t("Rival tour")), h("span", {}, icon(ICONS.star), `${count} / ${RIVALS.length}`)),
        h("div", { class: "tour-body" },
            h("div", { class: "tour-id" },
                h("img", { src: flagDataUrl(rival.nation), alt: rival.nation.name }),
                rv.nickname,
                tour[rv.id] ? h("span", { class: "tour-stamp" }, icon(ICONS.star), tour[rv.id]) : null),
            h("h1", {}, rv.name),
            h("p", {}, rv.persona),
            !n ? flags : h("div", { class: "tour-score" }, score, " ", h("b", {}, `${won} – ${lost}`)),
            legs,
            h("p", { class: "tour-hint" }, !n ? t("Pick the middle event. Finish ahead of your rival twice to earn a stamp.") :
                done ? (won === 2 ? t("Stamp earned on {difficulty}!", { difficulty: game.save.data.settings.difficulty }) : t("Try another matchup or change your pick.")) :
                n === 2 ? t("All square: the decider is under the lights, whatever the weather.") : t("First to two wins. A tie scores no point. Leaving ends this series.")),
            !n ? difficultyGroup(game) : null,
            h("div", { class: "tour-actions" }, bar(t("Back"), exit, { icon: ICONS.back, slim: true }), play)
        )
    );
    game.ui.show(h("div", { class: "tour" }, card), { focus: play, onBack: exit });
}
