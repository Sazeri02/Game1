import { abroad, shown } from "../text/t";

type Child = Node | string | null | undefined | false;

/** Attributes somebody reads, or has read to them. */
const READ = /^(aria-label|title|alt|placeholder)$/;

/** Tiny hyperscript helper. Words are put into the language in use on their way in. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === "html") el.innerHTML = v;
        else el.setAttribute(k, v === true ? "" : READ.test(k) ? shown(v) : String(v));
    }
    const add = (c: Child | Child[]) => {
        if (Array.isArray(c)) c.forEach(add);
        else if (typeof c === "string" && abroad(c)) el.append(Object.assign(document.createElement("bdi"), { lang: "en", textContent: c }));
        else if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(shown(c)));
    };
    children.forEach(add);
    return el;
}

/** What somebody has called themselves on Steam: never looked up. */
export const asIs = (text: string): Text => document.createTextNode(text);

/** A sentence with something other than words in it: "Your best {mark}", with the mark in its own box. */
export function rich(text: string, parts: Record<string, Child>): Child[] {
    return text.split(/(\{\w+\})/).filter(Boolean).map((bit) => (/^\{\w+\}$/.test(bit) && bit.slice(1, -1) in parts ? parts[bit.slice(1, -1)] : document.createTextNode(bit)));
}
