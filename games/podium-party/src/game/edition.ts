import { EVENT_INFOS, EVENT_ORDER, HALF_TIME } from "./types";
import { tr } from "../text/t";

// What only the demo says. It has to be true of the full game on the day the demo goes out, so
// tests/demo.test.ts counts the events and reads the names.

/** The events that are not in the demo, in the order of the programme. */
export const REST = [tr("the hurdles"), tr("the javelin"), tr("the high jump"), tr("the 50m freestyle"), tr("the hammer"), tr("the trampoline"), tr("the clay shooting"), tr("the pole vault"), tr("the 10m platform"), tr("the weightlifting"), tr("the 4×100m relay")];

/** The form at the end, for whoever opens it. */
export const QUESTIONS: readonly (readonly [string, readonly string[]])[] = [
    [tr("How was it?"), [tr("Loved it"), tr("Good fun"), tr("All right"), tr("Not for me")]],
    [tr("Best bit?"), [...EVENT_ORDER.map((id) => EVENT_INFOS[id].name), HALF_TIME.name, tr("The booth")]],
    [tr("Worst bit?"), [tr("Hard to follow"), tr("Too hard"), tr("Too easy"), tr("It ran badly"), tr("Nothing")]],
];
/** Enough for a complaint and a kind word. */
export const MOST = 400;

/** The message, in full. */
export function letter(answers: readonly (string | null)[], more: string): string {
    const lines = QUESTIONS.map(([q], i) => (answers[i] ? `${q} ${answers[i]}` : "")).filter(Boolean);
    const said = more.trim().slice(0, MOST);
    // (what arrives is read by whoever made the game, so it is not to be translated)
    return [`Podium Party demo ${__PP_VERSION__}`, ...lines, said ? `Anything else? ${said}` : ""].filter(Boolean).join("\n");
}
