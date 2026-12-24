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
        /** How loud one pitch is: the crowd is made of chance, a test tone is not. */
        const tone = (buffer, hz, start, end) => {
            const samples = buffer.getChannelData(0);
            const from = Math.round(start * buffer.sampleRate), to = Math.round(end * buffer.sampleRate);
            let re = 0, im = 0;
            for (let i = from; i < to; i++) {
                const w = (2 * Math.PI * hz * i) / buffer.sampleRate;
                re += samples[i] * Math.cos(w);
                im += samples[i] * Math.sin(w);
            }
            return (2 * Math.hypot(re, im)) / (to - from);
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
            locked.setNight(1);
            locked.circuitCue("final");
            locked.turn();
            locked.open();
            locked.step();
            locked.stroke();
            check(!locked.cue("locked", 0, 1, () => {}), "No output before an audio gesture");
        }
        // each fader takes out its own sounds, reverb and all, and master takes out everybody's
        for (const control of ["master", "music", "sfx", "crowd", "booth"]) {
            const { ctx, a } = await scene(0.55, 44100);
            const on = (which) => control === which || control === "master";
            a.setNight(1);
            a.volumes[control] = 0;
            a.applyVolumes();
            if (on("music")) {
                a.playMusic("menu");
                a.band.schedule(0.55);
            }
            if (on("crowd")) {
                a.setCrowd(0.8, 0.01);
                a.applause();
            }
            if (on("booth")) a.mumble("babs", "First!");
            if (on("sfx")) {
                a.setVenue("pool");
                a.select();
                a.splash();
                a.turn(1);
                a.open();
                a.circuitCue("final");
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
            const ref = tone(buf, 4800, 0.16, 0.3);
            const at = (from, to) => tone(buf, 4800, from, to) / ref;
            check(ref > 0.005 && at(0.7, 0.8) < 0.2 && at(1.02, 1.14) < 0.2, `Underwater until both swimmers surface (${at(1.02, 1.14).toFixed(3)})`);
            check(at(1.52, 1.68) > 0.55, `Pool opens back up on breakout (${at(1.52, 1.68).toFixed(3)})`);
            check(at(2.01, 2.13) < 0.15 && at(2.46, 2.61) > 0.55, `Pause attenuates the field and resume restores it (${at(2.01, 2.13).toFixed(3)}, ${at(2.46, 2.61).toFixed(3)})`);
        }
        {
            // The top line should survive the full rhythm section. Measure the
            // actual four opening pitches over a short window in the mono fold.
            const { ctx, a } = await scene(2.6);
            a.playMusic("menu");
            a.setCrowd(0.15);
            a.band.schedule(1.4);
            const band = a.band;
            let night = false;
            const buf = await render(ctx, [
                [0.46, () => a.setNight(1)],
                [1.31, () => {
                    night = a._audience._night.gain.value > 0.85 && a._audience._day.gain.value < 0.025;
                    band.schedule(2.6);
                }],
                [1.45, () => a.setNight(0)],
            ]);
            const left = buf.getChannelData(0), right = buf.getChannelData(1);
            const strength = (time, hz) => {
                const offset = Math.round(time * ctx.sampleRate);
                let x = 0, y = 0;
                for (let i = 0; i < 3200; i++) {
                    const wave = 2 * Math.PI * hz * i / ctx.sampleRate;
                    const v = (left[offset + i] + right[offset + i]) * 0.5;
                    x += v * Math.cos(wave);
                    y += v * Math.sin(wave);
                }
                return Math.hypot(x, y) / 1600;
            };
            const motif = [[0.17, 293.67], [0.566, 440], [0.836, 523.25], [1.095, 587.33]];
            check(motif.every(([time, hz]) => strength(time, hz) > 0.018), "D–A–C–D title call survives mono playback");
            check(night && a._audience._night.gain.value < 0.02 && a._audience._day.gain.value > 0.4, "Coastal ambience crossfades at sunset and dawn");
            check(a.band === band && band.name === "menu" && band._step > 16, "Lighting changes keep the song in time");
        }
        {
            const { ctx, a } = await scene(4);
            a.volumes.music = 0;
            a.applyVolumes();
            const cues = ["pick", "win", "miss", "final"];
            const buf = await render(ctx, cues.map((kind, i) => [0.1 + 0.7 * i, () => a.circuitCue(kind)]));
            for (let i = 0; i < cues.length; i++) {
                const t = 0.1 + 0.7 * i;
                check(rms(buf, 0, t, t + 0.26) > 0.012, `Circuit ${cues[i]} cue survives muted music`);
            }
            check(rms(buf, 1, 3.2, 3.5) > 0.015, "Circuit finale sustains beyond a single score tick");
        }
        {
            const { ctx, a } = await scene(1.05);
            a.mumble("ray", "Look at that crowd gathered under the lights!");
            const buf = await render(ctx, [[0.18, () => a.mumble("babs", "Oh!")]]);
            check(rms(buf, 0, 0.032, 0.088) > 0.003 && rms(buf, 1, 0.21, 0.27) > 0.003
                && rms(buf, 0, 0.55) < 1e-6, "A new caption cuts off the previous speaker's queued syllables");
        }
        {
            const { ctx, a } = await scene(1.2);
            a.playMusic("menu");
            a.setCrowd(0.45);
            a.setNight(1);
            a.band.schedule(1.2);
            a.circuitCue("final");
            const volume = (value) => { a.volumes.master = value; a.applyVolumes(); };
            const buf = await render(ctx, [[0.32, () => volume(0)], [0.72, () => volume(1)]]);
            check(rms(buf, 0, 0.2, 0.3) > 0.03 && rms(buf, 0, 0.4, 0.71) < 1e-6
                && rms(buf, 1, 0.9, 1.1) > 0.03, "Master mutes and restores the circuit fanfare and live band");
        }
        {
            const { ctx, a } = await scene(1.15);
            a.cue("turn", 0.073, 1, (at) => a.turn(0.91, at));
            const buf = await render(ctx, [[0.64, () => a.cue("open", 0.08, 1, (at) => a.open(at))]]);
            check(rms(buf, 0, 0.01, 0.065) < 0.0001 && rms(buf, 0, 0.074, 0.115) > 0.04, "Hammer turn lands on its clock cue");
            check(rms(buf, 0, 0.723, 0.765) > 0.04, "Diver opening sounds on its clock cue");
        }
        for (const fallback of [false, true]) {
            const { ctx, a } = await scene(1.7, 48000, fallback);
            const name = a._bus.limiter ? "Worklet" : "Fallback";
            check(fallback === !a._bus.limiter, name + " limiter attached");
            a.volumes = { master: 1, music: 1, sfx: 1, crowd: 1, booth: 1, mono: false };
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
