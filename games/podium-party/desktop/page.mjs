// Serves the game to its window from inside the package, at podium://game/. A scheme of our own instead
// of file://, so the page has an origin, a content security policy, and no way at the rest of the disk.
import { protocol } from "electron";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";

export const ORIGIN = "podium://game";
const TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
    ".woff": "font/woff", ".woff2": "font/woff2", ".wasm": "application/wasm", ".webm": "video/webm", ".txt": "text/plain; charset=utf-8",
};
/** Only what came in the box. Styles are set from script all over the interface, hence 'unsafe-inline' for those alone. */
export const POLICY = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
].join("; ");

/** Before the app is ready: a scheme is only special if it is said so early. */
export function claimScheme() {
    protocol.registerSchemesAsPrivileged([{ scheme: "podium", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
}

/** @param {string} root the built game @param {(m: string) => void} log */
export function servePage(root, log) {
    protocol.handle("podium", async (request) => {
        const url = new URL(request.url);
        const wanted = normalize(join(root, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
        if (url.host !== "game" || request.method !== "GET" || !wanted.startsWith(root + sep)) return new Response("Not here", { status: 404 });
        try {
            const body = await readFile(wanted);
            return new Response(body, {
                headers: {
                    "Content-Type": TYPES[extname(wanted)] ?? "application/octet-stream",
                    "Content-Security-Policy": POLICY,
                    "X-Content-Type-Options": "nosniff",
                    "Cross-Origin-Opener-Policy": "same-origin",
                    "Cache-Control": "no-cache",
                },
            });
        } catch {
            log(`asked for something that is not in the box: ${url.pathname}`);
            return new Response("Not here", { status: 404 });
        }
    });
}
