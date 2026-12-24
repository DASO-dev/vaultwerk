#!/bin/zsh
# Packt dist/Vaultwerk.app für den Download auf GitHub. Lädt nichts hoch. Start: npm run release
set -euo pipefail
cd "${0:A:h}/.."

VERSION=$(node -p 'require("./package.json").version')
[[ "$(plutil -extract CFBundleShortVersionString raw dist/Vaultwerk.app/Contents/Info.plist)" == "$VERSION" ]] || { echo "In dist liegt eine andere Version als $VERSION"; exit 1 }
[[ -z "$(git status --porcelain)" ]] || { echo 'Es gibt Änderungen, die noch nicht committet sind.'; exit 1 }

ZIEL=dist/release
rm -rf "$ZIEL"
mkdir -p "$ZIEL"
# Immer dieselben Namen, damit install.sh die neueste Fassung ohne Versionsnummer findet.
ditto -c -k --norsrc --noextattr --keepParent dist/Vaultwerk.app "$ZIEL/Vaultwerk.zip"
(cd "$ZIEL" && shasum -a 256 Vaultwerk.zip > Vaultwerk.zip.sha256)
echo "Fertig: $ZIEL, Version $VERSION. Hochgeladen ist nichts."
