import { EVENT_ORDER, type EventId } from "./types";

/** The pole vault joins the rotation on this day; cards from before it keep the events they were played on. */
export const VAULT_DAY = 20_809;

/** Three different disciplines every UTC day. Every block of twenty days covers all 5 × 2 × 2
 * line-ups (sixteen before the vault came in). The score depends on the player's mark alone. */
export function dailyEvents(day: number): EventId[] {
    // (the demo has three, in a different order every day of the week but one)
    if (__PP_DEMO__) {
        const [a, b, c] = EVENT_ORDER.slice(day % 3).concat(EVENT_ORDER.slice(0, day % 3));
        return day % 2 ? [a, b, c] : [b, a, c];
    }
    const field: EventId[] = ["longJump", "hammer", "javelin", "archery"];
    if (day >= VAULT_DAY) field.push("poleVault");
    const slot = day % field.length;
    const rotation = Math.floor(day / field.length);
    return [field[slot], (slot + rotation) % 2 ? "dive" : "swim", (slot + Math.floor(rotation / 2)) % 2 ? "sprint" : "hurdles"];
}

export const circuitDay = () => Math.floor(Date.now() / 86_400_000);
export const STAGES = ["day", "dusk", "night"] as const;
export const TIERS = ["Bronze", "Silver", "Gold"] as const;
export type Tier = (typeof TIERS)[number];
export const AWARDS: Record<Tier, number> = { Bronze: 100, Silver: 250, Gold: 500 };

// Fixed targets keep yesterday's PB, unlocked difficulties and rival draws
// from changing the contract after it has been picked.
const GOALS: Record<EventId, [number, number, number]> = {
    sprint: [14.5, 11.8, 10.2],
    hurdles: [19.5, 15.9, 13.6],
    longJump: [5.5, 7.25, 8.4],
    javelin: [50, 72, 88],
    hammer: [55, 74, 85],
    poleVault: [5, 5.6, 6.1],
    swim: [29, 23, 21],
    dive: [120, 195, 245],
    archery: [32, 46, 55],
    relay: [46, 40.5, 38],
};

export interface CircuitLeg {
    tier: Tier;
    boost: boolean;
    mark: number | null;
}

export interface CircuitSave {
    day: number;
    legs: CircuitLeg[];
    best: number | null;
    record: number;
    completed: number;
}

export function dailyCard(day: number, last?: CircuitSave): CircuitSave {
    const count = (x?: number | null) => x && Number.isSafeInteger(x) && x > 0 ? x : 0;
    const card: CircuitSave = { day, legs: [], best: null, record: count(last?.record), completed: count(last?.completed) };
    if (last?.day !== day) return card;
    if (last.best != null) card.best = count(last.best);
    if (!Array.isArray(last.legs) || last.legs.length > 3) return card;
    const valid = last.legs.every((leg) => leg && TIERS.includes(leg.tier) && typeof leg.boost === "boolean" &&
        (leg.mark === null || Number.isFinite(leg.mark)));
    if (valid && last.legs.filter((leg) => leg.boost).length <= 1) card.legs = [...last.legs];
    return card;
}

export const targetMark = (id: EventId, tier: Tier) => GOALS[id][TIERS.indexOf(tier)];

export function circuitPoints(id: EventId, leg: CircuitLeg): number {
    if (leg.mark == null || !Number.isFinite(leg.mark)) return 0;
    const target = targetMark(id, leg.tier);
    // Judge the printed time/mark. A time showing 10.20 must qualify for ≤ 10.20.
    const value = Number(leg.mark.toFixed(2));
    const timed = id === "sprint" || id === "hurdles" || id === "swim" || id === "relay";
    const made = timed ? value <= target : value >= target;
    return made ? AWARDS[leg.tier] * (leg.boost ? 2 : 1) : 0;
}

export function circuitTotal(card: CircuitSave): number {
    const events = dailyEvents(card.day);
    return card.legs.reduce((sum, leg, i) => sum + circuitPoints(events[i], leg), 0);
}

/** Only a completed result spends the double. Quitting, practice and reloads cost nothing. */
export function bankLeg(card: CircuitSave, leg: CircuitLeg): number {
    if (card.legs.length === 3 || (leg.boost && card.legs.some((l) => l.boost))) throw new Error("Invalid circuit entry");
    card.legs.push(leg);
    const total = circuitTotal(card);
    if (card.legs.length === 3) {
        card.best = Math.max(total, card.best ?? 0);
        card.record = Math.max(total, card.record);
        card.completed++;
    }
    return total;
}
