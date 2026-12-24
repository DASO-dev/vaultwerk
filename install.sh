#!/bin/zsh
# Installs or updates Vaultwerk. Usage:
#   curl -fsSL https://raw.githubusercontent.com/DASO-dev/vaultwerk/main/install.sh | zsh
#
# What it does: downloads the latest release from GitHub, compares its checksum, checks the signature and puts the
# app into your Applications folder. It needs no password and does not touch your notes or settings.
# Set VAULTWERK_DIR to install into another folder.
set -euo pipefail

REPO='DASO-dev/vaultwerk'
NAME='Vaultwerk'
BUNDLE_ID='local.vaultwerk'

say() { print -r -- "$1" }
fail() { print -ru2 -- "Vaultwerk was not installed: $1"; exit 1 }

# Runs at the very end, also after an error or Ctrl + C. Puts the old version back if the new one is not in place.
clean_up() {
  if [[ -e "$WORK/old.app" && ! -e "$TARGET" ]]; then mv "$WORK/old.app" "$TARGET"; fi
  rm -rf "$WORK"
}

# Everything is in one function, so a download that stops halfway runs nothing.
main() {
  [[ "$(uname -s)" == Darwin ]] || fail 'this script is for macOS only.'
  [[ "$(sysctl -n hw.optional.arm64 2>/dev/null || print 0)" == 1 ]] || fail 'you need a Mac with an Apple chip.'
  local macos="$(sw_vers -productVersion)"
  (( ${macos%%.*} >= 13 )) || fail "you need macOS 13 or later, this Mac has $macos."

  # VAULTWERK_SOURCE is only for testing with local files.
  local source="${VAULTWERK_SOURCE:-}"
  local -a secure=()
  if [[ -z "$source" ]]; then
    source="https://github.com/$REPO/releases/latest/download"
    secure=(--proto '=https' --tlsv1.2)
  fi

  local folder="${VAULTWERK_DIR:-/Applications}"
  if [[ -z "${VAULTWERK_DIR:-}" && ! -w "$folder" ]]; then
    folder="$HOME/Applications"
    mkdir -p "$folder"
  fi
  [[ -d "$folder" && -w "$folder" ]] || fail "the folder $folder does not exist or is not writable."
  folder="${folder:A}"
  local target="$folder/$NAME.app"

  # On the same disk as the target, so that putting the app in place is a single step.
  WORK="$(mktemp -d "$folder/.vaultwerk-install.XXXXXX")"
  TARGET="$target"
  trap 'clean_up' EXIT
  trap 'exit 130' INT TERM

  say "Downloading $NAME ..."
  curl -fL --progress-bar "${secure[@]}" -o "$WORK/$NAME.zip" "$source/$NAME.zip" || fail 'the download did not work.'
  curl -fsSL "${secure[@]}" -o "$WORK/$NAME.zip.sha256" "$source/$NAME.zip.sha256" || fail 'the checksum could not be downloaded.'
  (cd "$WORK" && shasum -a 256 -c "$NAME.zip.sha256" >/dev/null 2>&1) || fail 'the download is damaged. Please try again.'

  mkdir "$WORK/new"
  ditto -x -k "$WORK/$NAME.zip" "$WORK/new" || fail 'the download could not be unpacked.'
  local new="$WORK/new/$NAME.app"
  codesign --verify --deep --strict "$new" 2>/dev/null || fail 'the signature of the app is broken.'
  [[ "$(plutil -extract CFBundleIdentifier raw "$new/Contents/Info.plist" 2>/dev/null)" == "$BUNDLE_ID" ]] || fail 'the download contains a different app.'
  local version="$(plutil -extract CFBundleShortVersionString raw "$new/Contents/Info.plist")"

  if [[ -e "$target" ]]; then
    quit_app "$target"
    mv "$target" "$WORK/old.app" || fail "the old version in $folder could not be replaced."
  fi
  mv "$new" "$target" || fail "the app could not be moved to $folder."

  say "$NAME $version is installed in $folder."
  say "Open it from there or run: open ${(q)target}"
}

# Is this copy of the app running? Compares the beginning of the command, so that nothing else can match.
is_running() { ps -axo command= | awk -v p="$1/Contents/MacOS/" 'index($0, p) == 1 { found = 1 } END { exit !found }' }

# Asks the running app to quit, so that it can save first. Never forces it.
quit_app() {
  is_running "$1" || return 0
  say "Closing $NAME ..."
  osascript -e 'on run argv' -e 'tell application (item 1 of argv) to quit' -e 'end run' "$1" >/dev/null 2>&1 || true
  local i
  for i in {1..40}; do
    is_running "$1" || return 0
    sleep 0.5
  done
  fail "$NAME is still running. Quit it with Cmd + Q and run this command again. Nothing was changed."
}

main "$@"
