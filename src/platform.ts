import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

// Which computer Blip runs on: a Mac (the original) or a Windows PC. Everything that differs between the two
// (screen capture, mouse and keyboard, the password vault, the background service) asks here.
// BLIP_PLATFORM lets unit tests walk the Windows code paths on a Mac (the logic, not the Windows calls).
export const PLATFORM = (process.env.BLIP_PLATFORM as NodeJS.Platform | undefined) || process.platform;
export const IS_WIN = PLATFORM === "win32";
export const IS_MAC = PLATFORM === "darwin";

/** What the user calls the computer Blip runs on, in anything they read. */
export const MACHINE = IS_WIN ? "PC" : "Mac";

/** A program's file name on this platform ("ffmpeg" → "ffmpeg.exe" on Windows). */
export const exe = (name: string) => (IS_WIN && !/\.exe$/i.test(name) ? `${name}.exe` : name);

/** Windows' standard folders (from the environment, with the usual defaults). */
export function winDirs() {
  const home = os.homedir();
  return {
    localAppData: process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"),
    appData: process.env.APPDATA || path.join(home, "AppData", "Roaming"),
    programFiles: process.env.ProgramFiles || "C:\\Program Files",
    programFilesX86: process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
    systemRoot: process.env.SystemRoot || "C:\\Windows",
  };
}

/** Runs a Windows PowerShell script (5.1 ships with every Windows 10 and 11): hidden, no profile. Values go in
 *  through environment variables and stdin, never into the script text, so nothing can be injected. */
export function powershell(script: string, opts: { env?: Record<string, string>; input?: string; timeout?: number } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], {
      env: { ...process.env, ...opts.env },
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => proc.kill(), opts.timeout ?? 30_000);
    proc.stdout.on("data", (d: Buffer) => (out += d.toString()));
    proc.stderr.on("data", (d: Buffer) => (err += d.toString()));
    proc.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(err.trim().split("\n").filter((l) => l.trim()).pop() || `PowerShell exited with ${code}`));
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(opts.input ?? "");
  });
}
