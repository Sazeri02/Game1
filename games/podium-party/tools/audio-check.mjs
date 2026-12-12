// Signal-level regressions for the broadcast mix. Run against npm run dev on port 5173.
//   node tools/audio-check.mjs
import { gameURL, launch } from "./browser.mjs";

const browser = await launch();
try {
    const page = await browser.newPage();
    await page.route("**/audio-test", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto(`${gameURL}/audio-test`);
    const results = await page.evaluate(async () => {
        const { AudioSystem } = await import("/src/core/audio.ts");
        const { CEILING_DB } = await import("/src/core/master.ts");
        const report = [];
        const check = (ok, test) => {
            if (!ok) throw new Error(test);
            report.push(test);
        };
        const rms = (buffer, channel = 0, start = 0, end = buffer.duration) => {
            const samples = buffer.getChannelData(channel);
            const from = Math.round(start * buffer.sampleRate), to = Math.round(end * buffer.sampleRate);
            let power = 0;
            for (let i = from; i < to; i++) power += samples[i] ** 2;
            return Math.sqrt(power / (to - from));
        };
        const render = async (ctx, events = []) => {
            const tasks = events.map(([time, fn]) => ctx.suspend(time).then(() => {
                fn();
                return ctx.resume();
            }));
            const [buffer] = await Promise.all([ctx.startRendering(), ...tasks]);
            return buffer;
        };
        const scene = async (duration, sr = 48000, fallback = false) => {
            const ctx = new OfflineAudioContext(2, Math.ceil(sr * duration), sr);
            if (fallback) Object.defineProperty(ctx, "audioWorklet", { value: undefined });
            const a = new AudioSystem();
            await a.attachOffline(ctx);
            return { ctx, a };
        };

        {
            const locked = new AudioSystem();
            locked.setVenue("pool");
            locked.setPerspective(0.4, false, true);
            locked.impact("heavy");
            locked.submerge(true, 1);
            locked.step();
            locked.stroke();
            check(!locked.cue("locked", 0, 1, () => {}), "No output before an audio gesture");
        }
        for (const control of ["master", "music", "sfx"]) {
            const { ctx, a } = await scene(0.55, 44100);
            a.volumes[control] = 0;
            a.applyVolumes();
            if (control !== "sfx") {
                a.playMusic("menu");
                a.band.schedule(0.55);
            }
            if (control !== "music") {
                a.setCrowd(0.8, 0.01);
                a.playBand("swim");
                a.setVenue("pool");
                a.applause();
                a.mumble("babs", "First!");
                a.select();
                a.splash();
            }
            const buf = await render(ctx);
            check(rms(buf, 0) < 1e-6 && rms(buf, 1) < 1e-6, `Silent ${control} fader including effects returns`);
        }
        {
            const { ctx, a } = await scene(0.8);
            const scheduled = a.cue("p1", 0.08, 1, (at) => a.step(1, at, 1));
            check(scheduled && !a.cue("p1", 0.08, 1, () => {}), "Only one sound for a beat key");
            a.step(1, a.when(0.42), 2);
            const buf = await render(ctx);
            const first = buf.getChannelData(0).findIndex((v) => Math.abs(v) > 0.01) / ctx.sampleRate;
            check(Math.abs(first - 0.08) < 0.004, `Foot reaches output on beat (actual ${first.toFixed(4)} s)`);
            check(rms(buf, 0, 0.08, 0.13) > rms(buf, 1, 0.08, 0.13) * 1.3, "P1 foot favours left channel");
            check(rms(buf, 1, 0.42, 0.47) > rms(buf, 0, 0.42, 0.47) * 1.3, "P2 foot favours right channel");
        }
        {
            const { ctx, a } = await scene(2.65);
            a.setVenue("pool");
            const test = ctx.createOscillator();
            test.frequency.value = 4800;
            const fader = ctx.createGain();
            fader.gain.value = 0.025;
            test.connect(fader).connect(a._mix.sport);
            test.start();
            const buf = await render(ctx, [
                [0.32, () => a.submerge(true, 1)], [0.42, () => a.submerge(true, 2)],
                [0.62, () => a.submerge(false, 1)], [1.15, () => a.submerge(false, 2)],
                [1.72, () => a.setPerspective(1, true, false)], [2.16, () => a.setPerspective(1, false, false)],
            ]);
            const ref = rms(buf, 0, 0.16, 0.3);
            check(ref > 0.01 && rms(buf, 0, 1.02, 1.14) < ref * 0.2, "Underwater until both swimmers surface");
            check(rms(buf, 0, 1.52, 1.68) > ref * 0.67, "Pool opens back up on breakout");
            check(rms(buf, 0, 2.01, 2.13) < ref * 0.15 && rms(buf, 0, 2.46, 2.61) > ref * 0.7, "Pause attenuates the field and resume restores it");
        }
        for (const fallback of [false, true]) {
            const { ctx, a } = await scene(1.7, 48000, fallback);
            const name = a._bus.limiter ? "Worklet" : "Fallback";
            check(fallback === !a._bus.limiter, name + " limiter attached");
            a.volumes = { master: 1, sfx: 1, music: 1 };
            a.applyVolumes();
            a.playBand("highlights");
            a.setBandHype(1, true);
            a.band.schedule(1.7);
            a.shutters(48, 1);
            a.cheer(1.3, 3);
            a.applause(3);
            a.impact("heavy");
            a.bandHit();
            a.fanfare();
            const buf = await render(ctx);
            let peak = 0;
            for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
            check(peak > 0.48 && peak <= (fallback ? 0.998 : 10 ** (CEILING_DB / 20) + 1e-5), `${name} mix bounded at ${(20 * Math.log10(peak)).toFixed(2)} dBFS`);
        }
        return report;
    });
    for (const result of results) console.log("PASS", result);
} finally {
    await browser.close();
}
