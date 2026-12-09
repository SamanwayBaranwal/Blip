import { createRequire, syncBuiltinESMExports } from "node:module";
import { promisify } from "node:util";
import { IS_WIN } from "./platform.js";

// Windows only: Blip runs in the background with no console, so every program it starts (ffmpeg, PowerShell,
// the input helper, Claude's engine…) would pop up its own black console window. This makes "hidden" the
// default for every way of starting a program, in Blip's code and in the libraries it uses. It must be the very
// first import of main.ts, so it runs before any module keeps its own reference to these functions.

type Fn = (...args: unknown[]) => unknown;

/** Adds windowsHide: true to a call's options (a caller's own setting wins). */
export function withHidden(fn: Fn, optionsAt: (args: unknown[]) => number): Fn {
  return function (this: unknown, ...args: unknown[]) {
    const i = optionsAt(args);
    const opts = args[i];
    if (opts && typeof opts === "object" && !Array.isArray(opts)) args[i] = { windowsHide: true, ...(opts as object) };
    else if (opts === undefined || opts === null || typeof opts === "function") args.splice(i, opts === null ? 1 : 0, { windowsHide: true });
    return fn.apply(this, args);
  };
}

// (command, options) and (file, args?, options?) shapes: the options come after an args array, if there is one.
export const afterArgs = (args: unknown[]) => (Array.isArray(args[1]) ? 2 : 1);

if (IS_WIN) {
  const cp = createRequire(import.meta.url)("node:child_process") as Record<string, Fn & { [promisify.custom]?: Fn }>;
  const hide = (name: string, optionsAt: (args: unknown[]) => number) => {
    const original = cp[name]!;
    const wrapped = withHidden(original, optionsAt) as Fn & { [promisify.custom]?: Fn };
    // promisify(execFile) / promisify(exec) use this to resolve { stdout, stderr }: keep it, hidden too.
    const custom = original[promisify.custom];
    if (custom) Object.defineProperty(wrapped, promisify.custom, { value: withHidden(custom, optionsAt) });
    cp[name] = wrapped;
  };
  for (const name of ["spawn", "spawnSync", "execFile", "execFileSync"]) hide(name, afterArgs);
  for (const name of ["exec", "execSync"]) hide(name, () => 1);
  syncBuiltinESMExports();
}
