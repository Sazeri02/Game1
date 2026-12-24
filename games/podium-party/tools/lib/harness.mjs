// Shared plumbing for the browser harnesses: open the test build, step it, press things, keep score.
import { gameURL, launch } from "../browser.mjs";

export { gameURL, launch };

/** Opens the game and waits for the title. `query` is the test build's flags. */
export async function open({ query = "manual=1&bot=1&quality=low", viewport = { width: 1280, height: 720 }, init, save, browser: shared, context: options = {}, args = [], url = gameURL } = {}) {
    const browser = shared ?? (await launch(args));
    const context = await browser.newContext({ viewport, ...options });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (init) await page.addInitScript(init);
    if (save !== undefined) await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem(k, v); } }, ["podium-party-save-v1", typeof save === "string" ? save : JSON.stringify(save)]);
    const boot = async (q = query) => {
        await page.goto(`${url}/?${q}`, { waitUntil: "domcontentloaded", timeout: 120000 });
        await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
        await page.evaluate(() => window.__game.audio.unlock());
    };
    await boot();
    const drive = driver(page);
    return { browser, context, page, errors, boot, ...drive };
}

/** The ways to work a page that is already open: step the game, read the screen, press a button. */
export function driver(page) {
    const step = (s, render = false) => page.evaluate(([s, r]) => window.__game.advance(s, 1 / 30, r), [s, render]);
    /** What the active screen (or the overlay above it) says. */
    const text = () => page.evaluate(() => {
        const all = [...document.querySelectorAll("#ui > .screen:not(.leaving)")];
        return (all.pop()?.innerText ?? "").replace(/\s+/g, " ").trim();
    });
    const labels = () => page.evaluate(() => [...document.querySelectorAll("#ui > .screen:not(.leaving) button, #ui > .screen:not(.leaving) [data-nav]")].map((b) => (b.getAttribute("aria-label") ?? b.textContent).trim()));
    /** Clicks the newest button whose label matches, waiting up to `tries` steps for it. */
    const press = async (re, tries = 40) => {
        for (let i = 0; i < tries; i++) {
            const hit = await page.evaluate(([src, flags]) => {
                const re = new RegExp(src, flags);
                const english = (said) => (window.__english && document.documentElement.dataset.language !== "en" ? [].concat(window.__english(said)) : [said]);
                /** Everything it could be saying in English, as one sentence or as the bits it is printed in. */
                const says = (b) => {
                    const whole = b.getAttribute("aria-label") ?? b.textContent;
                    const bits = [...b.childNodes].map((n) => n.textContent.trim()).filter(Boolean).reduce((all, bit) => all.flatMap((a) => english(bit).map((e) => `${a} ${e}`.trim())).slice(0, 64), [""]);
                    return [whole, b.textContent, ...english(whole), ...bits].map((s) => s.replace(/\s+/g, " ").trim());
                };
                const b = [...document.querySelectorAll("#ui > .screen:not(.leaving) button, #ui > .screen:not(.leaving) [data-nav], .intro-card button")].filter((b) => says(b).some((s) => re.test(s))).pop();
                b?.click();
                return !!b;
            }, [re.source, re.flags]);
            await step(0.4);
            if (hit) return true;
        }
        return false;
    };
    const until = async (fn, { seconds = 60, each = 0.25, arg } = {}) => {
        for (let t = 0; t < seconds; t += each) {
            if (await page.evaluate(fn, arg)) return true;
            await step(each);
        }
        return false;
    };
    return { step, text, labels, press, until };
}

/** Counts and prints checks; `done` ends the process with the right exit code. */
export function scorer() {
    let failures = 0;
    let passed = 0;
    return {
        check(ok, what) {
            console.log(`${ok ? "  ok  " : "  FAIL"} ${what}`);
            if (ok) passed++;
            else failures++;
            return !!ok;
        },
        get failures() {
            return failures;
        },
        async done(browser) {
            console.log(failures ? `${failures} FAILED, ${passed} passed` : `all ${passed} passed`);
            await browser?.close();
            process.exit(failures ? 1 : 0);
        },
    };
}

