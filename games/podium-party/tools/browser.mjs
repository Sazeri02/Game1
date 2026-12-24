// Use the same headless browser and software WebGL backend for captures and playtests.
// A built game can be served separately so HMR doesn't restart a test mid-event.
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

export const gameURL = process.env.GAME_URL ?? "http://127.0.0.1:5173";
export const launch = (extra = []) => chromium.launch({
    executablePath: process.env.CHROME ?? process.env.CHROMIUM_PATH ?? ["/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync),
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required", ...extra],
});
