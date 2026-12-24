import type { Athlete } from "../characters/athlete";
import type { Scene } from "../engine/babylon";
import { MASCOTS, buildMascot } from "./halftime";

/** The hamper comes out: foam heads all round. What comes back takes them off again. */
export function fancyDress(scene: Scene, athletes: readonly Athlete[]): () => void {
    const worn = athletes.map((a, i) => {
        const head = buildMascot(scene, MASCOTS[i % MASCOTS.length], 0);
        a.attach(head.root, "head");
        a.tuckHair(true);
        return { a, head };
    });
    return () => {
        for (const { a, head } of worn) {
            head.dispose();
            a.tuckHair(false);
        }
    };
}
