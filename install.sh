#!/bin/zsh
# Installs or updates Vaultwerk. Usage:
#   curl -fsSL https://raw.githubusercontent.com/DASO-dev/vaultwerk/main/install.sh | zsh
#
# What it does: downloads the latest release from GitHub, compares its checksum, checks the signature and puts the
# app into your Applications folder. It needs no password and does not touch your notes or settings.
# On a new installation it asks whether to install Claude Code too. Only if you answer y, it runs the official
# installer from https://claude.ai/install.sh. Without a terminal to ask in, it installs Vaultwerk only.
# Set VAULTWERK_DIR to install into another folder, VAULTWERK_LANG=en or de to choose the language.
set -euo pipefail

REPO='DASO-dev/vaultwerk'
NAME='Vaultwerk'
BUNDLE_ID='local.vaultwerk'
CLAUDE_INSTALLER='https://claude.ai/install.sh'

WORK=''
TARGET=''
LOADER=''
GERMAN=0
FANCY=0
BLUE='' DIM='' BOLD='' GREEN='' YELLOW='' RESET=''

# Both languages side by side: L 'English' 'Deutsch'
L() { if (( GERMAN )); then print -rn -- "$2"; else print -rn -- "$1"; fi }
say() { print -r -- "$1" }
step() { print -r -- "  ${GREEN}✓${RESET} $1" }
fail() {
  print -ru2 -- ''
  print -ru2 -- "  ${YELLOW}$(L 'Vaultwerk was not installed:' 'Vaultwerk wurde nicht installiert:')${RESET} $1"
  exit 1
}

# Runs at the very end, also after an error or Ctrl + C. Puts the old version back if the new one is not in place.
clean_up() {
  if [[ -n "$LOADER" ]]; then kill "$LOADER" 2>/dev/null || true; fi
  if (( FANCY )); then print -n '\e[?25h'; fi
  if [[ -e "$WORK/old.app" && ! -e "$TARGET" ]]; then mv "$WORK/old.app" "$TARGET"; fi
  rm -rf "$WORK"
}

# Colors and animation only in a real terminal. Everything else gets plain lines.
set_up_look() {
  case "${VAULTWERK_LANG:-$(defaults read -g AppleLanguages 2>/dev/null | sed -n '2s/[^a-zA-Z-]//gp')}" in
    de*) GERMAN=1 ;;
  esac
  [[ -t 1 && "${TERM:-dumb}" != dumb ]] || return 0
  FANCY=1
  [[ -z "${NO_COLOR:-}" ]] || return 0
  BLUE=$'\e[38;5;75m' DIM=$'\e[2m' BOLD=$'\e[1m' GREEN=$'\e[32m' YELLOW=$'\e[33m' RESET=$'\e[0m'
}

logo() {
  (( FANCY )) || return 0
  local -a lines=(
    '██╗   ██╗ █████╗ ██╗   ██╗██╗  ████████╗██╗    ██╗███████╗██████╗ ██╗  ██╗'
    '██║   ██║██╔══██╗██║   ██║██║  ╚══██╔══╝██║    ██║██╔════╝██╔══██╗██║ ██╔╝'
    '██║   ██║███████║██║   ██║██║     ██║   ██║ █╗ ██║█████╗  ██████╔╝█████╔╝ '
    '╚██╗ ██╔╝██╔══██║██║   ██║██║     ██║   ██║███╗██║██╔══╝  ██╔══██╗██╔═██╗ '
    ' ╚████╔╝ ██║  ██║╚██████╔╝███████╗██║   ╚███╔███╔╝███████╗██║  ██║██║  ██╗'
    '  ╚═══╝  ╚═╝  ╚═╝ ╚═════╝ ╚══════╝╚═╝    ╚══╝╚══╝ ╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝'
  )
  local -a shades=(75 75 39 39 33 33)
  local columns="$(stty size </dev/tty 2>/dev/null | awk '{ print $2 }')"
  local i
  say ''
  if (( ${columns:-80} >= 78 )); then
    for i in {1..6}; do
      if [[ -n "$BLUE" ]]; then print -rn -- $'\e[38;5;'"${shades[$i]}m"; fi
      say "  ${lines[$i]}${RESET}"
      sleep 0.05
    done
  else
    say "  ${BOLD}${BLUE}V A U L T W E R K${RESET}"
  fi
  say ''
  say "  $(L 'Your Obsidian vault as a daily overview' 'Dein Obsidian-Vault als Übersicht für jeden Tag')"
  say ''
}

