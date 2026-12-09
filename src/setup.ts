import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { config, ROOT } from "./config.js";
import { IS_WIN } from "./platform.js";

// The first-run setup screens in the app: sign in to Claude without Terminal, open the right System Settings
// pane, and restart Blip so a new permission takes effect.

const run = promisify(execFile);

/** Claude's engine that ships with Blip (the Agent SDK's own `claude`), which also handles signing in. */
export function claudeBin(): string | undefined {
  const arch = process.arch === "x64" ? "x64" : "arm64";
  const dir = path.join(ROOT, "node_modules", "@anthropic-ai", `claude-agent-sdk-${IS_WIN ? "win32" : "darwin"}-${arch}`);
  return (IS_WIN ? ["claude.exe", "claude"] : ["claude"]).map((f) => path.join(dir, f)).find((p) => fs.existsSync(p));
}

// Never let a parent Claude Code session's connection leak in (same rule as the bots' engine).
function cleanEnv() {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined || k.startsWith("CLAUDE") || k === "ANTHROPIC_AUTH_TOKEN" || k === "ANTHROPIC_BASE_URL") continue;
    env[k] = v;
  }
  return env;
}

export type ClaudeStatus = { connected: boolean; method?: "plan" | "key"; email?: string; error?: string };

export async function claudeStatus(): Promise<ClaudeStatus> {
  if (config.anthropicKey) return { connected: true, method: "key" };
  const bin = claudeBin();
  if (!bin) return { connected: false, error: "Claude's engine is missing. Reinstall Blip." };
  try {
    const { stdout } = await run(bin, ["auth", "status", "--json"], { env: cleanEnv(), timeout: 20_000 });
    const s = JSON.parse(stdout) as { loggedIn?: boolean; email?: string };
    return s.loggedIn ? { connected: true, method: "plan", email: s.email } : { connected: false };
  } catch (error) {
    return { connected: false, error: (error as Error).message.split("\n")[0] };
  }
}

// One sign-in at a time: `claude auth login` prints the sign-in link, then waits for the code that the page
// shows after you sign in. The app shows the link and a box for the code.
let login: { proc: ChildProcess; url?: string; out: string; done?: Promise<number> } | undefined;

export async function startClaudeLogin(): Promise<{ url: string }> {
  const bin = claudeBin();
  if (!bin) throw new Error("Claude's engine is missing. Reinstall Blip.");
  login?.proc.kill();
  // BROWSER=true: the app opens the link itself (on this Mac or on the phone that's setting up). Windows has no
  // `true`; there Claude may open the page too, which is the same page.
  const env = IS_WIN ? cleanEnv() : { ...cleanEnv(), BROWSER: "/usr/bin/true" };
  const proc = spawn(bin, ["auth", "login", "--claudeai"], { env, stdio: ["pipe", "pipe", "pipe"] });
  const l: NonNullable<typeof login> = { proc, out: "" };
  login = l;
  l.done = new Promise((resolve) => proc.on("close", (code) => resolve(code ?? 1)));
  const url = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Claude's sign-in didn't start. Try again.")), 20_000);
    const onData = (d: Buffer) => {
      l.out = (l.out + d).slice(-4000);
      const m = l.out.match(/https:\/\/\S+oauth\S+/);
      if (m) { clearTimeout(timer); resolve(m[0]); }
    };
    proc.stdout!.on("data", onData);
    proc.stderr!.on("data", onData);
    void l.done!.then(() => { clearTimeout(timer); reject(new Error("Claude's sign-in stopped early. Try again.")); });
  });
  l.url = url;
  return { url };
}

export async function finishClaudeLogin(code: string): Promise<ClaudeStatus> {
  const l = login;
  if (!l || l.proc.exitCode !== null) throw new Error("Start the sign-in again: the last one ended.");
  l.proc.stdin!.write(code.trim() + "\n");
  const result = await Promise.race([l.done!, new Promise<number>((r) => setTimeout(() => r(-1), 45_000))]);
  if (result === -1) { l.proc.kill(); login = undefined; throw new Error("Claude didn't answer. Try again."); }
  login = undefined;
  const status = await claudeStatus();
  if (!status.connected) {
    const why = l.out.split("\n").map((s) => s.trim()).filter((s) => s && !/paste code|opening browser|visit:/i.test(s)).pop();
    throw new Error(why ? `Sign-in didn't work: ${why}` : "Sign-in didn't work. Copy the whole code and try again.");
  }
  return status;
}

/** System Settings panes the setup screens may open (nothing else can be opened this way). */
const WIN_PANES: Record<string, string> = { login: "ms-settings:startupapps", power: "ms-settings:powersleep" };
const PANES: Record<string, string> = {
  screen: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
  accessibility: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
  calendar: "x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars",
  reminders: "x-apple.systempreferences:com.apple.preference.security?Privacy_Reminders",
  contacts: "x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts",
  automation: "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation",
  login: "x-apple.systempreferences:com.apple.LoginItems-Settings.extension",
};
export async function openPane(name: string) {
  const url = (IS_WIN ? WIN_PANES : PANES)[name];
  if (!url) throw new Error("Unknown settings pane.");
  // explorer.exe reports failure even when it opened the page, so its exit code is ignored
  if (IS_WIN) return void (await run("explorer.exe", [url]).catch(() => {}));
  await run("/usr/bin/open", [url]);
}
export const openMail = () => (IS_WIN ? Promise.resolve() : run("/usr/bin/open", ["-ga", "Mail"]).then(() => undefined, () => undefined));

/** Restarts Blip (the service starts it again right away), so a new screen or Accessibility permission applies. */
export function restartSoon(): boolean {
  // only when Blip runs as a service (launchd on a Mac, Blip.exe --serve on Windows, which restarts it);
  // a Blip started by hand would just stop
  if (!/blip/i.test(process.env.XPC_SERVICE_NAME ?? "") && process.env.BLIP_SERVICE !== "1") return false;
  setTimeout(() => process.exit(0), 400);
  return true;
}
