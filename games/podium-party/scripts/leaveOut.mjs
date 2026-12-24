// What the engine can do and this game never asks of it: left out of the build.
// The engine fetches these on demand, so without this they ship and are never read.

/** A second copy of every shader, in WebGPU's language. The game draws with WebGL 2. */
const WGSL = /(?<!typeof )import\("[^"]*\/ShadersWGSL\/[^"]*"\)/g;
/** Readers for picture formats the game has none of (its pictures are drawn as it loads). */
const LOADERS = /await import\("\.\/(\w+TextureLoader)"\)/g;
/** Saving a render target as a file, and compressed textures. */
const TOOLS = /(?<!typeof )import\("[^"]*\/(dumpTools\.pure|khronosTextureContainer2)"\)/g;

export function leaveOut() {
    return {
        name: "leave-out-unused-engine",
        enforce: "pre",
        transform(code, id) {
            const file = id.split("?")[0].replaceAll("\\", "/");
            // every browser with WebGL 2 reads woff2
            if (/\/@fontsource(-variable)?\//.test(file) && file.endsWith(".css")) {
                const out = code.replace(/,\s*url\([^)]*\.woff\)\s*format\((["'])woff\1\)/g, "");
                // a poster face with one weight is that weight at every weight: asked for bold, a browser would smear it
                return /\/(dela-gothic-one|black-han-sans)\//.test(file) ? out.replace(/font-weight:\s*400/g, "font-weight: 100 900") : out;
            }
            if (!file.includes("/packages/dev/")) return null;
            let out = code.replace(WGSL, "Promise.resolve({})");
            if (file.endsWith("/textureLoaderManager.ts")) out = out.replace(LOADERS, (_, name) => `await Promise.reject(new Error("${name} is not in this build"))`);
            // particles simulated on the graphics card, only to read them back from files
            if (file.endsWith("/particleSystemComponent.pure.ts")) out = out.replace(/import \{ GPUParticleSystem \} from "[^"]*";/, "const GPUParticleSystem = { Parse() { throw new Error('GPUParticleSystem is not in this build'); } };");
            out = out.replace(TOOLS, (_, name) => `Promise.reject(new Error("${name} is not in this build"))`);
            return out === code ? null : out;
        },
    };
}
