import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import { buildHelper, helperPath } from "./native.js";

// The always-running input helper: mac-app/input.swift on a Mac (CoreGraphics), win-app/cmd/blip-input on
// Windows (SendInput). Both read the same one-line commands on stdin, with coordinates normalized 0..1, so a
// click costs a line of text instead of starting a program:
//   m x y · d l|r x y · u l|r x y · c l|r n x y · w dx dy · t <base64 text> · k combo · p

const BIN = helperPath("blip-input");
let helper: ChildProcess | undefined;
let trusted: boolean | undefined; // the Mac's Accessibility permission, as the helper sees it (Windows: always)

export function startInputHelper() {
  if (helper && helper.exitCode === null) return helper;
  if (!fs.existsSync(BIN)) return undefined;
  const proc = spawn(BIN, [], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  proc.on("error", () => {});
  proc.stdin.on("error", () => {});
  proc.stdout.on("data", (d: Buffer) => {
    const ready = /ready (\d)/.exec(d.toString());
    if (ready) trusted = ready[1] === "1";
  });
  proc.on("exit", () => {
    if (helper === proc) helper = undefined;
  });
  helper = proc;
  return proc;
}

/** Builds the helper if needed (Mac, source installs) and starts it. */
export const prepareInputHelper = () => buildHelper("input", "blip-input").then(() => startInputHelper());

/** Sends one command. False when there's no helper (the caller falls back, or reports it). */
export function sendInput(line: string): boolean {
  const h = startInputHelper();
  if (!h?.stdin?.writable) return false;
  h.stdin.write(`${line}\n`);
  return true;
}

export const inputHelperRunning = () => !!helper && helper.exitCode === null;
export const inputHelperBuilt = () => fs.existsSync(BIN);
export const inputTrusted = () => trusted;

export function stopInputHelper() {
  helper?.kill();
  helper = undefined;
}

/** Text for the helper's "t" command (it decodes base64, so any language and emoji survive). */
export const typeLine = (text: string) => `t ${Buffer.from(text).toString("base64")}`;