# Draws one line: bar, percent, megabytes
bar() {
  local -i size=$1 total=$2 width=32 done_cells=0 percent=0 i
  if (( total > 0 )); then
    percent=$(( size >= total ? 100 : size * 100 / total ))
    done_cells=$(( percent * width / 100 ))
  fi
  local full='' empty=''
  for (( i = 0; i < width; i++ )); do
    if (( i < done_cells )); then full+='█'; else empty+='░'; fi
  done
  printf '\r  %s%s%s%s%s %3d %%  %s%d MB%s\e[K' "$BLUE" "$full" "$RESET$DIM" "$empty" "$RESET" "$percent" "$DIM" "$(( size / 1000000 ))" "$RESET"
}

# download address file [curl options]
download() {
  local address="$1" file="$2"
  shift 2
  if (( ! FANCY )); then
    curl -fsSL "$@" -o "$file" "$address"
    return
  fi
  local -i total=0 size=0
  total="$(curl -fsSIL "$@" "$address" 2>/dev/null | tr -d '\r' | awk 'tolower($1) == "content-length:" { n = $2 } END { print n + 0 }')" || total=0
  print -n '\e[?25l'
  curl -fsSL "$@" -o "$file" "$address" 2>/dev/null &
  LOADER=$!
  while kill -0 "$LOADER" 2>/dev/null; do
    size="$(stat -f %z "$file" 2>/dev/null || print 0)"
    bar "$size" "$total"
    sleep 0.1
  done
  local -i result=0
  wait "$LOADER" || result=$?
  LOADER=''
  print -n '\r\e[K\e[?25h'
  return $result
}

find_claude() {
  local place
  for place in "$HOME/.local/bin/claude" /opt/homebrew/bin/claude /usr/local/bin/claude "$(command -v claude 2>/dev/null || true)"; do
    if [[ -n "$place" && -x "$place" ]]; then return 0; fi
  done
  return 1
}

# Asks in the terminal, because the input of this script is the script itself. Yes only if someone says so.
ask() {
  local answer='' i
  for i in {1..3}; do
    print -rn -- "  ${BOLD}$1${RESET} ${DIM}[y/n]${RESET} "
    IFS= read -r answer </dev/tty || return 1
    case "${answer:l}" in
      y|yes|j|ja) return 0 ;;
      n|no|nein) return 1 ;;
    esac
    say "  $(L 'Please answer y or n.' 'Bitte antworte mit y oder n.')"
  done
  return 1
}

# Vaultwerk is already in place here. Whatever happens now, it stays installed.
offer_claude() {
  if find_claude; then
    step "$(L 'Claude Code is already on this Mac' 'Claude Code ist auf diesem Mac schon da')"
    return 0
  fi
  if (( ! FANCY )) || ! { : </dev/tty } 2>/dev/null; then return 0; fi
  say ''
  say "  $(L 'With Claude Code, Vaultwerk can sort your thoughts and work on projects.' 'Mit Claude Code sortiert Vaultwerk deine Gedanken und arbeitet an Projekten.')"
  say "  ${DIM}$(L 'It needs a paid Claude account. Everything else works without it.' 'Es braucht ein bezahltes Claude-Konto. Alles andere geht auch ohne.')${RESET}"
  say ''
  if ! ask "$(L 'Install Claude Code now?' 'Claude Code gleich mit installieren?')"; then
    say "  ${DIM}$(L 'Skipped. You can do this later in the settings of Vaultwerk.' 'Übersprungen. Das geht auch später in den Einstellungen von Vaultwerk.')${RESET}"
    return 0
  fi
  say ''
  say "  ${DIM}$(L 'Starting the official installer from claude.ai. This can take a few minutes.' 'Startet die offizielle Installation von claude.ai. Das kann ein paar Minuten dauern.')${RESET}"
  say ''
  # VAULTWERK_CLAUDE_SOURCE is only for testing with a local file.
  local file="$WORK/claude.sh"
  local -a secure=()
  if [[ -z "${VAULTWERK_CLAUDE_SOURCE:-}" ]]; then secure=(--proto '=https' --proto-redir '=https' --tlsv1.2); fi
  if curl -fsSL "${secure[@]}" -o "$file" "${VAULTWERK_CLAUDE_SOURCE:-$CLAUDE_INSTALLER}" && bash "$file" </dev/null && find_claude; then
    say ''
    step "$(L 'Claude Code is installed. Sign in from the settings of Vaultwerk' 'Claude Code ist installiert. Anmelden kannst du dich in den Einstellungen von Vaultwerk')"
    # The installer warns about this on most new Macs.
    if [[ ":$PATH:" != *":$HOME/.local/bin:"* ]]; then
      say "    ${DIM}$(L 'You can ignore the note about PATH above, Vaultwerk finds Claude Code anyway.' 'Den Hinweis zu PATH kannst du übergehen, Vaultwerk findet Claude Code trotzdem.')${RESET}"
    fi
  else
    say ''
    say "  ${YELLOW}$(L 'Claude Code could not be installed.' 'Claude Code ließ sich nicht installieren.')${RESET} $(L 'Vaultwerk works without it, and its settings show how to try again.' 'Vaultwerk geht auch ohne, und in den Einstellungen steht, wie du es noch einmal versuchst.')"
  fi
}

