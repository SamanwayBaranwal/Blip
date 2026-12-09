import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config, setEnv } from "./config.js";

// Connecting Telegram from the setup screens, without Terminal or .env editing:
//   1. the person makes a bot with BotFather and pastes its token;
//   2. Blip checks it and shows a one-time link (t.me/<bot>?start=<code>, also as a QR code);
//   3. tapping Start in Telegram sends "/start <code>" to the bot, which proves who the owner is
//      (only that Telegram account can ever use the bot), and Blip saves the token and the owner's id,
//      gives the bot Blip's face and a description, says hello, and restarts so Telegram turns on.

const API = () => process.env.BLIP_TELEGRAM_API ?? "https://api.telegram.org"; // BLIP_TELEGRAM_API: a fake Telegram for tests
export const TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{30,}$/;
const PAIR_MINUTES = 15;

type TgError = Error & { code?: number };
async function call<T>(token: string, method: string, body?: Record<string, unknown> | FormData): Promise<T> {
  const init: RequestInit = body instanceof FormData ? { method: "POST", body } : body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {};
  const res = await fetch(`${API()}/bot${token}/${method}`, { ...init, signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
  if (!res) throw new Error("Couldn't reach Telegram. Check the Mac's internet connection.");
  const json = (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as { ok: boolean; result?: T; description?: string; error_code?: number };
  if (!json.ok) throw Object.assign(new Error(json.description ?? "Telegram refused."), { code: json.error_code ?? res.status }) as TgError;
  return json.result as T;
}

type Pending = { token: string; username: string; name: string; code: string; offset: number; photo: boolean; expires: number };
let pending: Pending | undefined;

export const telegramConnected = () => !!(config.telegramToken && config.ownerId);

/** Step 2: checks the BotFather token and returns the one-time link the owner taps in Telegram. */
export async function startTelegramPairing(raw: string, opts: { photo?: boolean } = {}) {
  const token = raw.trim().replace(/^bot/i, "");
  if (!TOKEN_RE.test(token)) throw new Error("That doesn't look like a BotFather token. It looks like 123456789:AAF… (numbers, a colon, then letters). Copy the whole line.");
  let me: { username: string; first_name: string };
  try {
    me = await call(token, "getMe");
  } catch (error) {
    const code = (error as TgError).code;
    if (code === 401 || code === 404) throw new Error("Telegram doesn't know that token. Copy it again from BotFather, the whole line.");
    throw error;
  }
  if (token === config.telegramToken && config.ownerId) return { username: me.username, name: me.first_name, already: true as const };
  await call(token, "deleteWebhook", { drop_pending_updates: false }).catch(() => {}); // a bot used elsewhere before may have one
  const code = crypto.randomBytes(6).toString("base64url"); // allowed in t.me start links: A-Z a-z 0-9 _ -
  pending = { token, username: me.username, name: me.first_name, code, offset: 0, photo: opts.photo !== false, expires: Date.now() + PAIR_MINUTES * 60_000 };
  return { username: me.username, name: me.first_name, code, link: `https://t.me/${me.username}?start=${code}` };
}

export const pairingLink = () => (pending ? `https://t.me/${pending.username}?start=${pending.code}` : undefined);

/** Step 3: looks for the owner's Start (or the code sent as a message). Called every couple of seconds by the app. */
export async function checkTelegramPairing(): Promise<{ connected: boolean; waiting: boolean; owner?: string; username?: string }> {
  const p = pending;
  if (!p) return { connected: telegramConnected(), waiting: false };
  if (Date.now() > p.expires) {
    pending = undefined;
    throw new Error("The link expired. Paste the token again for a new one.");
  }
  const updates = await call<{ update_id: number; message?: { text?: string; chat?: { type?: string }; from?: { id: number; first_name?: string; is_bot?: boolean } } }[]>(
    p.token, "getUpdates", { offset: p.offset, timeout: 0, allowed_updates: ["message"] },
  );
  for (const u of updates) {
    p.offset = u.update_id + 1;
    const m = u.message;
    if (!m?.from || m.from.is_bot || m.chat?.type !== "private") continue;
    const text = (m.text ?? "").trim();
    if (text === `/start ${p.code}` || text === p.code) {
      await finish(p, m.from);
      return { connected: true, waiting: false, owner: m.from.first_name, username: p.username };
    }
  }
  return { connected: false, waiting: true, username: p.username };
}

async function finish(p: Pending, owner: { id: number; first_name?: string }) {
  pending = undefined;
  await call(p.token, "getUpdates", { offset: p.offset, timeout: 0 }).catch(() => {}); // confirm, so Blip doesn't see the Start again
  setEnv("TELEGRAM_BOT_TOKEN", p.token);
  setEnv("TELEGRAM_OWNER_ID", String(owner.id));
  const avatar = path.join(config.webDir, "telegram-avatar.jpg");
  if (p.photo && fs.existsSync(avatar)) {
    const form = new FormData();
    form.append("photo", JSON.stringify({ type: "static", photo: "attach://avatar" }));
    form.append("avatar", new Blob([fs.readFileSync(avatar)], { type: "image/jpeg" }), "blip.jpg");
    await call(p.token, "setMyProfilePhoto", form).catch((e) => console.warn("Couldn't set the Telegram bot's picture:", (e as Error).message));
  }
  await call(p.token, "setMyDescription", { description: "Your own AI agent, living on your Mac. It browses, handles email, runs routines and asks before anything that matters. Only you can talk to it." }).catch(() => {});
  await call(p.token, "setMyShortDescription", { short_description: "Your own AI agent, running on your Mac." }).catch(() => {});
  const hello = `Connected${owner.first_name ? `, ${owner.first_name}` : ""}. This chat now reaches Blip on your Mac. Give me a few seconds to start up, then message me anything: text, voice notes, photos or files.`;
  await call(p.token, "sendMessage", { chat_id: owner.id, text: hello }).catch(() => {});
}

/** Turns Telegram off: removes the token and owner from .env (takes effect after a restart). */
export function disconnectTelegram() {
  setEnv("TELEGRAM_BOT_TOKEN", "");
  setEnv("TELEGRAM_OWNER_ID", "");
}
