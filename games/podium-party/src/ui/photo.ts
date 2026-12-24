import type { Game } from "../game/game";

/** A press photograph: the next picture to be drawn, on paper of its own. */
export function snap(game: Game, w = 640, hgt = 400): Promise<HTMLCanvasElement | null> {
    return new Promise((done) => {
        const from = game.renderer.engine.getRenderingCanvas()!;
        const seen = game.scene.onAfterRenderObservable.addOnce(() => {
            clearTimeout(late);
            const to = document.createElement("canvas");
            to.width = w;
            to.height = hgt;
            // the middle of it, filling the frame
            const k = Math.max(w / from.width, hgt / from.height);
            to.getContext("2d")!.drawImage(from, (w - from.width * k) / 2, (hgt - from.height * k) / 2, from.width * k, from.height * k);
            done(to);
        });
        const late = setTimeout(() => (game.scene.onAfterRenderObservable.remove(seen), done(null)), 3000);
    });
}
