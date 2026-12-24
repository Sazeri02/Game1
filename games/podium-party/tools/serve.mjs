// A small static file server for a built game: what the harnesses, `npm run preview` and playtests
// use, so that a development server never has to face a network.
//   node tools/serve.mjs [dist|dist-test] [--port 4173] [--lan] [--path "/?playtest=1"]
// --lan listens on every network address and prints the ones to type into the other machines.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
    ".jpg": "image/jpeg", ".woff": "font/woff", ".woff2": "font/woff2", ".wasm": "application/wasm", ".webm": "video/webm", ".txt": "text/plain; charset=utf-8",
};

/** Serves `root` (files only, nothing outside it). Resolves to the listening server. */
export function serve(root, { port = 0, host = "127.0.0.1" } = {}) {
    const base = resolve(root);
    const server = createServer((req, res) => {
        let path;
        try {
            path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
        } catch {
            res.writeHead(400).end();
            return;
        }
        const file = resolve(base, `.${path.endsWith("/") ? `${path}index.html` : path}`);
        const inside = file.startsWith(base + sep);
        if ((req.method !== "GET" && req.method !== "HEAD") || !inside || !existsSync(file) || !statSync(file).isFile()) {
            res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
            return;
        }
        res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff" });
        if (req.method === "HEAD") res.end();
        else createReadStream(file).pipe(res);
    });
    return new Promise((ok, fail) => {
        server.once("error", fail);
        server.listen(port, host, () => ok(server));
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
    const game = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const root = resolve(game, args[0] && !args[0].startsWith("--") ? args[0] : "dist");
    if (!existsSync(resolve(root, "index.html"))) {
        console.error(`Nothing built in ${root}. Run npm run build (or npm run build:test) first.`);
        process.exit(1);
    }
    const lan = args.includes("--lan");
    const port = Number(opt("--port", 4173));
    const path = opt("--path", "/");
    await serve(root, { port, host: lan ? "0.0.0.0" : "127.0.0.1" });
    console.log(`Podium Party is open at http://localhost:${port}${path}`);
    if (lan) for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) console.log(`  on this network: http://${a.address}:${port}${path}`);
}
