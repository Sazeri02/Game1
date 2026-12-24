import { query } from "../debug";
import { chance } from "../core/chance";

/**
 * How steady the test bot's hands are. By itself it is somebody very good; `?slop=45` gives it the
 * timing of a person (a spread of 45 ms), 20 of somebody practised, 90 of somebody on their first
 * evening. For measuring what people of different strengths can reach, which is what the daily's
 * targets, the unlocks and the difficulty settings are set by.
 */
export const hands = { slop: __PP_DEBUG__ ? (Number(query("slop")) || 0) / 1000 : 0, /** how fast the game is running: a person errs in real time, so slow motion helps them */ rate: 1 };

/** Mostly near nothing, sometimes not: a bell curve with a spread of one. */
const bell = () => (chance() + chance() + chance() + chance() - 2) * 1.732;

const slips = new Map<string, number>();

/** (now and then it is simply not paying attention) */
const draw = () => bell() * (chance() < 0.04 ? 3 : 1);

/** How late (s; early, if negative) a press is this time. */
export function slip(scale = 1): number {
    return __PP_DEBUG__ && hands.slop ? draw() * hands.slop * scale * hands.rate : 0;
}

/** The same, made up once for each decision: it is asked about on every tick until it is acted on. */
export function slipAt(key: string, scale = 1, rate = hands.rate): number {
    if (!__PP_DEBUG__ || !hands.slop) return 0;
    let e = slips.get(key);
    if (e === undefined) slips.set(key, (e = draw()));
    return e * hands.slop * scale * rate;
}
export const freshHands = (): void => slips.clear();
