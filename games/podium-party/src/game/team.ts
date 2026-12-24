import { shortName } from "./nations";
import type { Competitor, ResultRow } from "./types";
import { t } from "../text/t";

/** What to call one of a team in a list: rivals by initial, the people playing by the name they gave. */
export const callName = (c: Competitor): string => (c.isPlayer ? c.name : shortName(c.name));

/** "K. Arata & Player One"; three or more people from one living room are the sofa. */
export function teamName(team: readonly Competitor[]): string {
    if (team.length > 2 && team.filter((c) => c.isPlayer).length > 2) return t("The Sofa");
    return team.map(callName).join(" & ");
}

/** Everyone who shares a step: a team stands together, and anyone else has one to themselves. */
export function medallists(rows: readonly ResultRow[]): Competitor[][] {
    const steps: Competitor[][] = [];
    const seen = new Map<number, Competitor[]>();
    for (const r of rows) {
        if (!isFinite(r.value)) continue;
        const mine = r.team === undefined ? undefined : seen.get(r.team);
        if (mine) mine.push(r.competitor);
        else {
            if (steps.length === 3) continue;
            steps.push([r.competitor]);
            if (r.team !== undefined) seen.set(r.team, steps[steps.length - 1]);
        }
    }
    return steps;
}
