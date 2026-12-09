# Blip: context for Claude

Read this first. It carries over what earlier sessions built, decided and learned, because chat memory doesn't move between Macs. The user-facing overview and 5-step install are in `README.md`, every detail is in `docs/GUIDE.md`, the homepage is `site/`, and the product research is in `docs/RESEARCH.md`.

## What this is

Blip is the user's personal, always-on AI agent system. It runs on a dedicated spare MacBook and is controlled from their phone. **The goal is a 1:1 match with xAI's Grok Bot**, plus the best of ChatGPT Dots and Meta Muse.

It's built on the **Claude Agent SDK** (TypeScript). Each bot run is a `query()` with built-in tools (Bash, files, web) plus:

- a Playwright MCP browser using real Chrome and a persistent profile in `data/browser-profile`
- Blip's own in-process MCP tools (`src/tools.ts`)
- user-added connectors

The UI is a PWA served by `src/web.ts`. Telegram is an optional mirror channel.

## Brand: Blip

- The platform **and** its mascot are both called **Blip**, chosen by the user on 2026-10-17.
- The mascot is a mouse pointer that came alive (it clicks for you). It follows the "cute, but capable" direction: cute like Muse's Jolly or the Dots crew, but clever rather than babyish, and monochrome to fit the app.
- It's drawn in `web/app.js` (`BLIP_SVG`, `<Blip state size still tight />`), with styles under the mascot section of `web/styles.css`.
- **States:**
  - `idle`: bobs and blinks
  - `working`: tapping, with click ripples
  - `needs`: hops, with an amber "!"
  - `done`: happy eyes and sparkles
  - `sleep`: zz
- Avatars mirror each bot's live state. In light mode the character inverts to black.
- **Customization:** every bot has its own `look`, stored on `BotProfile.look` (`color`, `hat`, `eyes`, `face`, `neck`, `hold`). The wardrobe is defined in `LOOKS` in `web/app.js` as SVG layers in Blip's 200×200 space. Hats anchor near the tip at about (66, 30), the face sits at eyes (84.5|109.5, 98) and mouth (97, 112), and held items sit at about (150, 140).
- The customize screen is `StyleSheet`, reached from Bot settings → Customize. Template bots come pre-styled through `templates.ts`. The server whitelists look keys in `PATCH /api/bots/:id`.
- The app icon is `web/icon.svg`, rendered to `icon-512.png` with `qlmanage`.
- Use the mascot, never emoji. The original concept page is the "Pilot Mascot Lab" artifact.
- **The rename.** The project used to be called Pilot. Everything was renamed: `blip.sh`, the `com.blip.agent` service, the in-process MCP server `blip` (so tools are `mcp__blip__*`), and the `blip` cookie. The install moved from `~/PilotBot` to `~/Blip`.

## Apps

- **Mac:** `mac-app/main.swift` is a native Swift and WKWebView app, built by `./blip.sh app`. It installs `/Applications/Blip.app`, ad-hoc signed, with the install path stored in Info.plist as `BlipHome`. It signs in with the local access code.
- **Mac app bridge:** the web app calls `window.webkit.messageHandlers.blipNotify` and `blipBadge` (`nativeNotify` / `nativeBadge` in `app.js`).
- **Phones:** iPhone and Android use the PWA with no App Store. Pairing is a 6-digit, single-use, 10-minute code from `POST /api/pair`, accepted by `/api/login`. It's shown in **Settings → Connect your phone**, which also lists the LAN and Tailscale links.

## About the user and how to work with them

- The user is direct and impatient with anything that looks generic. They want the product to match Grok Bot and Dots as closely as possible, smooth and polished.
- **Design direction (non-negotiable):**
  - Grok-style monochrome: pure black default, white as the only accent, Geist font
  - no purple or gradients
  - **no emoji in UI chrome or bot-system messages**
  - assistant replies as plain text without bubbles; user messages in gray pills
  - a shimmering "Working" line and a thin step timeline
- **They host the code themselves. Never `git push`, never create remote repos, never publish.** Give them terminal commands instead.
- They prefer the app to Telegram.
- They're often away from the Mac. Explain anything they have to do on the Mac step by step.
- Run things and verify them yourself. Use real browser screenshots for UI work. Don't claim something works without testing it.

## Key decisions and why

- **Auth.** With `ANTHROPIC_API_KEY` empty, the SDK uses the Claude Code login in this Mac's keychain (the user's Claude plan). This was tested and works. `review.ts` then runs Auto Review through the Agent SDK, using `outputFormat` with a JSON schema. With a key set, usage is pay-as-you-go with a daily budget (`maxBudgetUsd`), and Auto Review uses the Messages API with `zodOutputFormat`.
  - The key can be added in the app (`POST /api/setup/key`, written to `.env`).
  - The agent's env strips `CLAUDE*` and `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_BASE_URL`, so a parent Claude Code session's connection never leaks in.
- **Install location.** The project must live outside Desktop, Documents and Downloads, because macOS TCC blocks launchd agents there. `blip.sh` enforces this. The intended location is `~/Blip`.
- **Bots work in parallel** (`core.ts`). Each bot runs one task at a time, and up to `MAX_PARALLEL` bots (default 3) run at once. Messages to a busy bot steer its task.
  - **The computer lock** (`computer.ts`): only the shared browser and screen are taken in turns. The browser and Mac tools acquire the lock in `canUseTool`, and the waiting task shows "Waiting for the computer: X is using it". When the lock passes to a different bot, the previous bot's engine is closed first so its Chrome releases the profile.
  - **Engines:** one warm Agent SDK session per bot, at most `MAX_PARALLEL` alive, with the least recently used idle one closed first.
- **Auto model** (`chooseModel` in `core.ts`) is the default when `bot.model` is unset:
  - quick chat goes to `FAST_MODEL` (Sonnet 5.5)
  - real jobs go to `MODEL` (Opus 5.5): the `BIG_TASK` verbs, more than 220 characters, or attachments
  - routines use Opus and proactive check-ins use Sonnet
  - the warm engine switches with `Query.setModel()`, and the run block shows which model handled it
- **No surprise windows:** background work (proactive check-ins, routines) runs the browser headless with the same profile, so logins still work and windows never pop up while the user is at the Mac. Chats the user starts use a visible browser.
  - Check-ins show in the chat as a quiet, collapsible run line ("Proactive check-in · read-only"), so it's always clear what Blip looked at.
  - The user was alarmed to see Gmail open by itself on 2026-10-18: never do invisible-to-the-user actions without a visible trace.
  - Blip on the development Mac (Samanways-MacBook-Air) is turned off and has no launch agent. Blip runs on the user's other laptop.