/** An init script that puts simulated pads in front of the game: `window.__pads.press(0, "A")`. */
export function fakePads() {
    const NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "SELECT", "START", "LS", "RS", "UP", "DOWN", "LEFT", "RIGHT", "HOME"];
    const pads = [null, null, null, null];
    const make = (index, id) => ({ index, id, connected: true, mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0], buttons: NAMES.map(() => ({ pressed: false, touched: false, value: 0 })), rumbles: [], vibrationActuator: { playEffect(type, o) { pads[index]?.rumbles.push({ type, ...o }); return Promise.resolve("complete"); }, reset: () => Promise.resolve("complete") } });
    navigator.getGamepads = () => pads;
    window.__pads = {
        plug(i, id = "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)") {
            pads[i] = make(i, id);
            const e = new Event("gamepadconnected");
            e.gamepad = pads[i];
            window.dispatchEvent(e);
        },
        unplug(i) {
            const gp = pads[i];
            pads[i] = null;
            if (gp) gp.connected = false;
            const e = new Event("gamepaddisconnected");
            e.gamepad = gp;
            window.dispatchEvent(e);
        },
        set(i, name, down) {
            const b = pads[i].buttons[NAMES.indexOf(name)];
            b.pressed = down;
            b.value = down ? 1 : 0;
        },
        axis(i, n, v) {
            pads[i].axes[n] = v;
        },
        rumbles: (i) => pads[i]?.rumbles ?? [],
    };
}

/**
 * The directions that take the focus from where it is to a control whose label matches: worked out by
 * trying every move the game itself would make. Null if it cannot be reached.
 */
const route = (page, re) => page.evaluate(([src, flags]) => {
    const ui = window.__game.ui;
    const want = new RegExp(src, flags);
    const says = (e) => want.test((e.getAttribute("aria-label") ?? e.textContent).trim());
    const start = ui.focused;
    const scrolls = [...document.querySelectorAll("#ui *")].map((e) => [e, e.scrollTop]).filter(([e]) => e.scrollHeight > e.clientHeight);
    const from = new Map([[start, []]]);
    const queue = [start];
    let found = null;
    while (queue.length && !found) {
        const at = queue.shift();
        if (at && says(at)) found = from.get(at);
        else for (const [name, dx, dy] of [["DOWN", 0, 1], ["UP", 0, -1], ["RIGHT", 1, 0], ["LEFT", -1, 0]]) {
            // left and right work a slider; they do not leave it
            if (dx && at?.querySelector?.("input[type=range]")) continue;
            ui.setFocus(at, true);
            ui.move(dx, dy);
            if (!from.has(ui.focused)) {
                from.set(ui.focused, [...from.get(at), name]);
                queue.push(ui.focused);
            }
        }
    }
    for (const [e, top] of scrolls) e.scrollTop = top;
    ui.setFocus(start, false);
    return found;
}, [re.source, re.flags]);

/** Screens slide in on the wall clock, not the game's: waits until everything is where it will stay. */
export const settled = (page) => page.evaluate(async () => {
    const moving = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.race([Promise.allSettled(moving.map((a) => a.finished)), new Promise((r) => setTimeout(r, 1500))]);
});

/** Pad presses through the fake pads, stepping the game around each one. */
export function padDriver({ page, step }) {
    return {
        /** Walks the focus onto a control with the D-pad alone, and says whether it got there. */
        async walk(re) {
            await settled(page);
            for (const name of (await route(page, re)) ?? []) await this.tap(name);
            return page.evaluate(([src, flags]) => { const f = window.__game.ui.focused; return !!f && new RegExp(src, flags).test((f.getAttribute("aria-label") ?? f.textContent).trim()); }, [re.source, re.flags]);
        },
        /** Walks to a control and presses A. */
        async pick(re) {
            const there = await this.walk(re);
            if (there) await this.tap("A");
            await step(0.3);
            return there;
        },
        plug: (i = 0, id) => page.evaluate(([i, id]) => window.__pads.plug(i, id ?? undefined), [i, id]),
        unplug: (i = 0) => page.evaluate((i) => window.__pads.unplug(i), i),
        async tap(name, i = 0, hold = 0.07) {
            await page.evaluate(([i, n]) => window.__pads.set(i, n, true), [i, name]);
            await step(hold);
            await page.evaluate(([i, n]) => window.__pads.set(i, n, false), [i, name]);
            await step(0.07);
        },
        set: (name, down, i = 0) => page.evaluate(([i, n, d]) => window.__pads.set(i, n, d), [i, name, down]),
        axis: (n, v, i = 0) => page.evaluate(([i, n, v]) => window.__pads.axis(i, n, v), [i, n, v]),
    };
}
