# Security policy

Blip runs on your own Mac, can use your browser and your screen, and holds your sign-ins. Security bugs matter a lot here, and reports are very welcome.

## Supported versions

Only the latest release (and `main`) gets security fixes. Please update before reporting.

| Version | Supported |
| --- | --- |
| Latest release | Yes |
| Older releases | No |

## Reporting a vulnerability

**Please don't open a public issue for security problems.**

Report it privately through GitHub: go to the repository's **Security** tab and click **Report a vulnerability**. Only the maintainer can see it.

Please include:

- what an attacker could do, and what they need first (on the same Wi-Fi, has the public link, can message the Telegram bot, controls a web page Blip visits, and so on)
- steps to reproduce, and the Blip version or commit
- logs or screenshots, with your own secrets removed

What to expect:

- a reply within 3 days
- a fix or a plan within 14 days for serious issues
- credit in the release notes, if you want it

## What counts

Especially interesting:

- getting into Blip without the access code, a sign-in link or the paired Telegram account
- getting a bot to act (send, pay, delete, click, type) without the approval it should have asked for
- reading secrets from the Keychain vault, `.env` or the browser profile
- prompt injection from a web page, email or file that gets around an approval or the read-only check-ins
- anything that lets a bot-made page run scripts with your session

Not in scope:

- things that need someone already signed in to your Mac as you
- a bot doing something you approved
- issues in Claude, Chrome, Telegram or macOS themselves (report those to them)

## How Blip is built to be safe

See [Security notes](docs/GUIDE.md#security-notes) in the guide: approvals, protected paths, the secrets vault, the commit guard and the public link.