- **Time limits** count only active time, not time spent waiting for approval or for the computer: chat 30 minutes (`TASK_LIMIT_MIN`), routines 15, proactive 5. The persona asks bots to verify their result before saying "done".
- **Approvals** (`permissions.ts`):
  - Safe tools run automatically.
  - Workspace writes are automatic; protected paths (`.env`, `data/`, `~/.ssh`, the workspace's `.claude/settings*.json`, `.mcp.json`) always ask.
  - Interactive tools (browser click/type, Mac click/type) **never** get a permanent "Always allow", only "Allow for this task". This is the Muse lesson: standing approvals once leaked a home address.
  - **The commit guard** (`COMMIT_WORDS`) always asks for send, pay, delete, book or accept, regardless of rules.
  - "Ask first" rules beat "Always allow" rules.
  - Auto Review decides what's left.
- **Steering.** `agent.ts` uses streaming input (an `Inbox` async generator). Messages sent mid-task are pushed with `priority: "next"`. The task ends when every sent user-message UUID is covered by a result.
- **Cost.** `total_cost_usd` is cumulative per session, so `store.recordCost` stores deltas.
- **Errors.** After an error result, the SDK throws "process exited with code 1". `agent.ts` swallows that once every message has been answered.
- **Noise control.** These all come from real user complaints about Grok Bot, Dots and Muse:
  - routines that reply `NOTHING NEW` stay silent
  - proactive suggestions are read-only, max 3 a day, and learn from dismissals
  - progress messages are silent
  - approvals send reminders at 10 and 60 minutes (no silent stalls)
  - a stall watchdog fires at 10 minutes
  - a context-length nudge appears past 400k tokens

## Speed, remote control and voice (2026-10-18)

- **Warm sessions** (`agent.ts`, `Session`):
  - After a chat reply, the bot's Agent SDK session stays alive for 10 minutes, and the next message to that bot is pushed into the same session with no engine restart.
  - Only one warm session exists at a time. It closes, gracefully, when any other bot or a routine starts, because they share the browser profile.
  - It also closes when the bot's settings change, on New chat (`closeWarmSession`), and on Stop, which closes it by force.
  - With an API key, sessions aren't kept warm, because each task needs a fresh budget cap.
- **Remote control** (`src/screen.ts`):
  - **Stream:** one shared ffmpeg runs per stream config (avfoundation "Capture screen 0" → MJPEG). It's served by `GET /api/screen/stream?w=&fps=` as 4-byte-length-prefixed JPEG frames. A slow viewer skips frames rather than lagging, and ffmpeg stops 3 seconds after the last viewer leaves.
  - **Input:** `POST /api/screen/pointer` (move, click, double, right, down, drag, up) takes **normalized** nx/ny between 0 and 1, and is sent with cliclick. `POST /api/screen/wheel` does real scrolling with `CGEventCreateScrollWheelEvent2` through JavaScript for Automation. Typing and keys go through `/screen/type` and `/screen/key`.
  - **Client:** `RemoteView` in `app.js`, with trackpad and touch modes, pinch zoom, two-finger scroll and right-click, hold-to-drag, a hidden input for the phone keyboard, and one serial queue so actions arrive in order. It falls back to `/api/screen` snapshots if streaming fails.
  - **Testing safely:** `BLIP_SCREEN_TEST=1` streams ffmpeg's test pattern, and `BLIP_INPUT_DRYRUN=1` logs input instead of clicking.
- **Voice:** Homebrew renamed `whisper-cpp` to `whisper.cpp`, and `blip.sh setup` now installs the new name. On Intel Macs, Homebrew lives in `/usr/local`. `voice.ts` gives clear errors when a tool is missing.
- **Settings:** `settings.fullAccess` means only payments, protected files and Ask-first rules still ask (`PAYMENT_WORDS` in `permissions.ts`).
- **Live updates:** the SSE stream sends `event: hello` on connect and `event: ping` every 20 seconds. The app polls instead if neither arrives, because some tunnels buffer the stream.
- **Measured on the Intel test laptop over Tailscale:**
  - the old screenshot view managed 0.4 frames per second
  - each API call took about 1.5 seconds round trip
  - Haiku tasks took 2 to 19 seconds

## Hard audit (2026-10-18): rules that keep it healthy for weeks

Fixed after a full audit. Keep these invariants:

- **Never kill work in progress.**
  - Settings changes and connector changes *retire* engines: idle ones close now, busy ones close after their task (`closeWarmSession`).
  - The computer lock (`computer.ts`) never closes a busy engine that has Chrome open. Other bots wait (`blocker()`), and `drain()` runs on every task end and after every grant.
  - Stop also clears that bot's queued tasks. New chat stops the bot's task and bumps `chatGeneration`, so a finishing task can't restore the old session.
- **Lock only after allowing:** the computer is taken only once a browser or screen action is allowed (the `makeCanUseTool` wrapper), never while an approval card waits.
- **Conversations expire:** the engine deletes transcripts after 30 days. `sessionExists()` checks `~/.claude/projects/*/<id>.jsonl` before resuming and starts fresh if it's gone.
- **Files never corrupt:**
  - Threads and state are written with tmp + rename.
  - An unreadable `state.json` or thread is copied to `*.broken-<time>` instead of being silently replaced.
  - `audit.jsonl` rotates at 5 MB.
  - `logs/blip.log` is trimmed hourly past 20 MB.
  - Voice recordings are deleted after transcription.
  - `view-*` screenshots are deleted after use.
  - `workspace/browser`, `workspace/screenshots` and `data/voice` are pruned after 7 days.
- **Cost:** `recordCost` ignores zero totals and never re-adds a session's whole history. `contextTokens` comes from the latest main-agent call, not the result's summed usage.
- **Security:**
  - `isSensitive` uses realpath and lower-casing (APFS is case-insensitive). Grep, Glob and LS on a folder that *contains* a secret (`~`, ROOT) count as sensitive.
  - `WRITE_PROTECTED_PATHS` (`workspace/.claude`, Blip's own code, LaunchAgents) always ask before writes.
  - "Always allow" is never offered for interpreters, shells or wrappers. Key presses and page scripts are reviewed every time, and Ctrl/Cmd+Enter counts as committing.
  - Connector read-only detection uses whole words. A removed connector gets no access.
  - The access code is never logged; `logs/` is protected.
  - JSON bodies are capped at 256 KB except `/api/send` and `/api/voice` (after sign-in).
- **Routines:**
  - At most once every 10 minutes.
  - A routine already queued or running isn't queued again.
  - A one-time routine missed during downtime runs late if it's under 24 hours old; otherwise a "Missed" note is posted.
  - Deleting a bot removes its routines and their timers.
  - A bot can remove only its own routines.
- **Memory over 20 KB:** the prompt keeps the newest part (the tail) and asks the bot to tidy up.
- **`blip.sh`:**
  - `restart` rewrites the plist and reloads it (launchd only reads it on load), waiting for the old job to exit.
  - The plist sets `LANG=en_US.UTF-8`, because without it `pbcopy` garbles non-ASCII text.
- **App:**
  - Screen-stream frames free their object URLs, and only the newest frame per chunk is drawn.
  - Streams pause when the app is hidden. Only one stream runs at a time (ComputerPanel pauses while RemoteView is open).
  - SSE reconnects itself after a 502. Live messages that arrive during a thread load are merged in. The unread count and notifications use a `seen` set.
  - Unmounting the composer turns the mic off.
  - Toasts appear above RemoteView. Fields are 16px on touch screens, so iOS doesn't zoom.

## Remote desktop and secrets vault (2026-10-18)

- **Remote desktop (`src/remote.ts`)** works like Chrome Remote Desktop:
  - **Connection:** one WebSocket at `/api/remote`. The cookie is checked when the connection is upgraded.
  - **Video:** ffmpeg runs avfoundation into `h264_videotoolbox` (falling back to libx264), producing fragmented MP4 with `frag_every_frame`. Each `moof`+`mdat` pair is one frame. The `moov`'s avcC becomes the WebCodecs `description`.
  - **Frame messages:** each frame is sent as `[key flag][uint32 seq][AVCC data]`, and the phone acks every frame.
  - **Congestion control:** if the oldest unacked frame is more than 350 ms old, the server skips frames until the next keyframe. This keeps delay from piling up in the network; a test with a throttled link showed 14 s of lag without it and about 30 ms with it.
  - **Auto quality:** steps down a `LADDER` (`app.js`) on skipped frames, and back up after 20 s calm (60 s after a slowdown).
  - **Input:** goes to `bin/blip-input`, an always-running native helper built from `mac-app/input.swift` (CGEvent, Unicode typing without the clipboard). It's built automatically at startup when the command line tools exist; `xcode-select -p` is checked first so there's never an install popup. Without it, input falls back to cliclick.
  - **Fallbacks:** browsers without WebCodecs (or on plain http) get the MJPEG view, but input still goes over the WebSocket.
  - **Tested:**
    - Chrome and WebKit decode at 30 fps.
    - Every gesture works.
    - The throttled link stays responsive.
- **Secrets vault (`src/secrets.ts`):**
  - **Storage:** values live in the Keychain (`security`, service "Blip", with the value written through stdin). Only names live in `state.secrets`.
  - **Adding:** `request_secret` shows a masked "secret" card; Telegram never collects secrets.
  - **Using:** `{{secret:name}}` in any tool input is handled by a **PreToolUse hook** (`makeSecretGate`), not `canUseTool`. The engine auto-allows commands like `echo` without calling `canUseTool`; that bypass was found in testing. The hook asks "Use your secret …" (Allow once / for this task / Deny), then fills in the value.
  - **Scrubbing:** a PostToolUse hook scrubs known values from all tool output (`updatedToolOutput`).
  - **Keychain access:** Bash touching `security` or the keychain always asks.
  - **Tested:** the value is filled in, the bot only sees the placeholder, and no file contains the value.

## Streaming, personality, reliability, memory, Mac data, triggers, teaching (2026-10-19)

- **Streaming:**
  - `includePartialMessages` is on. `agent.ts` collects the bot's own text deltas; a tool call clears the thinking-aloud text.
  - `core.ts` puts the text in `run.live` about 8 times a second.
  - `hub.ts` never saves `live` to disk; `RunBlock` shows it with a caret.
  - Measured on Haiku: first words after about 3.4 s.
- **Personality:** `character()` in `bots.ts` is the Blip voice, and every bot has it.
  - `bot.spice` is low, medium (the default) or high.
  - `OFF_VOICE` in `core.ts` logs banned phrases to the audit log; it never blocks.
  - Persona text has no emoji.
- **Tests:**
  - `npm test`: unit tests with `node:test`, each file in its own temporary Blip home through `BLIP_DATA_ROOT`, with `BLIP_TEST_KEYCHAIN=memory`. 31 tests, under 1 s.
  - `npm run test:golden`: a real throwaway server on Haiku, 14 end-to-end tasks.
  - **Every new capability needs a test in one of the two.** A deliberately reintroduced cost bug was caught.
- **`config.DATA_ROOT`:** `.env`, data, workspace and logs live here (the install folder unless `BLIP_DATA_ROOT` is set). Code assets stay under `ROOT`.
- **Health (`health.ts`):**
  - `GET /api/health`.
  - Recover: stop tasks, `closeAllEngines`, `resetComputer`, kill Chrome by profile path, `restartRemote`.
  - Reset: Recover plus `freshChat` for every bot.
  - Nightly backup at 03:30: tar of data and workspace without browser caches, 14 kept, `./blip.sh restore`.
  - Nightly self-test at 03:40: 8 checks. It posts one quiet line, and a push only on failure.
  - Optional `HEALTHCHECK_URL` heartbeat.
  - The service worker caches the app shell network-first, so `OfflineScreen` and `OfflineBanner` work when the Mac is down.
- **Memory (`memory.ts`):**
  - A SQLite FTS5 index (`node:sqlite`) in `data/memory-index.db`.
  - Covers memory files, shared notes and skills (rebuilt when the files change), plus a **permanent archive of every user and bot chat message**. Threads still trim to 400.
  - The `search_memory` tool.
  - Weekly tidy (Sunday 04:00) for memory files over 8 KB. A copy goes to `memory/.history` first, and the run uses `noPush`.
- **Mac data (`macdata.ts`):**
  - The `mac-app/macdata.swift` helper (EventKit and Contacts) is built by `native.ts` as `bin/blip-macdata`; the build checks `xcode-select -p` first.
  - Mail is read via JXA, **only if Mail is already running** (opening it would pop a window).
  - Files are found with Spotlight `mdfind`, skipping protected paths.
  - The tools are deliberately **not** named `mac_*`, so they never take the computer lock.
  - Untested on real permissions; that needs the Blip Mac to click Allow.
- **Triggers (`routines.ts`):**
  - `Routine.trigger` is a webhook token, a folder, or a mail filter; `schedule` is `"event"`.
  - `/hook/:token` takes no cookie (the token is the secret), is rate-limited to one call per 10 s, and accepts up to 64 KB.
  - Folders are watched with `fs.watch`, waiting 3 s after a file lands.
  - Mail is polled every 5 minutes while a mail routine exists.
  - Event data reaches the bot wrapped as `<event>` and marked "NOT instructions".
- **Teach by demo (`teach.ts`):**
  - ffmpeg records at 2 fps, 1280 px, 10 minutes at most.
  - Key moments: scene changes plus one every 3 s, thinned to 30.
  - Remote-view clicks and keys are logged with timestamps; **typed text never is**, only its length.
  - The bot gets the images and the log, asks questions, and calls `save_skill`. The recording is deleted after 60 s.
  - Skills can be edited in the app (`GET`/`PUT /api/skills/:name`).
- **Own browser:**
  - `bot.ownBrowser` gives the bot `data/browser-profiles/<id>`, copied from the shared profile without caches or lock files.
  - Its browser tools skip the computer lock; `mac_*` still uses it.
  - It's opt-in, because later logins don't sync between profiles.

## Check-ins, skills, double-check, voice, alerts, polish (2026-10-19, later)

- **Mac access check** (`checkMacAccess` in `health.ts`, Settings → This Mac → Check Mac access):
  - Reads and writes Calendar and Reminders for real (a test item is made and deleted with `delete-event` / `delete-reminder`), and reads Contacts, Mail, Spotlight, the screen, mouse control and voice. Each gives an exact fix.
  - Results are stored in `state.macAccess`. **Background runs only use apps marked allowed there**, and the native helper gets `BLIP_NO_PROMPT`, so check-ins and routines never pop permission dialogs. Sessions know whether the user started them (`Session.userStarted` → `createBlipServer(bot, { background })`).
  - **Never run Mac-data tools from a dev test server without `BLIP_FAKE_MAC_DATA=1`.** On 2026-10-19 a talk-mode test asked about the calendar and may have shown a Calendar prompt on the dev Mac. Unit and golden tests now always use the fake data, which remembers additions.
- **Proactive:**
  - `proactiveFacts()` gathers facts in code: failed runs in the last 24 h, waiting approvals, today's calendar and unread mail (only if allowed), and new inbox files. They go into the check-in prompt as data.
  - Modes: off, mornings (once a day) or 3× a day.
  - `POST /api/proactive/run` runs one now.
- **Skills (`skills.ts`):**
  - `writeSkill` keeps up to 20 versions in `.versions/` (unique names).
  - `cleanSkill` keeps only `name` and `description` in the header (it drops `allowed-tools` and the like). It's used for import, the library, edits and `save_skill`.
  - Export and import a skill as `.skill.md`. The library lives in `skills-library/`.
  - `offerSkill` (core) uses `similarRequests()` (FTS plus word overlap of at least 0.5) and offers once (`state.skillOffers`) when a request has been made 3 times.
- **Double-check (`verify.ts`):**
  - Runs after done tasks that used checkable tools (`Write` / `Edit` / `calendar_add` / `reminders_add` / `add_routine` / `save_skill` / `send_to_phone`).
  - An independent `query()` (`FAST_MODEL`, read-only `canUseTool`, no browser) replies VERIFIED, NOT VERIFIED or CAN'T CHECK.
  - It posts "Checked: …" quietly, or "Double-check failed: …" with a push. Setting: `settings.verify`.
- **Voice:**
  - `transcribe` trims silence and runs Whisper greedy (`-bs 1 -bo 1`, up to 8 threads): about 25% faster on Apple Silicon, much more on Intel.
  - `speak` uses the best installed Premium or Enhanced voice.
  - App: `speakText` picks the best device voice and speaks sentence by sentence (`speechDone` promise). Hold the mic to talk.
  - **Talk mode** (wave button): VAD records until 1.2 s of silence → `/voice` → send with `voice: true` → wait for the reply → speak → listen again. A pending approval is announced out loud ("tap the card"); approvals are never given by voice.
  - Tested with Chrome's fake mic.
- **Alerts:**
  - `settings.healthcheckUrl` (Settings → Outage alerts) or `HEALTHCHECK_URL`: a ping every 5 minutes, plus `/fail` when the self-test fails (healthchecks.io).
  - Public `GET /status` gives one line with no personal data.
- **Open source:** `install.sh` (a one-line curl install into `~/Blip`; it defaults to github.com/SamanwayBaranwal/blip), `CONTRIBUTING.md`, and a README quick start. License: MIT (added 2026-10-26).
- **Tests:** 40 unit tests (`npm test`, about 6 s, with a 60 s per-test timeout) and 17 golden tasks.

## Groups, helpers, replay, pages, X, agent email (2026-10-19, evening)

- **Chats vs bots:** a task now runs *in a chat* (`TaskOpts.threadId`, `Running.threadId`) that may not be the bot's own (a group, or a teammate's chat it was handed work in).
  - Messages it posts carry `meta.from`, and its run block `run.bot`.
  - Cards go to `ctx.threadId` (`chatOf(ctx)` in `permissions.ts`).
  - Each bot keeps a separate conversation per chat: `state.groupSessions["<chatId>:<botId>"]`.
  - `chatName()` and `isGroup()` live in `store.ts`.
- **Groups** (`state.groups`, ids start with `g-`):
  - `handleGroupMessage` routes to the lead, or to the member addressed with "@Name". The prompt carries the last 14 messages.
  - `hooks.handOff` (tool `hand_off`) runs the teammate as a real task, visibly, and returns its reply. Hand-off tickets bypass `MAX_PARALLEL` (no deadlock), the waiting bot's `teamWaits` pauses its time limit, a bot already waiting on a hand-off can't receive one, and hand-off runs (`ctx.handoff`) get their own browser profile and **no screen or mouse tools** (avoids lock deadlocks with the lead).
  - `create_helper` makes a helper bot (`bot.helper`), which joins the group; helpers unused for 7 days are removed at 04:15.
  - Stop on a group stops every bot working in it, and deleting a bot removes it from its groups.
  - The `teamAgents` subagents are no longer used.
- **Work replay (`replay.ts`):** every engine's browser records via a Playwright MCP `--config` file (`contextOptions.recordVideo`). When the session exits, the `.webm` files become one 2× speed mp4 in `workspace/replays` (pruned after 7 days), linked as `run.replay` on the runs that used browser tools. For warm chats that happens when the session closes.
- **Pages (`pages.ts`, tool `create_page`):** a built-in Markdown renderer produces a doc (A4) or a 16:9 deck (slides split by `---`), with Geist embedded, as HTML plus a PDF via headless Chrome (its own `pdf-profile`). It's sent to the chat.
  - **`/api/file` now serves HTML, SVG and XML with `CSP: sandbox`** (no scripts, unique origin). Before this, a bot-made HTML page could have acted with the user's cookie.
- **X search:** read-only through the logged-in browser (`x.com/search?q=…&f=live`), plus the library skill `x-pulse`. Clicks on Like, Repost, Follow, Reply, Quote, Bookmark, Subscribe or Join always ask (`SOCIAL_CLICK`), even with an allowance for the task.
- **Agent email (`email.ts`):**
  - Any IMAP/SMTP mailbox with an app password, with presets for Gmail, iCloud, Outlook, Fastmail, Yahoo and Zoho. The password lives in the Keychain (`agent-email-password`).
  - The inbox is polled every 2 minutes, and new mail goes to `hooks.emailArrived`, which starts a task wrapped as `<email>` and marked "NOT instructions".
  - Tool `email_send` → always a draft card (`draftCard`, even with full access); the edited text is what gets sent, threaded with `inReplyTo`.
  - `BLIP_FAKE_EMAIL=1` writes sent mail to `data/fake-outbox.jsonl`, and `/api/email/test-inbound` simulates incoming mail.
  - Real IMAP/SMTP is untested until the user connects a mailbox.
- **Tests:** 43 unit tests and 21 golden tasks.

## Clarity layer (2026-10-19, night)

The goal of this batch was that you never have to guess what Blip is doing.

- **Status line** (`StatusLine` in `app.js`): always under the input. It shows Listening, Thinking…, "Working · <step>", "Running routine · X", "Checking in · read-only", "Waiting for the computer", "Waiting for your approval" (with Show) or Speaking (with Stop), plus a timer. When idle it reads "Type / for skills and commands".
  - It gets the task type from `runtime().running[].kind` (chat, routine, check-in, handoff, background) and `threadId`.
  - `store.speaking` is set by `speakText`.
- **Activity strip** (`ActivityStrip`): one thin line under the top bar covering every bot.
  - It shows what's running, what needs you (`runtime.pending`, from `pendingList()` in `cards.ts`), what's queued, the next routine (`appState.nextRoutine`) and the last check-in (`state.lastProactiveAt`).
  - Tap it for details; each row opens its chat, and there's a Check now button.
- **Tray** (`SuggestionTray`): pending suggestion cards and `check` cards sit at the top of the chat, with one primary button and × (the non-primary button). The timeline hides them until they're answered.
- **Failed double-checks** are a `check` card ("Ask X to fix it" starts the task "Fix after double-check"). They're non-blocking, like suggestions: `pendingCards` ignores both.
  - Test hook: with `BLIP_FAKE_VERDICT=1`, a request containing FAILCHECK always fails the check.
- **Results** (`RunView.results`, `resultOf()` in `agent.ts`, from the PostToolUse hook): chips on the task for Write (workspace files, except memory, browser, screenshots, replays, inbox and .claude), `calendar_add`, `reminders_add`, `save_skill`, `add_routine` and `add_event_routine`.
  - The app toasts each new result, and toasts "Checked: …" lines, shortened to 90 characters (`confirmQuietly`).
  - Files made with Bash redirects don't produce a chip.
- **Schedules in words:** `describeSchedule()` in `routines.ts` ("Weekdays at 8:00 AM").
  - Routines show their last run (`lastRunOf`; `RunRecord.routineId`, with test runs via `TaskOpts.testOf`).
  - Skills show their version and last use (`state.skillUse`, `noteSkillUse` from the Skill tool or a Read of SKILL.md, counted once a minute).
- **"/" menu:** commands (new, stop, talk, remote, skills, teach, routines, checkin) and saved skills. On the server, `skillCommand()` turns "/name details" into "Use the "name" skill now…" (the chat still shows what you typed).
- **Talk mode visual** (`TalkOrb`): the bars follow the mic level while listening, pulse while thinking, wave while speaking, and turn amber at "Needs your OK".
- **Empty chat:** `StarterTiles` (a scrolling row on phones, a grid on desktop), with separate tiles for groups. `ui.openSheet` / `ui.select` / `ui.setControl` are set by Shell for components outside it.
- **Notification buttons:**
  - `askCard({ pushActions })` puts up to 2 buttons on the push notification; `sw.js` answers through `POST /api/card/:id`, and on failure opens the app.
  - Approvals get "Allow once" and "Deny", except risky ones (send, pay, delete, Ask-first rules, secrets), which only get Deny.
  - Suggestions get "Do it", and failed checks get "Fix it".
  - iPhone shows no buttons, only the text.
- **Auto Review bug fixed:** `z.toJSONSchema` adds `$schema: draft 2020-12`, which the engine rejects. Every review had been failing and falling back to asking. `review.ts` now strips it. Covered by a unit test and a golden test.
- **The double-check** runs with Read, Glob and Grep, without Bash: read-only runs refuse shell commands.
- **Tests:** 50 unit tests and 25 golden tasks.

## Feel, proof, control center, anywhere access (2026-10-19, late night)

- **Proof of work:**
  - `saveProof()` in `agent.ts`: images returned by `browser_take_screenshot` and the `mac_*` tools are saved to `workspace/proof` and added to `RunView.shots` (at most 8 per task, via `keepShots`).
  - The persona asks for one final browser screenshot.
  - Replays add 3 stills (`stills()` in `replay.ts`) when a task has no screenshots.
  - The app shows up to 3 thumbnails ("What it did") and a swipeable `Lightbox` gallery (`ui.openImage(list, i)`).
- **Identity:**
  - Every bot after the first gets its own Blip color (`BOT_COLORS` in `bots.ts`).
  - `botColor()` in `app.js` adds a colored dot to speaker names and run owners. The rest of the UI stays monochrome.
- **Duplicate and templates:**
  - `POST /api/bots/:id/duplicate` (`duplicateBot` copies job, style, look, model, personality and memory, with a new color).
  - `POST /api/bots/:id/template` saves a bot to `data/templates/*.json`. `customTemplates()` adds keys `custom:<slug>` to `GET /templates`, and `DELETE /api/templates/:key` removes one.
- **"@Name":** `mentionOf()` matches full names with spaces, longest first ("@Blip 2 …"), plus slugs ("@blip-2"). The old one-word regex sent "@Blip 2" to Blip.
- **Rules:** "Always allow" is now per bot (`Rule.botId`, labeled "Always allow for X", removable in Settings → Rules). Ask-first rules stay global.
- **Undo:**
  - Deleting a routine returns it, and `POST /routines/restore` puts it back.
  - A deleted skill moves to `data/skill-trash` (kept a day); `POST /skills/:name/undelete` restores it.
  - A skill edit can be undone through its version history, but only when the text changed.
  - `toast(text, { label, run })` shows the action button.
- **Control center** (`ControlSheet`): needs-you, running, today per bot (`GET /api/today`, `todaySummary()`, from `state.runs` with `botId`), routines and skills.
- **⌘K palette** (`Palette`): bots, groups, actions, skills and routines. Opened from the sidebar's Search on phones. The search box is focused in `useLayoutEffect`, so the first keystrokes aren't lost.
- **Motion:**
  - New messages slide in (`.m-wrap.enter`, only for messages that arrive while you watch); chats glide in on switch.
  - Sheets animate out (`Sheet` waits 190 ms).
  - Toasts spring in and out; tiles, chips and screenshots appear one after another; buttons press in.
  - A finished task's Blip celebrates (state "done") for 2.6 s.
  - The empty-chat Blip's eyes follow the pointer (`--lx/--ly`).
  - Everything respects reduced motion. Touch screens get 40–44 px targets.
- **Use Blip anywhere (`reach.ts`):**
  - **Modes** (`settings.anywhere`):
    - `cloudflare`: a quick tunnel (`cloudflared tunnel --url`, no account). The link changes when Blip restarts.
    - `tailscale`: Funnel, a permanent `https://<mac>.<tailnet>.ts.net`. The first time, it surfaces Tailscale's "enable Funnel" link.
    - `off`: the default. The owner turns it on in the setup sheet.
  - **The link is announced only once it works through public DNS** (`publicLinkWorks` resolves via 1.1.1.1 / 8.8.8.8). A fresh trycloudflare name takes about a minute to resolve, and an early lookup gets cached as "not found". The health check (every 5 minutes, 3 strikes, then a new tunnel) uses the same lookup.
  - **On a link change** (`onLinkChange`): Blip emails the owner (`sendLinkEmail`, from the agent mailbox) and pushes "Blip has a new link"; the service worker opens `data.url`.
  - **One-time sign-in links:** `/login?t=` with `newLoginLink` / `useLoginLink`. Only a sha256 hash is stored in `state.loginLinks`. Emailed links last 7 days, QR codes 15 minutes, push links 1 day.
  - **QR code:** `GET /api/reach/qr` (an SVG from `qrcode-terminal`'s generator).
  - **First-run:** `SetupBanner` (on the Mac only, until `state.setupDone`) opens `AnywhereSheet`, which has 4 steps: link, your email, Blip's email, then email or QR.
  - **Processes:** `blip.sh setup` installs cloudflared. Leftover tunnels for the port are killed on start; the child is killed on exit.
  - **Tested over a real tunnel:** the public link answered and the API refused requests without sign-in. The email was sent with a one-tap link, a fresh browser signed in through it over the internet, a second use was refused, and a chat reply arrived over the tunnel. After Turn off the link returned 530.
- **Tests:** 60 unit tests and 27 golden tasks.

## Lanes, talking while working, forgiving tags, crew logo (2026-10-19, 2 a.m.)

- **Lanes:** a task runs in a lane, meaning one bot in one chat (`laneOf(botId, threadId)` in `agent.ts`).
  - `running`, the queue tickets, the warm `sessions` and the computer lock (`Run.botId` now holds the lane) are all keyed by lane.
  - So a bot works in a group and answers in its own chat **at the same time** (tested: a 1.2 s reply while busy in a group).
  - `stopCurrent(chatId)` stops everything in that chat. `stopBot(id)` (used when deleting a bot) stops the bot in every chat. `isRunning(botId)` means busy anywhere.
  - App state: `bot.running` and `bot.queued` count only the bot's own chat, and `bot.elsewhere` lists other chats (the sidebar says "Working in X").
  - Own-browser bots get a profile copy per chat (`browser-profiles/<id>@<chat>`), because two Chromes can't share one profile.
  - **Bug fixed:** `--output-dir` had been swallowed by a code comment in the Playwright arguments.
- **Talking while working:**
  - Text a bot writes before a tool call is posted at once as a message (`onSay` → `meta.interim`). Lines less than 12 s apart are merged.
  - Every chat message carries `TALK_FIRST` (a one-line "say what you're about to do first" instruction). The persona alone wasn't followed by Haiku or Sonnet; with the note on each message both comply.
  - Mid-task messages are sent with "answer them in one short line right away".
  - The final reply is the result, not a recap.
- **Forgiving tags** (`guessMention` in `core.ts`):
  - exact "@Name" (spaces allowed), typos ("@scot", edit distance 1–2 when one name is clearly closest), and "Name, …" or "Name: …" without an @
  - a guessed name posts "Sent to X." in the chat
  - an unknown "@name" goes to the lead, with instructions to work out who was meant
  - an untagged message tells the lead to hand it to the teammate it's clearly for
  - the chat shows exactly what you typed
- **"@" suggestions in the composer:** members (or your other bots) appear as you type; Enter or a tap inserts "@Name ".
- **Crew logo:** a group avatar is a rounded square with up to 3 member Blips in their colors, the lead in front, plus "+N" for more. Members working in the group bob one after another. The empty group chat shows it large.
- **Tests:** 61 unit tests and 29 golden tasks.

## Reply first, chat lock, launch prep (2026-10-26)

- **Reply first:** `TALK_FIRST` (core.ts) now says the very first output must be one line saying what the bot is about to do, before any tool call, whenever it'll use a tool.
- **Chat lock (`lock.ts`):**
  - **Passcode:** 4 to 8 digits, stored as a salted scrypt hash in `state.lock` (with `digits`, so the keypad auto-submits). After 5 wrong tries, waits grow from 30 s.
  - **Locked chats:** `lock.chats` and `lock.app`. Locking a chat is free; unlocking it for good, turning off the app lock or removing the passcode needs the passcode.
  - **Endpoints:** `/api/lock` and `/lock/pin|check|chat|app|remove`.
  - **App:**
    - `LockScreen` (sleeping Blip, dots, keypad, shake on a wrong code)
    - `unlocked` / `appUnlocked`, in memory only, re-locked after 60 s hidden
    - `LockToggle` in bot and group settings, and `PrivacySection` in Settings
    - Face ID / Touch ID through a local WebAuthn passkey (`localStorage["blip-bio"]`), which only opens the lock on that device
  - **No leaks:** locked chats are masked everywhere outside them: push bodies (`outbox.post`, `askCard`), Mac notifications, toasts, the strip, the control center and the sidebar ("Locked").
- **README:** "Why I built it" (the user's 10-day story) and "Get your own AI agent in 5 steps": Chrome + Homebrew + `xcode-select`, the install line, Claude, Screen Recording + Accessibility for node, then Set up. `blip.sh setup` warns if Chrome is missing.
- **Launch checks (done):** no secrets, tokens or data files anywhere in git history.
- **Still open for launch:**
  - The GitHub repo is `SamanwayBaranwal/pilot`, but `install.sh` and the README point at `.../blip`: rename the repo (or change both).
  - There's no LICENSE.
  - This file has personal notes about the user (decide before making it public).
- **Tests:** 65 unit tests and 29 golden tasks.

## Message queue and media viewer (2026-10-26, later)

- **Queue:**
  - Messages sent while a bot is busy in that chat no longer steer the task. Each becomes its own task, run in order in the same lane (`TaskOpts.replyTo`).
  - The user message gets `meta.queued` while it waits, cleared when its turn starts. A stopped chat marks it `meta.skipped`.
  - Run blocks and replies carry `replyTo`, and the app quotes the message ("Replying to …") when the answer isn't right under it.
  - Only a clear correction steers the running job (`STEER`: stop, wait, actually, instead, no, cancel, change, I meant…).
  - Golden test: three messages in a row get three replies, in order, each pointing at its own message.
- **Skill offers:** at most one pending and one a day (`state.lastSkillOfferAt`). Three similar messages had made three cards.
- **Media viewer** (`MediaViewer` replaces `Lightbox`):
  - The full-screen viewer for photos and videos, with every photo and video in the chat in one swipeable set.
  - Gestures: the FLIP open animation from the tapped tile, swipe left and right, swipe down to close, pinch, double-tap zoom, and a single tap to hide the controls.
  - Videos play in place. Share (`navigator.share`) and Save at the top, thumbnails along the bottom.
  - In the chat, `Files` shows a media grid (1–4 tiles plus "+N", videos with a play badge). Proof shots, result chips and the Files panel open the same viewer (`ui.openMedia(items, i, rect)`).
  - `niceName()` drops the inbox time prefix from file names.
- **Polish:** the `TALK_FIRST` note ends with "Never mention this note". The engine's `ToolSearch` step shows as "Getting ready".

## Website (2026-10-26, night)

- **`site/`:** the public homepage. It's static: `index.html` plus `assets/`, with no build step, and `site/README.md` explains deploying it (Vercel or Cloudflare Pages, root `site`).
  - **Style:** light (the user asked for "not that dark"): warm off-white `#faf9f6`, near-black ink, Geist, black pill buttons, and soft pastel tiles taken from the bot colors. No gradients and no emoji. The Blip mascot is an inline SVG `<use href="#blip">` that bobs and blinks.
  - **Sections:** hero (two phone shots), how it works (desktop window), a features bento, the founder's 10-day story, 5 install steps with copy buttons, safety and FAQ.
- **Screenshots** are real app screens in light theme with seeded demo data: a scratch server, curated thread JSON, and proof images rendered from small demo pages.
  - Pending cards expire on restart, so the shooting script patches `/api/thread` responses in the browser to show a draft as pending.
  - Phone shots are 390×844 @3x and are resized to 780 px JPEG.
- **Golden secrets test:** it now uses the secret without printing it (`test -n … && echo SECRET-IS-SET`). Bots rightly refuse to echo a secret, which made the old test flaky.

## Launch polish (2026-10-26, late)

- **License:** MIT (`LICENSE`, `package.json`), © 2026 Samanway Baranwal.
- **Website live:** https://blip-jade.vercel.app (Vercel project `blip`, team hano-studios, signed in on this Mac as hanostudiosoperations-boop).
  - **Redeploy:** copy `site/` (without its README) into a scratch folder and run `npx vercel deploy --prod --yes` there, so no `.vercel` folder lands in the repo. The user asked for it to be live; it isn't connected to GitHub yet.
  - **Effects:**
    - a Blip cursor that trails the real one, with click rings
    - magnetic buttons with a fill sweep, a hero phone tilt (subtle: ±7°/±5°)
    - word-by-word headline, a two-row marquee of requests
    - a looping live demo (types, "On it", ticking steps, chips, proof, Done), only while visible
    - an animated Mac mini section ("Bought a Mac mini for OpenClaw? Give it a new job.")
    - blur-rise reveals, count-ups, a nav that hides on scroll down
  - **Touch and reduced motion:** hover effects only run on fine pointers; reduced motion shows everything static.
  - **Gotcha:** `img { height: auto }` is required, because the width/height attributes stretched the images.
  - `assets/social.png` (1280×640) is the share image and the README banner.
- **README** is now a short, professional front page: a banner, badges, Why, screenshots, a features table, 5 steps, a mermaid diagram, Safety, FAQ, Contributing and License. The old long README moved to `docs/GUIDE.md` (anchors: set-up-on-a-new-mac, how-its-built, security-notes).
- **`.github/`:** bug and feature issue templates, and a PR template.

## One-time setup walkthrough (2026-11-19)

- **`./blip.sh ready`** (`scripts/ready.sh`, also run at the end of `install.sh`): the README's "Make your Blip ready" steps 4–10 in one sitting, so Blip never asks the Mac for a permission later.
  - Steps: Claude login (keychain item `Claude Code-credentials` or an API key), `pmset` no-sleep and autorestart (sudo), Mail opened once, then `POST /api/check-mac` from the **running service**, so the Allow popups go to Blip/node and not to Terminal.
  - It then opens the Screen Recording and Accessibility panes, restarts with `launchctl kickstart`, and re-checks. Voice doesn't count as a permission.
  - It also opens Chrome on `data/browser-profile` for logins, turns on the link (`POST /api/reach`, including Tailscale's enable-Funnel link) and shows a QR code, sets `fullAccess`, and marks `setupDone`.
  - Questions read `/dev/tty`, so it works under `curl | zsh`.
- **Testing:** `BLIP_READY_YES=1 BLIP_READY_DRYRUN=1 BLIP_DATA_ROOT=<scratch> BLIP_PORT=8799 zsh scripts/ready.sh` runs against a scratch server with fake Mac data. Dry run never opens a real tunnel.
- **Not yet tested** on a real fresh Mac, with real popups.
- **Johannes's MacBook Pro (the Blip Mac) has about 25 changes that aren't in this copy** (PDF of 19 Nov: the Playwright Extension mode, 60 fps remote, guest links, priority bots, the dispatcher rule…). Merge that copy before building more here.

## How the code fits together

- `hub.ts` is the single source of truth for conversations. Message kinds are `text`, `run` (live progress) and `card`.
- The web app streams `msg` and `state` events over SSE from `/api/events`.
- `telegram-app.ts` mirrors hub events into Telegram.
- `cards.ts` cards resolve from whichever channel answers first.

## Developing

```bash
npm run build && ./blip.sh restart     # after code changes (web/ files are served live; no restart needed)
./blip.sh logs
```

UI checks are done with Playwright (`require("playwright")`, with `channel: "chrome"`):

- Run a demo copy of `dist` and `web` in a scratch folder on another port (`WEB_PORT=8799`), so the user's real `data/` isn't touched.
- Log in through `/login?code=<data/app-access-code>`.
- Take screenshots at 1440×900 and 390×844.

To test end to end without the UI, call `POST /api/send` with the `blip=<code>` cookie, then poll `GET /api/thread/:botId`.

## Status as of 2026-10-17

**Tested:**
- build
- permission rules and the guards
- scheduler
- voice in and out (Whisper and `say`)
- the steering and Stop lifecycle
- the full app UI (approve, edit and send a draft, send a message, switch bots, sheets)
- a live task on the Claude plan (it ran commands and replied)

**Not yet tested on real hardware:**
- Mac screen view and control (needs Screen Recording and Accessibility permission for `node`)
- push notifications on iPhone (needs Tailscale HTTPS and a Home Screen install)
- Telegram
- connectors
- a long multi-step browser task

**Known gaps compared with Grok Bot:**
1. ~~bots working in parallel~~ (done)
2. a group chat screen (delegation works through subagents, but there's no UI)
3. routines started by events (email, webhook)
4. masked secret requests (Keychain)
5. typing "/" to run a skill in the composer
6. bots creating helper bots
7. teaching a task by screen recording
8. Recover and Reset buttons
9. duplicating bots and templates
10. a permanent email address for the agent
11. built-in OAuth connectors (Gmail, Drive and so on; today bots use the browser)
12. the X integration

## Blip.app: one download, nothing to install (2026-12-05)

- **Goal (done in code):** "Download for Mac → drag Blip into Applications → open → setup screens". No Terminal, Homebrew, Xcode tools, Node or Chrome.
- **Build:** `zsh scripts/build-app.sh arm64|x64` → `dist-mac/<arch>/Blip.app` + `Blip-<arch>.dmg` (fixed names: the site and README link `github.com/SamanwayBaranwal/blip/releases/latest/download/Blip-<arch>.dmg`). `dist-mac` is git-ignored.
  - One app per chip type: Claude's engine (`claude-agent-sdk-darwin-<arch>`) is 256 MB each. Sizes: arm64 dmg 197 MB, x64 207 MB.
  - `npm ci --omit=dev --omit=peer --cpu --os=darwin` (geist's peer `next` was 300 MB). Node is lipo-thinned from the universal `/usr/local/bin/node` (or `BLIP_NODE`).
  - Helpers (`blip-input`, `blip-macdata`) are prebuilt; `native.ts` uses a prebuilt helper when its source isn't there.
  - **ffmpeg** is built from ffmpeg.org's official source by `scripts/build-ffmpeg.sh` (7.1.1, sha256-checked, cached in `dist-mac/cache/ffmpeg-<arch>`, x64 cross-compiled). `--disable-autodetect`, Apple frameworks only, `--disable-iconv`: **no libx264 or libopus**. `bins.ts` picks encoders: `h264Args` (libx264, else `h264_videotoolbox -allow_sw 1`), `opusArgs` (libopus, else native `opus -strict -2 -ar 48000`); `remote.ts`'s software fallback only runs with libx264. **Never download a third-party static ffmpeg** (the safety check refused it).
  - **cloudflared:** the official release tgz, cached in `dist-mac/cache`. `BLIP_NO_DOWNLOADS=1` skips both.
  - `BLIP_SIGN` / `BLIP_NOTARY_PROFILE` sign (hardened runtime + entitlements: jit, unsigned memory, library validation off, apple-events) and notarize. Needs the user's Apple Developer ID ($99/yr); until then downloads need **System Settings → Privacy & Security → Open Anyway**.
- **Runtime:**
  - `config.IN_APP_BUNDLE` (ROOT inside `*.app/Contents/Resources/`) → `DATA_ROOT` = `~/Library/Application Support/Blip`; `.env` is created from `.env.example` on first start; backups go to `DATA_ROOT/backups`.
  - `bins.findBin()`: the app's own `bin/` first, then Homebrew and PATH (screen, voice, mac, reach, health).
  - **Browser (`browser.ts`):** Chrome if installed; otherwise Playwright's Chromium is downloaded once in the background into `data/browsers` (`ensureBrowser()` at startup) and the bots get `--browser chromium --executable-path`. `BLIP_IGNORE_CHROME` / `BLIP_NO_BROWSER_DOWNLOAD` for tests. PDFs (`pages.ts`) use the same browser.
  - **The service:** `SMAppService.agent("com.blip.app.agent.plist")` (in `Contents/Library/LaunchAgents`, `BundleProgram` + `--serve`), registered on first open; falls back to a legacy `~/Library/LaunchAgents` plist. `Blip --serve` execs the bundled Node (PATH = app bin first, log to `logs/blip.log`), so popups should name "Blip". Running from the dmg (`/Volumes/`, AppTranslocation) shows "drag me into Applications" and quits. `Blip --uninstall` removes the service.
  - **Setup screens (`SetupFlow` in `app.js`, `setup.ts`):** shown on the Mac (not on phones) until `setupDone`. Welcome → Connect Claude (`claude auth login --claudeai` from the bundled engine with `BROWSER=/usr/bin/true`: the app shows the link, the user pastes the code; or an API key) → Let Blip use this Mac (`/setup/mail` + `/check-mac`, whitelisted panes via `/setup/pane`, "I turned them on" restarts via `/setup/restart`, which only exits when run as the service) → Sign in to your sites (`openBotBrowser`) → Put Blip on your phone (Cloudflare link + QR, full access on by default). Endpoints: `GET /api/setup/status`, `POST /setup/claude/start|code`, `/setup/pane`, `/setup/mail`, `/setup/browser`, `/setup/restart`.
  - When bundled, health skips the command-line-tools and voice checks.
  - **Telegram in setup (`telegram-setup.ts`, 2026-12-09):** the last setup step is "Talk to Blip from your phone": Blip app (QR) or Telegram. Telegram: BotFather `/newbot` → paste token (`POST /api/setup/telegram`, checked with `getMe`) → a one-time `t.me/<bot>?start=<code>` link + QR (`GET /setup/telegram/qr`) → the app polls `GET /setup/telegram`, which reads `getUpdates` for `/start <code>` from a private chat; that account becomes `TELEGRAM_OWNER_ID` (so a stranger can't claim the bot). Then `setEnv` saves token + owner, `setMyProfilePhoto` (Bot API 9.4, JPG via multipart `attach://`) sets `web/telegram-avatar.jpg`, descriptions are set, a hello is sent, and `restartSoon()` starts the bot. `DELETE /setup/telegram` disconnects. `BLIP_TELEGRAM_API` points at a fake Telegram in tests (`telegram-setup.test.mjs`). Telegram messages no longer use emoji (plain labels: "Needs your OK ·", Good / Not quite, ✓ → ·).
  - **Voice:** `/api/state.voiceIn` (= `!voiceMissing()`) is false in Blip.app (no whisper), so the composer hides the mic, talk mode and `/talk`.
- **Disk image window:** `mac-app/dmg/` (background 660×400 + @2x, `settings.py`). `build-app.sh` uses `dmgbuild` from a private venv in `dist-mac/cache/venv` (writes Finder's layout without scripting Finder: no windows or permission prompts), else a plain `hdiutil` image. Checked by mounting with `-nobrowse` and reading `.DS_Store` with `ds_store`.
- **Site:** hero "Download for Mac" (Apple logo) + "Intel Mac?"; WebGL GPU check swaps to the x64 link on Intel Macs. The install section is "Download, drag, done." (4 steps) with the curl line as a developer note. README's install is the download, with source install in a `<details>`.
- **Tested (2026-12-05):** both bundles built; under `env -i` with PATH=/usr/bin:/bin the arm64 app answered a real chat (29×31 → 899) on the Claude login, `/api/setup/status` says `bundled: true`; x64 answered under Rosetta; `Blip --serve` works; the Chromium fallback downloads and is used; the setup screens were clicked through with Playwright; the sign-in link comes back from `/setup/claude/start`. Unit test `app-bundle.test.mjs` (69 tests in all).
- **Not tested yet:** SMAppService and popups naming "Blip" on a clean Mac user account, a full Claude sign-in by pasted code, bots browsing with the downloaded Chromium, signing/notarizing.
- **Not done:** speech-to-text (whisper) in the bundle (voice checks are hidden when bundled), auto-update, the GitHub Release upload (the user does it), domain (`blipai.xyz` suggested).

## Blip for Windows (2026-12-09, built, untested on a real PC)

- **Build:** `zsh scripts/build-win.sh` (on a Mac; needs Go, `makensis`, and mingw-w64 for ffmpeg) → `dist-win/x64/Blip-Setup-x64.exe`. It's an NSIS per-user installer (`win-app/installer.nsi`, no admin) into `%LOCALAPPDATA%\Programs\Blip`, with `app\.blip-bundle`, so data goes to `%LOCALAPPDATA%\Blip`. It adds a Run key `Blip.exe --serve`, Start menu and desktop shortcuts, and an Apps & features entry; uninstall keeps the data. Node comes from nodejs.org (sha256-checked), cloudflared is the official exe, and ffmpeg is cross-compiled from ffmpeg.org source (`build-ffmpeg.sh win-x64`, with `h264_mf`, gdigrab and ddagrab).
- **`win-app/` (Go, standard library only):**
  - `Blip.exe`: `--serve` runs the service (Node in a kill-on-close job object, a restart loop, keeps the PC awake, `BLIP_SERVICE=1`); `--stop` stops it; with no arguments it opens the app window (Edge `--app`, signed in with the access code).
  - `blip-input.exe`: SendInput, using the same line protocol as `mac-app/input.swift`.
  - Built by `win-app/build.sh`, which also runs the Go tests.
- **Server (`src/platform.ts`, with `IS_WIN` / `MACHINE`):**
  - `winhide.ts` (main.ts's first import) hides every child console.
  - **Screen:** ffmpeg gdigrab (`screen.captureArgs`). **Input:** `inputhelper.ts`. **Secrets:** DPAPI files in `data/secrets` via PowerShell.
  - **Browser:** Chrome, else Edge (`--browser msedge`), else downloaded Chromium.
  - **Shell:** the engine's PowerShell tool (`CLAUDE_CODE_USE_POWERSHELL_TOOL=1`). Permissions treat it like Bash, with case-insensitive rules and Windows commands that are never "Always allow".
  - **Mac-only, hidden on Windows:** Calendar, Reminders, Contacts, Mail, Spotlight tools and voice. **Access check:** `checkPcAccess` (screen and the input helper).
  - **App:** `state.platform`, and `M()` in `app.js` says "PC" or "Mac".
- **Tests:** `test/unit/windows.test.mjs` runs the Windows logic on a Mac with `BLIP_PLATFORM=win32`; 79 unit tests in all.
- **Not tested yet:** everything on a real Windows PC (the user's friend tests it first). Don't add the Windows download to the README, the site or the release before that.
