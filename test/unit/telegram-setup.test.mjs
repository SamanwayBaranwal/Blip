import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { dist, tempHome } from "../helpers.mjs";

// Connecting Telegram from the setup screens: BotFather token → one-time Start link → saved, with Blip's face.
// A fake Telegram answers the Bot API calls, so nothing leaves this machine.
const home = tempHome();
const TOKEN = "123456789:AAFakeTokenForBlipTests_abcdefghijklmn";
const calls = [];
let updates = [];
const server = http.createServer((req, res) => {
  const [, bot, method] = req.url.match(/^\/bot([^/]+)\/(\w+)/) ?? [];
  let body = Buffer.alloc(0);
  req.on("data", (d) => (body = Buffer.concat([body, d])));
  req.on("end", () => {
    calls.push({ method, bot, type: req.headers["content-type"] ?? "", body: body.toString("latin1") });
    const send = (o) => res.end(JSON.stringify(o));
    if (bot !== TOKEN) return send({ ok: false, error_code: 401, description: "Unauthorized" });
    if (method === "getMe") return send({ ok: true, result: { id: 1, is_bot: true, first_name: "Jarvis", username: "jarvis_test_bot" } });
    if (method === "getUpdates") { const u = updates; updates = []; return send({ ok: true, result: u }); }
    send({ ok: true, result: true });
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
process.env.BLIP_TELEGRAM_API = `http://127.0.0.1:${server.address().port}`;
const tg = await import(dist("telegram-setup"));

test("a mistyped or unknown token gets a plain reason", async () => {
  await assert.rejects(tg.startTelegramPairing("hello"), /doesn't look like a BotFather token/);
  await assert.rejects(tg.startTelegramPairing("123456789:AAWrongTokenWrongTokenWrongToken12345"), /doesn't know that token/);
});

test("only the person who taps the one-time Start link becomes the owner; the bot gets Blip's face", async () => {
  const start = await tg.startTelegramPairing(` ${TOKEN} `);
  assert.equal(start.username, "jarvis_test_bot");
  assert.match(start.link, /^https:\/\/t\.me\/jarvis_test_bot\?start=[\w-]{8}$/);
  assert.equal(tg.pairingLink(), start.link);

  // a stranger, a wrong code and a group message don't pair
  updates = [
    { update_id: 10, message: { text: "/start", chat: { type: "private" }, from: { id: 666, first_name: "Stranger" } } },
    { update_id: 11, message: { text: "/start nope", chat: { type: "private" }, from: { id: 666, first_name: "Stranger" } } },
    { update_id: 12, message: { text: `/start ${start.code}`, chat: { type: "group" }, from: { id: 667 } } },
  ];
  assert.deepEqual(await tg.checkTelegramPairing(), { connected: false, waiting: true, username: "jarvis_test_bot" });

  updates = [{ update_id: 13, message: { text: `/start ${start.code}`, chat: { type: "private" }, from: { id: 4242, first_name: "Sam" } } }];
  const done = await tg.checkTelegramPairing();
  assert.deepEqual(done, { connected: true, waiting: false, owner: "Sam", username: "jarvis_test_bot" });

  const env = fs.readFileSync(path.join(home, ".env"), "utf8");
  assert.match(env, new RegExp(`^TELEGRAM_BOT_TOKEN=${TOKEN}$`, "m"));
  assert.match(env, /^TELEGRAM_OWNER_ID=4242$/m);

  const photo = calls.find((c) => c.method === "setMyProfilePhoto");
  assert.ok(photo, "the bot's picture is set");
  assert.match(photo.type, /multipart\/form-data/);
  assert.match(photo.body, /"type":"static","photo":"attach:\/\/avatar"/);
  assert.match(photo.body, /Content-Type: image\/jpeg/);
  const hello = calls.find((c) => c.method === "sendMessage");
  assert.match(hello.body, /"chat_id":4242/);
  assert.doesNotMatch(hello.body, /[\u{1F300}-\u{1FAFF}☀-➿]/u, "no emoji in Blip's own messages");
  assert.ok(calls.some((c) => c.method === "setMyDescription"));
  // the Start was confirmed, so the real bot won't see it again after the restart
  assert.match(calls.filter((c) => c.method === "getUpdates").at(-1).body, /"offset":14/);
  assert.equal(tg.pairingLink(), undefined);
  server.close();
});
