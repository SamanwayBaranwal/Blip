#!/bin/zsh
# One-command install of Blip on a Mac:
#   curl -fsSL https://raw.githubusercontent.com/SamanwayBaranwal/blip/main/install.sh | zsh
# It puts Blip in ~/Blip (macOS blocks background apps in Desktop, Documents and Downloads), installs what it
# needs, starts it, and shows the link for your phone. Run it again any time to update.
set -e
# Under "curl | zsh" the script arrives on stdin, and a program that reads stdin (Homebrew, npm) would swallow
# the rest of it. Wrapping everything in a function that runs on the last line makes zsh read the whole script
# first; the programs get no stdin, and the walkthrough reads the keyboard itself.
main() {
  REPO="${BLIP_REPO:-https://github.com/SamanwayBaranwal/blip.git}"
  DEST="${BLIP_HOME:-$HOME/Blip}"

  if [[ "$(uname)" != "Darwin" ]]; then echo "Blip runs on a Mac."; exit 1; fi
  # A fresh Homebrew isn't on the PATH yet (its "Next steps" lines do that), so find it ourselves, and make it
  # stick for new Terminal windows too (the walkthrough asks you to open one to sign in to Claude).
  if ! command -v brew >/dev/null; then
    for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [[ -x "$b" ]] && { eval "$("$b" shellenv)"; break; }; done
    if command -v brew >/dev/null && ! grep -qs "brew shellenv" "$HOME/.zprofile"; then
      echo "eval \"\$($(command -v brew) shellenv)\"" >> "$HOME/.zprofile"
    fi
  fi
  if ! command -v brew >/dev/null; then
    echo "Blip needs Homebrew first (one line, from https://brew.sh):"
    echo '  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
    echo "Then open a new Terminal window and run this again."
    exit 1
  fi

  # Homebrew's installer also installs Apple's developer tools, which bring git
  if ! xcode-select -p >/dev/null 2>&1; then
    echo "Apple's developer tools are missing. Install them (a window opens), then run this again:"
    echo "  xcode-select --install"
    exit 1
  fi

  if [[ -d "$DEST/.git" ]]; then
    echo "▸ Updating Blip in $DEST…"
    git -C "$DEST" pull --ff-only
  else
    echo "▸ Downloading Blip into $DEST…"
    git clone --depth 1 "$REPO" "$DEST"
  fi
  cd "$DEST"
  ./blip.sh setup </dev/null
  ./blip.sh install </dev/null
  # Everything else, in one sitting: Claude, permissions, logins, the phone link (questions read the keyboard)
  ./blip.sh ready
}
main "$@"
