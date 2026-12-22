import { PLAYERS, type Device, type Seat } from "../core/input";
import type { Game } from "../game/game";
import { platform } from "../platform";
import { flagDataUrl, shortName } from "../game/nations";
import { ICONS, icon } from "./icons";
import { holding, padGlyph, familyOf, phrase, repaint } from "./glyphs";
import { keyName } from "../core/keyNames";
import { backBar, bar } from "./parts";
import { h } from "./ui";
import "./join.css";

/** What someone is holding, printed: the keys of their half, or the pad and its first buttons. */
function kit(game: Game, d: Device): HTMLElement {
    if (d.startsWith("pad")) {
        const family = familyOf(Number(d.slice(3)));
        const glyphs = [0, 1, 2].map((i) => padGlyph(family, i));
        return h("span", { class: "caps" }, ...glyphs.map((g) => h("span", { class: `keycap ${g.cls}`, html: g.html, "aria-label": g.name })));
    }
    const set = game.input.bindings[d === "keysLeft" ? "left" : "right"];
    return h("span", { class: "caps" }, ...[set.left[0], set.action[0], set.right[0]].map((k) => h("span", { class: "keycap" }, keyName(k))));
}

/**
 * Press a button to join. Seats go in the order people press, whichever pad or half of the
 * keyboard they picked up. `done` is called with the seats handed out.
 */
export function joinScreen(game: Game, opts: { done: () => void; cancel: () => void }): void {
    const input = game.input;
    const seats: Device[] = [];
    const cards = h("div", { class: "join-seats" });
    const go = bar("Everybody ready", () => leave(true), { icon: ICONS.next, primary: true });
    const back = backBar(() => leave(false));

    const leave = (ok: boolean) => {
        input.onJoinPress = null;
        if (ok) input.seat(seats);
        game.ui.overlay(null);
        (ok ? opts.done : opts.cancel)();
    };
    const sit = (d: Device) => {
        if (seats.length >= PLAYERS.length || seats.includes(d)) return;
        seats.push(d);
        game.audio.select();
        if (d.startsWith("pad")) game.rumble.pad(Number(d.slice(3)), "good");
        render();
    };
    const rise = (i: number) => {
        if (!seats[i]) return;
        seats.splice(i, 1);
        game.audio.back();
        render();
    };
    const render = () => {
        cards.replaceChildren(
            ...PLAYERS.map((seat, i) => {
                const who = game.seatProfile(seat);
                const d = seats[i];
                const nation = who.nation;
                return h(
                    "button",
                    {
                        class: `join-seat p${seat}${d ? " in" : ""}`, tabindex: -1, "aria-label": d ? `Player ${seat}, ${who.name}, is in. Click to get up again` : `Player ${seat}: press a button to join`,
                        // with a mouse alone: the next free half of the keyboard sits down
                        onclick: () => (d ? rise(i) : sit((["keysLeft", "keysRight"] as const).find((k) => !seats.includes(k)) ?? "keysLeft")),
                    },
                    h("span", { class: "tag" }, `P${seat}`),
                    h("img", { class: "flag", src: flagDataUrl(nation), alt: nation.name }),
                    h("b", {}, shortName(who.name)),
                    d ? h("span", { class: "kit" }, kit(game, d)) : h("span", { class: "wait" }, "Press a button to join"),
                    d ? icon(ICONS.check, "ico tick") : null
                );
            })
        );
        const full = seats.length === PLAYERS.length;
        go.classList.toggle("off", !full);
        go.disabled = !full;
        go.toggleAttribute("data-nav", full);
        game.ui.setFocus(full ? go : back, false);
        repaint();
    };
    input.onJoinPress = (d, isBack) => {
        const at = seats.indexOf(d);
        if (isBack) {
            if (at < 0) return false;
            rise(at);
            return true;
        }
        if (at >= 0 || seats.length >= PLAYERS.length) return false;
        sit(d);
        return true;
    };
    // somebody on another sofa: Steam sends them the picture and brings back their buttons, as one more pad here
    const services = platform.services;
    const far = h("p", { class: "hint far", role: "status" }, "A friend at home can play too: Steam shows them your screen, and their pad turns up here.");
    const invite = services
        ? bar("Invite from Steam", () => void services.invite().then((ok) => {
              far.textContent = ok ? "Asked. When they are in, have them press a button." : "Steam would not open the invitation here. Right-click a friend in Steam and choose Remote Play Together.";
          }), { slim: true })
        : null;
    const el = h(
        "div",
        { class: "veil join" },
        h(
            "div",
            { class: "panel dialog" },
            h("h2", {}, "Who is playing?"),
            h("p", {}, "Pick up a pad, or share the keyboard. The first to press a button is player 1."),
            cards,
            h("p", { class: "hint" }, phrase("Changed your mind? {back} gets you up again.")),
            services ? far : null,
            h("div", { class: "dialog-foot" }, back, invite, go)
        )
    );
    game.ui.overlay(el, { onBack: () => (seats.length ? rise(seats.length - 1) : leave(false)), focus: back });
    render();
}

/** The seats still fit who is playing: everyone has something in their hands. */
export function seated(game: Game): boolean {
    return PLAYERS.every((s: Seat) => game.input.deviceOf(s) !== null) && holding(1).kind !== "touch";
}
