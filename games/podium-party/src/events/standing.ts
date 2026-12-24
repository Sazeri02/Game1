/** Where a mark puts someone, given what everybody has done so far. Marks nobody has yet are NaN. */
export type Standing =
    /** better than the game record and than anything set today */
    | "record"
    /** first in the event, from behind or from nothing */
    | "leads"
    /** already leading, and further ahead now */
    | "extends"
    /** a better mark than their last, without the lead */
    | "improves"
    /** already leading, with something better than this */
    | "stays"
    | "behind";

const best = (...marks: number[]) => Math.max(-Infinity, ...marks.filter((m) => isFinite(m)));

/**
 * `mine` is their own best before this one, `others` the best of the rest, `record` what the save
 * holds, which is only updated when the event ends.
 */
export function standingOf(v: number, { mine, others, record = NaN }: { mine: number; others: number; record?: number }): Standing {
    const own = best(mine);
    const rest = best(others);
    if (isFinite(record) && v > best(record, own, rest)) return "record";
    if (own > rest) return v > own ? "extends" : "stays";
    if (v > rest) return "leads";
    return v > own ? "improves" : "behind";
}

/** The rivals' unseen attempts worth a cutaway: anyone's foul, but only the lead that lasted. */
export function worthShowing<T extends { why: "bust" | "lead"; rival: boolean }>(list: readonly T[], max = 2): T[] {
    const leads = list.filter((x) => x.why === "lead");
    return list
        .filter((x) => x.why === "bust" || x === leads[leads.length - 1])
        .sort((a, b) => Number(b.rival) - Number(a.rival))
        .slice(0, max);
}
