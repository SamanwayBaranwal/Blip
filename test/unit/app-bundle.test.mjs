import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dist, tempHome } from "../helpers.mjs";

// Blip.app (one download, nothing to install): its own tools first, ffmpeg without x264/libopus, its own
// browser when the Mac has no Chrome, and the setup screens' safe System Settings links.
tempHome();
Object.assign(process.env, { BLIP_IGNORE_CHROME: "1", BLIP_NO_BROWSER_DOWNLOAD: "1" });
const { IN_APP_BUNDLE } = await import(dist("config"));
const bins = await import(dist("bins"));
const browser = await import(dist("browser"));
const setup = await import(dist("setup"));

test("a source install isn't treated as the app; tools are found, missing ones aren't invented", () => {
  assert.equal(IN_APP_BUNDLE, false);
  assert.equal(bins.findBin("ls"), "/bin/ls");
  assert.equal(bins.findBin("no-such-tool-blip"), undefined);
});

test("video and voice use x264/libopus when there, else the Mac's own encoders", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blip-ff-"));
  const fake = (name, encoders) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, `#!/bin/sh\nprintf '%s\\n' ${encoders.map((e) => `' V..... ${e} x'`).join(" ")}\n`, { mode: 0o755 });
    return f;
  };
  const full = fake("ff-full", ["libx264", "libopus"]);
  const apple = fake("ff-apple", ["h264_videotoolbox", "opus"]);
  assert.equal(bins.h264Args(full, 1500)[1], "libx264");
  assert.deepEqual(bins.h264Args(apple, 1500).slice(0, 2), ["-c:v", "h264_videotoolbox"]);
  assert.ok(bins.h264Args(apple, 1500).includes("1500k"));
  assert.equal(bins.opusArgs(full)[1], "libopus");
  assert.deepEqual(bins.opusArgs(apple).slice(0, 2), ["-c:a", "opus"]);
  assert.ok(bins.opusArgs(apple).includes("48000"), "ffmpeg's own Opus encoder only takes 48 kHz");
});

test("without Chrome, the bots use Blip's own downloaded browser", () => {
  assert.equal(browser.browserStatus().state, "missing");
  assert.equal(browser.browserExecutable(), undefined);
  const exe = path.join(browser.BROWSERS_DIR, "chromium-1200", "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, "");
  assert.deepEqual(browser.browserStatus(), { state: "ready", which: "chromium" });
  assert.deepEqual(browser.playwrightBrowserArgs(), ["--browser", "chromium", "--executable-path", exe]);
});

test("setup only opens known Settings panes, and only restarts when run as the service", async () => {
  await assert.rejects(setup.openPane("file:///etc/passwd"), /Unknown settings pane/);
  const saved = process.env.XPC_SERVICE_NAME;
  process.env.XPC_SERVICE_NAME = "0";
  assert.equal(setup.restartSoon(), false);
  if (saved === undefined) delete process.env.XPC_SERVICE_NAME; else process.env.XPC_SERVICE_NAME = saved;
});

test("voice is only offered when speech-to-text is really installed (Blip.app doesn't ship it yet)", async () => {
  const { voiceMissing } = await import(dist("voice"));
  const { config } = await import(dist("config"));
  const ready = !!bins.findBin("ffmpeg") && !!bins.findBin("whisper-cli") && fs.existsSync(config.whisperModel);
  assert.equal(voiceMissing() === undefined, ready);
  if (!ready) assert.match(voiceMissing(), /brew install|blip\.sh setup/);
});