# Everything is in functions and starts in the last line, so a download that stops halfway runs nothing.
main() {
  [[ "$(uname -s)" == Darwin ]] || fail 'this script is for macOS only.'
  set_up_look
  [[ "$(sysctl -n hw.optional.arm64 2>/dev/null || print 0)" == 1 ]] || fail "$(L 'you need a Mac with an Apple chip.' 'Du brauchst einen Mac mit Apple-Chip.')"
  local macos="$(sw_vers -productVersion)"
  (( ${macos%%.*} >= 13 )) || fail "$(L "you need macOS 13 or later, this Mac has $macos." "Du brauchst macOS 13 oder neuer, auf diesem Mac läuft $macos.")"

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
  [[ -d "$folder" && -w "$folder" ]] || fail "$(L "the folder $folder does not exist or is not writable." "Den Ordner $folder gibt es nicht, oder er lässt sich nicht beschreiben.")"
  folder="${folder:A}"
  local target="$folder/$NAME.app"

  # On the same disk as the target, so that putting the app in place is a single step.
  WORK="$(mktemp -d "$folder/.vaultwerk-install.XXXXXX")"
  TARGET="$target"
  trap 'clean_up' EXIT
  trap 'exit 130' INT TERM

  logo
  if (( ! FANCY )); then say "$(L "Downloading $NAME ..." "Lädt $NAME ...")"; fi
  download "$source/$NAME.zip" "$WORK/$NAME.zip" "${secure[@]}" || fail "$(L 'the download did not work.' 'Der Download hat nicht geklappt.')"
  curl -fsSL "${secure[@]}" -o "$WORK/$NAME.zip.sha256" "$source/$NAME.zip.sha256" || fail "$(L 'the checksum could not be downloaded.' 'Die Prüfsumme ließ sich nicht laden.')"
  step "$(L 'Downloaded' 'Geladen')"
  (cd "$WORK" && shasum -a 256 -c "$NAME.zip.sha256" >/dev/null 2>&1) || fail "$(L 'the download is damaged. Please try again.' 'Der Download ist beschädigt. Bitte versuch es noch einmal.')"

  mkdir "$WORK/new"
  ditto -x -k "$WORK/$NAME.zip" "$WORK/new" || fail "$(L 'the download could not be unpacked.' 'Der Download ließ sich nicht entpacken.')"
  local new="$WORK/new/$NAME.app"
  codesign --verify --deep --strict "$new" 2>/dev/null || fail "$(L 'the signature of the app is broken.' 'Die Signatur der App stimmt nicht.')"
  [[ "$(plutil -extract CFBundleIdentifier raw "$new/Contents/Info.plist" 2>/dev/null)" == "$BUNDLE_ID" ]] || fail "$(L 'the download contains a different app.' 'Im Download steckt eine andere App.')"
  local version="$(plutil -extract CFBundleShortVersionString raw "$new/Contents/Info.plist")"
  step "$(L 'Download is complete and undamaged' 'Download ist vollständig und unbeschädigt')"

  local update=0
  if [[ -e "$target" ]]; then
    update=1
    quit_app "$target"
    mv "$target" "$WORK/old.app" || fail "$(L "the old version in $folder could not be replaced." "Die alte Version in $folder ließ sich nicht ersetzen.")"
  fi
  mv "$new" "$target" || fail "$(L "the app could not be moved to $folder." "Die App ließ sich nicht nach $folder legen.")"
  step "$(L "$NAME $version is installed in $folder." "$NAME $version ist installiert in $folder.")"

  # Who said no once is not asked again with every update.
  if (( ! update )); then offer_claude; fi

  say ''
  say "  $(L 'Open Vaultwerk:' 'Vaultwerk öffnen:') ${BOLD}open ${(q)target}${RESET}"
  say ''
}

# Is this copy of the app running? Compares the beginning of the command, so that nothing else can match.
is_running() { ps -axo command= | awk -v p="$1/Contents/MacOS/" 'index($0, p) == 1 { found = 1 } END { exit !found }' }

# Asks the running app to quit, so that it can save first. Never forces it.
quit_app() {
  is_running "$1" || return 0
  say "  $(L "Closing $NAME ..." "Beendet $NAME ...")"
  osascript -e 'on run argv' -e 'tell application (item 1 of argv) to quit' -e 'end run' "$1" >/dev/null 2>&1 || true
  local i
  for i in {1..40}; do
    is_running "$1" || return 0
    sleep 0.5
  done
  fail "$(L "$NAME is still running. Quit it with Cmd + Q and run this command again. Nothing was changed." "$NAME läuft noch. Beende es mit Cmd + Q und führe den Befehl noch einmal aus. Geändert wurde nichts.")"
}

main "$@"
