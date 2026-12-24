// The game's own athletes, posed and drawn by the game, cut out with clean edges: the same picture is taken
// on white and on black, and what differs is what can be seen through.
import { launch, gameURL } from "./harness.mjs";

/**
 * `groups`: { name: { size: [w, h], camera: { from, at, fov }, cast: [{ who, clip, phase, params, face, at, turn, tumble }] } }.
 * Gives back { name: { w, h, url } }, each trimmed to the figures. `who` is a rival's id, or "you". Needs a test build being served.
 */
export async function cutouts(groups, { scale = 2 } = {}) {
    const browser = await launch(["--force-color-profile=srgb"]);
    const out = {};
    for (const [name, group] of Object.entries(groups)) {
        const context = await browser.newContext({ viewport: { width: group.size[0], height: group.size[1] }, deviceScaleFactor: scale });
        const page = await context.newPage();
        page.setDefaultTimeout(300_000);
        await page.goto(`${gameURL}/?manual=1`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => window.__game && !document.getElementById("loading"));
        await page.evaluate(async (group) => {
            const g = window.__game;
            g.machine.use("ultra");
            Object.assign(g.machine.data, { lens: false, resolution: 1 });
            g.applyMachine();
            g.setAttractMode("events");
            document.getElementById("ui").style.visibility = "hidden";
            await g.advance(0.1, 1 / 30, false);
            const V = g.cam.position.constructor;
            const cast = group.cast.map((c, i) => {
                const who = c.who === "you" ? g.playerCompetitor() : window.__cast(c.who);
                const a = g.athleteFor({ ...who, id: `cut-${i}` });
                a.setVisible(true);
                a.setSeat(0);
                a.setBib(null);
                a.teleport(new V(...c.at), ((c.turn ?? 0) * Math.PI) / 180);
                a.play(c.clip, { fade: 0 });
                return { a, c };
            });
            const { from, at, fov } = group.camera;
            g.cam.override = () => ({ position: new V(...from), target: new V(...at), fov });
            const hold = () => {
                for (const { a, c } of cast) {
                    a.setExpression(c.face ?? "happy");
                    Object.assign(a.anim.params, c.params ?? {});
                    if (c.phase !== undefined) a.anim.params.phase = c.phase;
                    if (c.tumble !== undefined) a.tumble = (c.tumble * Math.PI) / 180;
                }
            };
            for (let i = 0; i < (group.frames ?? 40); i++) {
                hold();
                await g.advance(1 / 30, 1 / 30, false, true);
            }
            const mine = new Set(cast.map(({ a }) => a.root));
            for (const m of g.scene.meshes) {
                let n = m;
                while (n && !mine.has(n)) n = n.parent;
                if (!n) m.isVisible = false;
            }
            g.scene.fogMode = 0;
        }, group);
        const on = async (white) => {
            await page.evaluate(async (white) => {
                const g = window.__game;
                g.scene.clearColor.set(+white, +white, +white, 1);
                for (let i = 0; i < 3; i++) g.scene.render();
                await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
                g.scene.render();
            }, white);
            return (await page.screenshot({ type: "png", scale: "device" })).toString("base64");
        };
        const [w, b] = [await on(true), await on(false)];
        out[name] = await page.evaluate(
            async ([w, b]) => {
                const load = async (d) => createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob());
                const [W, B] = [await load(w), await load(b)];
                const c = new OffscreenCanvas(W.width, W.height);
                const x = c.getContext("2d", { willReadFrequently: true });
                const read = (i) => (x.drawImage(i, 0, 0), x.getImageData(0, 0, c.width, c.height));
                const [p, q] = [read(W), read(B)];
                // what plain white and plain black come out as, once the print has been through them
                const [hi, lo] = [p, q].map((d) => [0, 1, 2].map((k) => d.data[k]));
                for (let i = 0; i < p.data.length; i += 4) {
                    let seen = 0;
                    for (let k = 0; k < 3; k++) seen += (p.data[i + k] - q.data[i + k]) / Math.max(1, hi[k] - lo[k]);
                    let a = 1 - seen / 3;
                    a = a < 0.04 ? 0 : a > 0.97 ? 1 : a;
                    for (let k = 0; k < 3; k++) q.data[i + k] = a ? Math.min(255, Math.max(0, (q.data[i + k] - lo[k] * (1 - a)) / a)) : 0;
                    q.data[i + 3] = a * 255;
                }
                // cut close
                let [l, t, r, m] = [c.width, c.height, 0, 0];
                for (let j = 0; j < c.height; j++)
                    for (let i = 0; i < c.width; i++)
                        if (q.data[(j * c.width + i) * 4 + 3] > 20) ((l = Math.min(l, i)), (r = Math.max(r, i)), (t = Math.min(t, j)), (m = Math.max(m, j)));
                const [wide, high] = [r - l + 1, m - t + 1];
                const small = new OffscreenCanvas(wide, high);
                small.getContext("2d").putImageData(q, -l, -t);
                const blob = await small.convertToBlob({ type: "image/png" });
                const bytes = new Uint8Array(await blob.arrayBuffer());
                let s = "";
                for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384));
                return { w: wide, h: high, url: `data:image/png;base64,${btoa(s)}` };
            },
            [w, b]
        );
        await context.close();
    }
    await browser.close();
    return out;
}
