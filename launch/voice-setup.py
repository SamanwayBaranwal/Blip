#!/usr/bin/env python3
"""Voiceover for the setup video: one ElevenLabs clip per scene (the key is never printed).
  ELEVENLABS_API_KEY=… python3 voice-setup.py     (or ELEVENLABS_ENV=/path/to/.env holding ELEVENLABS_API_KEY)
  makes out/vo/NN.mp3 for any line that doesn't have one yet (one call at a time)
"""
import json, os, sys, urllib.request, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = os.environ.get('ELEVENLABS_API_KEY')
if not KEY and os.environ.get('ELEVENLABS_ENV'):
    env = {l.split('=', 1)[0]: l.split('=', 1)[1].strip().strip('"\'') for l in open(os.path.expanduser(os.environ['ELEVENLABS_ENV'])) if '=' in l and not l.startswith('#')}
    KEY = env.get('ELEVENLABS_API_KEY')
if not KEY: sys.exit('Set ELEVENLABS_API_KEY (or ELEVENLABS_ENV).')
VOICE = 'uju3wxzG5OhpWcoi3SMy'  # Michael C. Vincent, American
LINES = [
 "Let's set up Blip. Every step, every permission. About fifteen minutes.",
 "First, a Mac that stays on and plugged in. Have about twenty gigs free, your Mac password, a Claude account, and your phone.",
 "Step two. Install Google Chrome. Download it, open the file, and drag Chrome into Applications.",
 "Now open Terminal. Press Command and Space, type Terminal, and hit Return.",
 "Install Homebrew. Paste the line from brew dot S H, press Return, and type your Mac password. It stays invisible. That's normal. This part can take up to thirty minutes.",
 "Step three. Paste the Blip install line and press Return. It installs everything else and starts Blip. From here, just answer the questions.",
 "Step four, connect Claude. Open a new Terminal window, type Claude, and sign in with your Claude account. Then type slash exit.",
 "Step five. Press Return to keep the Mac awake, and type your password. Now it never sleeps, and it turns back on after a power cut.",
 "Step six. Four popups appear: Calendar, Reminders, Contacts, and Mail. Click Allow on every one. That lets Blip use those apps for you.",
 "Step seven. System Settings opens. In Screen and System Audio Recording, turn on node. Use Touch ID or your password. If it asks to quit and reopen, click Later.",
 "Then, in Accessibility, turn on node too. That lets Blip click and type for you.",
 "If you see Background Items Added, that's Blip. Leave node turned on, so Blip starts after every restart.",
 "Blip restarts and tests every permission for real. If something's missing, it tells you the exact fix.",
 "Step eight. Blip's own Chrome opens. Sign in to Gmail, your calendar, X, and your work tools. Then close the window.",
 "Step nine. Pick Cloudflare, no account needed, or Tailscale, for a link that never changes. Then scan the QR code with your phone's camera.",
 "On iPhone, tap Share, then Add to Home Screen, then Add. On Android, tap the menu, then Install app.",
 "Open Blip from your Home Screen. Go to Settings, then Notifications. Tap Turn on, then Allow.",
 "Step ten. Choose full access, and your bots just work. Payments, private files, and your own rules still ask first.",
 "When Blip needs your OK, a card pops up on your phone. Allow once, allow for this task, always allow, or deny. Blip waits for you, so nothing important happens without your say.",
 "Now say hi. Blip answers in seconds, from anywhere.",
 "Something not working? Run blip dot S H ready again. It checks everything and shows you the fix.",
 "That's it. Your Blip is ready.",
]
out = os.path.join(HERE, 'out', 'vo'); os.makedirs(out, exist_ok=True)
durs = []
for i, text in enumerate(LINES):
    f = os.path.join(out, f'{i:02d}.mp3')
    if not os.path.exists(f):
        for model in ['eleven_v4', 'eleven_v3', 'eleven_multilingual_v2']:
            body = {'text': text, 'model_id': model, 'voice_settings': {'stability': 0.8, 'similarity_boost': 0.8, 'speed': 1.0, 'use_speaker_boost': True}}
            req = urllib.request.Request(f'https://api.elevenlabs.io/v1/text-to-speech/{VOICE}?output_format=mp3_44100_192', data=json.dumps(body).encode(),
                                         headers={'xi-api-key': KEY, 'Content-Type': 'application/json'}, method='POST')
            try:
                open(f, 'wb').write(urllib.request.urlopen(req, timeout=300).read()); break
            except urllib.error.HTTPError as e:
                print(f'line {i} {model}: HTTP {e.code} {e.read()[:200].decode(errors="ignore")}')
        else:
            sys.exit(1)
    d = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout)
    durs.append(round(d, 2)); print(f'{i:02d} {d:5.2f}s')
json.dump(durs, open(os.path.join(out, 'durations.json'), 'w'))
