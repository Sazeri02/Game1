import { t } from "../text/t";
import { h } from "./dom";
import { ICONS, icon } from "./icons";

/** One thing to do in an event: starred if the coach asked for it, ticked if Babs did. */
export function noteRow(n: { text: string; done: boolean }, babs: boolean, fresh = false): HTMLElement {
    return h("div", { class: `note-row${n.done ? " done" : ""}${fresh ? " fresh" : ""}` }, icon(babs ? ICONS.check : ICONS.star, "ico star"), h("span", {}, t(n.text)), fresh ? h("span", { class: "stamp pb" }, t("New")) : null);
}
