# Blip setup video: voiceover script

The video is `launch/out/blip-setup.mp4`: 3:44 long, 1920×1080, silent.

## Making the voice in ElevenLabs

- Choose an American English voice that sounds calm and friendly. Use the same voice for every line.
- Generate each line separately. Then place each clip at its start time in your editor (CapCut, iMovie, Premiere and so on).
- Every line fits its scene at a normal speaking pace, about 140 words a minute. If one runs long, raise its speed slightly or cut a few words.
- Words are spelled the way they should be said: "brew dot S H", "blip dot S H ready".

| # | Starts | Scene length | On screen | Voiceover |
|---|---|---|---|---|
| 1 | 0:00.0 | 5.5 s | Set up Blip | Let's set up Blip. Every step, every permission. About fifteen minutes. |
| 2 | 0:05.5 | 10 s | Step 1: A Mac that stays on | First, a Mac that stays on and plugged in. Have about twenty gigs free, your Mac password, a Claude account, and your phone. |
| 3 | 0:15.5 | 9 s | Step 2: Install Google Chrome | Step two. Install Google Chrome. Download it, open the file, and drag Chrome into Applications. |
| 4 | 0:24.5 | 8 s | Open Terminal | Now open Terminal. Press Command and Space, type Terminal, and hit Return. |
| 5 | 0:32.5 | 12.5 s | Install Homebrew | Install Homebrew. Paste the line from brew dot S H, press Return, and type your Mac password. It stays invisible. That's normal. This part can take up to thirty minutes. |
| 6 | 0:45.0 | 11.5 s | Step 3: Blip install line | Step three. Paste the Blip install line and press Return. It installs everything else and starts Blip. From here, just answer the questions. |
| 7 | 0:56.5 | 12 s | Step 4: Connect Claude | Step four, connect Claude. Open a new Terminal window, type claude, and sign in with your Claude account. Then type slash exit. |
| 8 | 1:08.5 | 11 s | Step 5: Keep the Mac awake | Step five. Press Return to keep the Mac awake, and type your password. Now it never sleeps, and it turns back on after a power cut. |
| 9 | 1:19.5 | 15 s | Step 6: Four popups | Step six. Four popups appear: Calendar, Reminders, Contacts, and Mail. Click Allow on every one. That lets Blip use those apps for you. |
| 10 | 1:34.5 | 12.5 s | Step 7: Screen recording | Step seven. System Settings opens. In Screen and System Audio Recording, turn on node. Use Touch ID or your password. If it asks to quit and reopen, click Later. |
| 11 | 1:47.0 | 9.5 s | Accessibility | Then, in Accessibility, turn on node too. That lets Blip click and type for you. |
| 12 | 1:56.5 | 10 s | Login Items | If you see Background Items Added, that's Blip. Leave node turned on, so Blip starts after every restart. |
| 13 | 2:06.5 | 8 s | Blip checks everything | Blip restarts and tests every permission for real. If something's missing, it tells you the exact fix. |
| 14 | 2:14.5 | 10 s | Step 8: Sign in to your sites | Step eight. Blip's own Chrome opens. Sign in to Gmail, your calendar, X, and your work tools. Then close the window. |
| 15 | 2:24.5 | 11.5 s | Step 9: Phone link | Step nine. Pick Cloudflare, no account needed, or Tailscale, for a link that never changes. Then scan the QR code with your phone's camera. |
| 16 | 2:36.0 | 11 s | Home Screen | On iPhone, tap Share, then Add to Home Screen, then Add. On Android, tap the menu, then Install app. |
| 17 | 2:47.0 | 9 s | Notifications | Open Blip from your Home Screen. Go to Settings, then Notifications. Tap Turn on, then Allow. |
| 18 | 2:56.0 | 10.5 s | Step 10: Full access | Step ten. Choose full access, and your bots just work. Payments, private files, and your own rules still ask first. |
| 19 | 3:06.5 | 14.5 s | Approval cards | When Blip needs your OK, a card pops up on your phone. Allow once, allow for this task, always allow, or deny. Blip waits for you, so nothing important happens without your say. |
| 20 | 3:21.0 | 8 s | Say hi | Now say hi. Blip answers in seconds, from anywhere. |
| 21 | 3:29.0 | 9 s | Fix it in one place | Something not working? Run blip dot S H ready again. It checks everything and shows you the fix. |
| 22 | 3:38.0 | 6.5 s | Your Blip is ready | That's it. Your Blip is ready. |

## If you make the voice as one file

Put the voice file (for example `voice.mp3`) next to the video. Then run this in Terminal:

```bash
cd ~/Desktop/AI\ Agent/launch/out
ffmpeg -i blip-setup.mp4 -i voice.mp3 -c:v copy -c:a aac -b:a 192k -shortest blip-setup-voice.mp4
```

To change the video itself (a scene's text, its timing, or the order), edit `launch/setup.html`. To see it play, open it in Chrome. Then render it again with:

```bash
node render-setup.mjs --video --silent
```

Scene lengths are the `d:` values in that file.
