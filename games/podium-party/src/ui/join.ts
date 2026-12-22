import { PLAYERS, type Device } from "../core/input";
import type { Game } from "../game/game";
import { platform } from "../platform";
import { flagDataUrl, shortName } from "../game/nations";
import { ICONS, icon } from "./icons";
import { padGlyph, familyOf, phrase, repaint } from "./glyphs";
import { keyName } from "../core/keyNames";
import { backBar, bar } from "./parts";
import { seatMark } from "./seat";
import { h } from "./ui";
import "./join.css";
import { t, tr } from "../text/t";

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
export function joinScreen(game: Game, opts: { done: (players: number) => void; cancel: () => void; /** exactly this many (a Games they started together) */ need?: number }): void {
    const chairs = PLAYERS.slice(0, opts.need ?? PLAYERS.length);
    const input = game.input;
    const seats: Device[] = [];
    const cards = h("div", { class: "join-seats" });
    const go = bar(t("Everybody ready"), () => leave(true), { icon: ICONS.next, primary: true });
    const back = backBar(() => leave(false));

    const leave = (ok: boolean) => {
        input.onJoinPress = null;
        if (ok) {
            input.seat(seats);
            // a new sofa, a new evening (the same one coming back to their Games carries on)
            if (!opts.need) game.freshEvening();
        }
        game.ui.overlay(null);
        if (ok) opts.done(seats.length);
        else opts.cancel();
    };
    const sit = (d: Device) => {
        if (seats.length >= chairs.length || seats.includes(d)) return;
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
            ...chairs.map((seat, i) => {
                const who = game.seatProfile(seat);
                const d = seats[i];
                const nation = who.nation;
                return h(
                    "button",
                    {
                        class: `join-seat p${seat}${d ? " in" : ""}`, tabindex: -1, "aria-label": d ? t("Player {n}, {name}, is in. Click to get up again", { n: seat, name: who.name }) : t("Player {n}: press a button to join", { n: seat }),
                        // with a mouse alone: the next free half of the keyboard sits down
                        onclick: () => (d ? rise(i) : sit((["keysLeft", "keysRight"] as const).find((k) => !seats.includes(k)) ?? "keysLeft")),
                    },
                    seatMark(seat, "tag"),
                    h("img", { class: "flag", src: flagDataUrl(nation), alt: nation.name }),
                    h("b", {}, shortName(who.name)),
                    d ? h("span", { class: "kit" }, kit(game, d)) : h("span", { class: "wait" }, i >= 2 && i > seats.length ? t("Room for one more") : t("Press a button to join")),
                    d ? icon(ICONS.check, "ico tick") : null
                );
            })
        );
        const full = seats.length >= (opts.need ?? 2);
        go.querySelector(":scope > span:last-child")!.textContent = t(full ? ["Ready, both of us", "Ready, all three of us", "Ready, all four of us"][seats.length - 2] : "Everybody ready");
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
        if (at >= 0 || seats.length >= chairs.length) return false;
        sit(d);
        return true;
    };
    // somebody on another sofa: Steam sends them the picture and brings back their buttons, as one more pad here
    const services = platform.services;
    const far = h("p", { class: "hint far", role: "status" }, t("A friend at home can play too: Steam shows them your screen, and their pad turns up here."));
    const invite = services
        ? bar(t("Invite from Steam"), () => void services.invite().then((ok) => {
              far.textContent = ok ? t("Asked. When they are in, have them press a button.") : t("Steam would not open the invitation here. Right-click a friend in Steam and choose Remote Play Together.");
          }), { slim: true })
        : null;
    const el = h(
        "div",
        { class: "veil join" },
        h(
            "div",
            { class: "panel dialog" },
            h("h2", {}, t("Who is playing?")),
            h("p", {}, opts.need ? t(["", "", "Two of you started these Games. Sit back down in the same order.", "Three of you started these Games. Sit back down in the same order.", "Four of you started these Games. Sit back down in the same order."][opts.need]) : t("Two to four of you. Pick up a pad, or share the keyboard. The first to press a button is player 1.")),
            cards,
            h("p", { class: "hint" }, phrase(tr("Changed your mind? {back} gets you up again."))),
            services ? far : null,
            h("div", { class: "dialog-foot" }, back, invite, go)
        )
    );
    game.ui.overlay(el, { onBack: () => (seats.length ? rise(seats.length - 1) : leave(false)), focus: back });
    render();
}
