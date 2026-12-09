<div align="center">

<a href="https://blip-jade.vercel.app"><img src="site/assets/social.png" alt="Blip: an AI agent with its own computer" width="100%" /></a>

# Blip

**An AI agent with its own computer.**<br />
It lives on your Mac and does the real work. You message it from your phone, from anywhere.

[![License: MIT](https://img.shields.io/badge/license-MIT-141413?style=flat-square)](LICENSE)
[![macOS](https://img.shields.io/badge/runs%20on-macOS-141413?style=flat-square&logo=apple&logoColor=white)](#make-your-blip-ready)
[![Built on Claude](https://img.shields.io/badge/built%20on-Claude%20Agent%20SDK-141413?style=flat-square)](https://docs.claude.com/en/docs/agent-sdk/overview)
[![iPhone and Android](https://img.shields.io/badge/phone-iPhone%20%26%20Android-141413?style=flat-square)](#make-your-blip-ready)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-141413?style=flat-square)](CONTRIBUTING.md)

[Website](https://blip-jade.vercel.app) · [Install](#make-your-blip-ready) · [Features](#features) · [How it works](#how-it-works) · [Full guide](docs/GUIDE.md)

</div>

---

## Make your Blip ready

Download, drag, done. About 10 minutes, **once**. Nothing else to install: no Terminal, no Homebrew, no Chrome, no developer tools.

1. **Get a Mac that stays on.** A Mac mini or an old MacBook, plugged in, macOS 13 or later. Bought a Mac mini for OpenClaw? Blip runs next to it.
2. **Download Blip.** [**Download for Mac (Apple Silicon)**](https://github.com/SamanwayBaranwal/blip/releases/latest/download/Blip-arm64.dmg) · [Intel Mac](https://github.com/SamanwayBaranwal/blip/releases/latest/download/Blip-x64.dmg)
3. **Drag Blip into Applications**, then open it. If macOS says it can't check the app, open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. Click **Allow** if macOS asks to let Blip run in the background.
4. **Follow the four setup screens** in the Blip window:
   - **Connect Claude.** Click *Sign in with Claude*, sign in, copy the code the page shows and paste it back. Or paste an Anthropic API key.
   - **Let Blip use this Mac.** Click *Allow access*, then **Allow** on the Calendars, Reminders, Contacts and Mail popups. Turn on **Blip** in *Screen & System Audio Recording* and *Accessibility*, then click *I turned them on*.
   - **Sign in to your sites.** Blip's own browser opens. Sign in once to what your bots will use (Gmail, X, your work tools), then close it.
   - **Talk to Blip from your phone.** Pick one (or both):
     - **Blip app:** scan the QR code, add Blip to your Home Screen (iPhone: *Share → Add to Home Screen*) and allow notifications.
     - **Telegram:** in Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot`, give it any name you like and a username ending in `bot`, then paste the token it sends you into Blip. Scan the QR code Blip shows and tap **Start**: only your Telegram account can use the bot. Blip can give it its smiling face as the photo.

     Leave *full access* on so your bots work without approval cards; payments, protected files and your "Ask first" rules still ask.
5. **Message it from your phone.** Keep the Mac plugged in. Blip starts by itself after a restart.

To keep it running through power cuts: **System Settings → Energy** (on a MacBook: **Battery → Options**) → turn on *Prevent automatic sleeping* and *Start up automatically after a power failure*.

<details>
<summary><b>Install from source instead (developers)</b></summary>

Needs [Google Chrome](https://www.google.com/chrome/) and [Homebrew](https://brew.sh) (about 20 GB free). The install line puts Blip in `~/Blip`, installs Node.js, ffmpeg, speech-to-text and the Cloudflare tunnel, and runs a walkthrough in Terminal (`./blip.sh ready`) with the same steps as the setup screens, plus keeping the Mac awake. With a source install, the permissions below are for **node** instead of **Blip**.

```bash
curl -fsSL https://raw.githubusercontent.com/SamanwayBaranwal/blip/main/install.sh | zsh
```

Build the app yourself: `zsh scripts/build-app.sh arm64` (or `x64`) makes `dist-mac/<arch>/Blip-<arch>.dmg`.

</details>

### Every permission, in one place

| Where | What to do | What it's for |
|---|---|---|
| Popup: **Calendars** | Allow | Read your day, add events |
| Popup: **Reminders** | Allow | Read and add reminders |
| Popup: **Contacts** | Allow | Look people up |
| Popup: "**Blip** wants to control **Mail**" | Allow | Read new mail (only while Mail is open) |
| Popup: "find devices on your **local network**" | Allow | Only appears if your phone uses the home Wi-Fi link |
| System Settings → Privacy & Security → **Screen & System Audio Recording** | Turn on **Blip** | See the screen, remote control, teach by showing |
| System Settings → Privacy & Security → **Accessibility** | Turn on **Blip** | Move the mouse and type for you |
| System Settings → General → **Login Items & Extensions** | Keep **Blip** on (macOS says "Background Items Added") | Blip starts by itself after a restart |
| System Settings → General → **Login Items** | Add **Mail** (optional) | Mail stays open, so Blip can read it after a restart |
| Phone: **Notifications** | Allow, after adding Blip to the Home Screen | Approval cards and results reach you |

Clicked **Don't Allow** by mistake? Turn it on in System Settings → Privacy & Security (Calendars, Reminders, Contacts or Automation), then in Blip open **Settings → This Mac → Check Mac access**. It tests each one for real and tells you exactly what's still missing.

### Approval cards

When a bot wants to do something that matters, it shows a card in the chat and on your phone, and waits.

- **Your choices:** **Allow once**, **Allow for this task**, **Always allow for this bot**, or **Deny**. On Android and in desktop browsers you can answer right on the notification; on iPhone, tap it and answer in the app.
- **By default**, sending, paying, deleting, booking and accepting always ask. Everything else is checked by Auto Review.
- **With full access** (the last setup screen), most cards go away. These always ask, whatever you choose:
  - payments
  - protected files (keys, `.env`, `~/.ssh`, Blip's own data and code)
  - your own **Ask first** rules (Settings → Rules)
  - using a saved password ("Use your secret …")
  - email from Blip's own mailbox (always a draft you can edit first)
  - Like, Repost, Follow or Reply on X
- **Clicks and typing in the browser or on the Mac** are never "Always allow", only "Allow for this task", so a standing approval can never leak something later.
- A card nobody answers reminds you after 10 and 60 minutes, so nothing stalls quietly.

That's it. To re-check permissions any time, open **Settings → This Mac → Check Mac access**. To update, download the new version and drag it into Applications again (source install: run the install line again). Every detail is in [Set up on a new Mac](docs/GUIDE.md#set-up-on-a-new-mac). Optional extras in the app: give Blip [its own email](docs/GUIDE.md), and add your email in **Set up** so a new Cloudflare link always reaches you.

## Why Blip

> "I didn't open my laptop for 10 days. Blip did my work."

For ten days I ran my work through Blip from my phone. One prompt at a time, it built a ClickUp-style project platform for my company and set up many of my day-to-day automations, while the Mac sat at home doing the work.

Blip gives an AI a real computer: a terminal, files, a real Chrome browser and your Mac's own apps. It tells you what it's about to do, does it, and shows you the proof. Anything that sends, pays or deletes waits for your OK.

**Got a Mac mini sitting there?** Maybe you bought it for OpenClaw. Blip runs on the same machine, installs in one line, and turns it into an agent you use every day from your phone.

## See it

<table>
  <tr>
    <td width="33%"><img src="site/assets/chat-board.jpg" alt="Blip replies first, works, then shows the files and screenshots" /></td>
    <td width="33%"><img src="site/assets/group.jpg" alt="A group chat where three bots split one job" /></td>
    <td width="33%"><img src="site/assets/chat-draft.jpg" alt="An email draft waiting for approval" /></td>
  </tr>
  <tr>
    <td align="center"><b>Replies first, then works</b><br /><sub>Steps, files and screenshots as proof</sub></td>
    <td align="center"><b>A team of bots</b><br /><sub>The lead splits the job; they work at once</sub></td>
    <td align="center"><b>Nothing goes out without you</b><br /><sub>Drafts you edit, then approve</sub></td>
  </tr>
</table>

## Features

| | |
|---|---|
| **Talks while it works** | Replies "On it" in seconds, then works. Send three messages and each gets its own answer, in order. |
| **Real computer** | Terminal, files, a real Chrome browser with your logins, and Mac apps: Calendar, Reminders, Contacts, Mail, Spotlight. |
| **Group chats** | Put several bots in one chat. The lead hands parts to the others, and they work in parallel. `@Name` asks one directly. |
| **Proof of work** | Screenshots of what it did, a replay of its browser session, the files it made, and an independent double-check. |
| **You stay in control** | Approval cards for anything risky, editable drafts, Auto Review, "Ask first" rules, and Allow / Deny right on the notification. |
| **Remote control** | See and use the Mac's screen from your phone, like Chrome Remote Desktop. |
| **Routines and triggers** | "Every weekday at 9, brief me on my inbox." Or start a routine from an email, a new file or a link. |
| **Use it anywhere** | One tap sets up a secure link from any network or country. Nothing to install on the phone. |
| **Voice** | Hands-free talk mode, voice messages and spoken replies. Speech-to-text runs on the Mac. |
| **Memory and skills** | It remembers what you told it, searches every past chat, and learns skills, including by watching you do a task once. |
| **Its own email** | Give it a mailbox. People can email your bot; every reply is a draft you approve. |
| **Privacy** | Lock chats with a passcode or Face ID. Passwords live in the Mac's Keychain; bots only see placeholders. |
| **Phone app** | Installs on your iPhone or Android Home Screen from the browser, with notifications. There's a Mac app too. |

Every feature is described in detail in the [full guide](docs/GUIDE.md).

## How it works

```mermaid
flowchart LR
  P["Your phone<br/>(Blip app)"] -- "secure link<br/>Cloudflare or Tailscale" --> S["Blip on your Mac<br/>app server · scheduler · approvals"]
  T["Telegram<br/>(optional)"] --> S
  S --> B1["Bot"] & B2["Bot"] & B3["Bot"]
  B1 & B2 & B3 --> C["Claude<br/>(Agent SDK)"]
  B1 & B2 & B3 --> K["The Mac<br/>Chrome · terminal · files · Mac apps · email"]
```

- Each bot is a [Claude Agent SDK](https://docs.claude.com/en/docs/agent-sdk/overview) agent with Blip's own tools, a real Chrome browser (Playwright) and any connectors you add.
- Bots work in parallel. They take turns only on the shared screen and browser.
- Everything (chats, memory, files, settings) stays on your Mac. There is no Blip server.
- Built with TypeScript and Node.js, with a [Preact](https://preactjs.com) app and a small Swift helper for the Mac. See [How it's built](docs/GUIDE.md#how-its-built).

## Safety

- **Asks before it acts.** By default, sending, paying, deleting, booking and accepting come to you as a card first. With full access on, only payments, protected files and your "Ask first" rules still ask.
- **A second pair of eyes.** An independent reviewer checks risky actions, and a double-check confirms the work really happened.
- **Your secrets stay secret.** Passwords go into the Mac's Keychain; bots only ever see a placeholder, and tool output is scrubbed.
- **Your data stays home.** Chats, memory and files live on your Mac. Only your requests go to the AI model.

More in [Security notes](docs/GUIDE.md#security-notes).

## FAQ

**Is it free?** Yes: open source under MIT. It runs on your Claude plan, or on an API key with a daily spending limit.

**Which Mac?** Any Mac that can stay on, with macOS 13 or later, Apple Silicon or Intel. A Mac mini is ideal.

**Already running another agent on that Mac mini?** Blip keeps its data in its own folder (`~/Library/Application Support/Blip`) and runs as its own background service, so you can try it alongside.

**Do I need the App Store?** No. The Mac app is a download from this page, and the phone app installs from the browser.

**What's inside the download?** Everything Blip needs: Node.js, Claude's engine, ffmpeg (built from ffmpeg.org's source) and Cloudflare's tunnel. Without Google Chrome, Blip downloads its own browser once. Voice messages need the source install for now.

## Contributing

Ideas, skills, tools and fixes are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), then open an issue or a pull request. Run `npm test` (unit tests) and `npm run test:golden` (end-to-end, on a throwaway server) before sending a change.

## License

[MIT](LICENSE) © 2026 Samanway Baranwal
