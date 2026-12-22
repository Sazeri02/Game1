// Filming the game one frame at a time, on a machine that needs a second for each: the page's own clocks
// (timers, CSS animations) are taken over, so that everything on the screen moves by exactly one frame.
import { spawn } from "node:child_process";

/** Runs in the page, once the game is up. `window.__pass(ms)` lets that much time go by. */
export function takeTheClock() {
    const real = { clearTimeout: window.clearTimeout.bind(window), clearInterval: window.clearInterval.bind(window) };
    let now = performance.now();
    let last = 1e6;
    const timers = new Map();
    window.setTimeout = (fn, ms = 0, ...args) => (timers.set(++last, { at: now + Math.max(0, ms || 0), run: () => fn(...args) }), last);
    window.setInterval = (fn, ms = 0, ...args) => (timers.set(++last, { at: now + ms, every: Math.max(4, ms), run: () => fn(...args) }), last);
    window.clearTimeout = window.clearInterval = (id) => void (timers.delete(id) || real.clearTimeout(id));
    performance.now = () => now;
    const born = new WeakMap();
    window.__pass = (ms) => {
        now += ms;
        for (const [id, t] of [...timers].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at)) {
            if (!timers.has(id)) continue;
            if (t.every) t.at += t.every;
            else timers.delete(id);
            try {
                t.run();
            } catch (e) {
                console.error(e);
            }
        }
        for (const a of document.getAnimations()) {
            if (!born.has(a)) {
                born.set(a, now);
                a.pause();
            }
            const t = now - born.get(a);
            const end = a.effect?.getComputedTiming().endTime ?? 0;
            if (t >= end) a.finish();
            else a.currentTime = t;
        }
    };
}

/** An ffmpeg that takes pictures in order and makes a video of them. */
export function videoTo(file, { fps = 60, crf = 14, size } = {}) {
    const ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", String(fps), "-i", "-", ...(size ? ["-vf", `scale=${size}:flags=lanczos`] : []), "-c:v", "libx264", "-preset", "slow", "-crf", String(crf), "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-movflags", "+faststart", file], { stdio: ["pipe", "inherit", "inherit"] });
    const over = new Promise((done, fail) => ff.on("close", (code) => (code ? fail(new Error(`ffmpeg: ${code}`)) : done())));
    return {
        write: (png) => new Promise((r) => (ff.stdin.write(png) ? r() : ff.stdin.once("drain", r))),
        end: () => (ff.stdin.end(), over),
    };
}

/** Runs in the page: 16 bit stereo, as a file, in base64. */
export function wavOf(buffer) {
    const [l, r] = [buffer.getChannelData(0), buffer.getChannelData(1)];
    const bytes = new Uint8Array(44 + l.length * 4);
    const v = new DataView(bytes.buffer);
    const word = (i, s) => bytes.set(new TextEncoder().encode(s), i);
    word(0, "RIFF");
    v.setUint32(4, bytes.length - 8, true);
    word(8, "WAVEfmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, buffer.sampleRate, true);
    v.setUint32(28, buffer.sampleRate * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    word(36, "data");
    v.setUint32(40, bytes.length - 44, true);
    for (let i = 0; i < l.length; i++) {
        v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, l[i])) * 32767, true);
        v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, r[i])) * 32767, true);
    }
    let raw = "";
    for (let i = 0; i < bytes.length; i += 16384) raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return btoa(raw);
}
