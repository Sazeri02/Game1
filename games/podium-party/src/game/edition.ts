import { EVENT_INFOS, EVENT_ORDER, HALF_TIME } from "./types";

// What only the demo says. It has to be true of the full game on the day the demo goes out, so
// tests/demo.test.ts counts the events and reads the names.

/** The events that are not in the demo, in the order of the programme. */
export const REST = ["the hurdles", "the javelin", "the high jump", "the 50m freestyle", "the hammer", "the trampoline", "the clay shooting", "the pole vault", "the 10m platform", "the weightlifting", "the 4×100m relay"];

/** The form at the end, for whoever opens it. */
export const QUESTIONS: readonly (readonly [string, readonly string[]])[] = [
    ["How was it?", ["Loved it", "Good fun", "All right", "Not for me"]],
    ["Best bit?", [...EVENT_ORDER.map((id) => EVENT_INFOS[id].name), HALF_TIME.name, "The booth"]],
    ["Worst bit?", ["Hard to follow", "Too hard", "Too easy", "It ran badly", "Nothing"]],
];
/** Enough for a complaint and a kind word. */
export const MOST = 400;

/** The message, in full. */
export function letter(answers: readonly (string | null)[], more: string): string {
    const lines = QUESTIONS.map(([q], i) => (answers[i] ? `${q} ${answers[i]}` : "")).filter(Boolean);
    const said = more.trim().slice(0, MOST);
    return [`Podium Party demo ${__PP_VERSION__}`, ...lines, said ? `Anything else? ${said}` : ""].filter(Boolean).join("\n");
}
