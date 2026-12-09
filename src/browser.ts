import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config, ROOT } from "./config.js";
import { IS_WIN, winDirs } from "./platform.js";

// The bots' browser. Google Chrome when the computer has it (its own Blip profile, so logins stay separate from
// yours); on Windows, Microsoft Edge (built in, the same engine) when there's no Chrome; otherwise Blip downloads
// its own Chromium once, in the background, into data/browsers (Playwright's build, ~170 MB to download), so a
// computer with nothing installed still works.

const winApp = (...parts: string[]) => {
  const d = winDirs();
  return [d.programFiles, d.programFilesX86, d.localAppData].map((root) => path.join(root, ...parts));
};
const CHROME = IS_WIN
  ? winApp("Google", "Chrome", "Application", "chrome.exe")
  : ["/Applications/Google Chrome.app", path.join(os.homedir(), "Applications", "Google Chrome.app")].map((app) => path.join(app, "Contents", "MacOS", "Google Chrome"));
const EDGE = IS_WIN ? winApp("Microsoft", "Edge", "Application", "msedge.exe") : [];
export const BROWSERS_DIR = path.join(config.dataDir, "browsers");

export const chromePath = () => (process.env.BLIP_IGNORE_CHROME ? undefined : CHROME.find((p) => fs.existsSync(p))); // BLIP_IGNORE_CHROME: test the no-Chrome path
/** Windows: Microsoft Edge, when there's no Chrome. */
export const edgePath = () => (process.env.BLIP_IGNORE_CHROME ? undefined : EDGE.find((p) => fs.existsSync(p)));

/** Blip's own Chromium, if it was downloaded. */
export function chromiumPath(): string | undefined {
  if (!fs.existsSync(BROWSERS_DIR)) return undefined;
  for (const dir of fs.readdirSync(BROWSERS_DIR).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
    for (const sub of IS_WIN ? ["chrome-win64", "chrome-win"] : ["chrome-mac-arm64", "chrome-mac-x64", "chrome-mac"]) {
      for (const app of IS_WIN ? ["chrome.exe"] : ["Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "Chromium.app/Contents/MacOS/Chromium"]) {
        const p = path.join(BROWSERS_DIR, dir, sub, app);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

/** The browser program to use (Chrome first, then Edge on Windows), or undefined while Blip's own is downloading. */
export const browserExecutable = () => chromePath() ?? edgePath() ?? chromiumPath();

/** Arguments for the Playwright browser server: Chrome's or Edge's channel, or the path of Blip's own Chromium. */
export function playwrightBrowserArgs(): string[] {
  if (chromePath()) return ["--browser", "chrome"];
  if (edgePath()) return ["--browser", "msedge"];
  const own = chromiumPath();
  return own ? ["--browser", "chromium", "--executable-path", own] : ["--browser", "chrome"];
}

export type BrowserStatus = { state: "ready" | "missing" | "downloading" | "failed"; which?: "chrome" | "edge" | "chromium"; error?: string };
let status: BrowserStatus = { state: "missing" };
let installing: Promise<void> | undefined;
export const browserStatus = (): BrowserStatus =>
  chromePath() ? { state: "ready", which: "chrome" } : edgePath() ? { state: "ready", which: "edge" } : chromiumPath() ? { state: "ready", which: "chromium" } : status;

/** Without Chrome, downloads Blip's own Chromium once (in the background; safe to call often). */
export function ensureBrowser(): Promise<void> {
  if (browserExecutable() || process.env.BLIP_NO_BROWSER_DOWNLOAD) return Promise.resolve();
  installing ??= new Promise<void>((resolve) => {
    status = { state: "downloading" };
    console.log("No Google Chrome here: downloading Blip's own browser (about 170 MB, one time)…");
    const cli = path.join(ROOT, "node_modules", "playwright-core", "cli.js");
    const proc = spawn(process.execPath, [cli, "install", "chromium"], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: BROWSERS_DIR }, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    proc.stderr.on("data", (d) => (err = (err + d).slice(-400)));
    proc.on("close", (code) => {
      status = code === 0 && chromiumPath() ? { state: "ready", which: "chromium" } : { state: "failed", error: err.trim().split("\n").pop() || `exit ${code}` };
      console.log(status.state === "ready" ? "Blip's browser is ready." : `Couldn't download Blip's browser: ${status.error}`);
      installing = undefined;
      resolve();
    });
  });
  return installing;
}

/** Opens the bots' browser (their profile, visible) on a page, so the user can sign in to their sites once. */
export function openBotBrowser(url: string): boolean {
  const exe = browserExecutable();
  if (!exe) return false;
  spawn(exe, [`--user-data-dir=${config.browserProfile}`, "--no-first-run", "--no-default-browser-check", url], { detached: true, stdio: "ignore" }).unref();
  return true;
}
