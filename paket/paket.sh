#!/bin/zsh
# Baut "dist/Vaultwerk.app" aus dem Build und dem vorhandenen Electron. Start: npm run paket
set -euo pipefail
cd "${0:A:h}/.."

NAME='Vaultwerk'
VERSION=$(node -p 'require("./package.json").version')
NEU=$(mktemp -d)/"$NAME.app"
INHALT="$NEU/Contents"

ditto node_modules/electron/dist/Electron.app "$NEU"
mv "$INHALT/MacOS/Electron" "$INHALT/MacOS/$NAME"
rm "$INHALT/Resources/default_app.asar" "$INHALT/Resources/electron.icns"
cp paket/symbol.icns "$INHALT/Resources/symbol.icns"

# Der Name aus package.json bestimmt den Ordner für Einstellungen und Sicherungen.
mkdir "$INHALT/Resources/app"
cp package.json "$INHALT/Resources/app/"
ditto out "$INHALT/Resources/app/out"
ditto library "$INHALT/Resources/library"
rm -f "$INHALT/Resources/library/build.mts" "$INHALT/Resources/library/README.md"
node paket/lizenzen.mts "$INHALT/Resources/lizenzen"

# Ohne diese Angabe liefen die Helfer nur ab der macOS-Version, auf der gebaut wird.
MACOS=$(plutil -extract LSMinimumSystemVersion raw "$INHALT/Info.plist")
baue() { xcrun swiftc -O -target "arm64-apple-macosx$MACOS" -o "$INHALT/Resources/$1" "paket/$1.swift" }
# Kleiner Helfer, der den Mac-Kalender liest. Braucht Xcode oder die Command Line Tools.
baue kalender
# Und einer, der über die Erinnerungen aufs iPhone meldet
baue erinnerung
for p in "$INHALT/MacOS/$NAME" "$INHALT/Resources/kalender" "$INHALT/Resources/erinnerung"; do
  [[ "$(vtool -show-build "$p" | awk '/minos/ { print $2; exit }')" == "$MACOS" ]] || { echo "$p läuft nicht ab macOS $MACOS"; exit 1 }
done

PLIST="$INHALT/Info.plist"
setze() { plutil -replace "$1" -string "$2" "$PLIST" }
setze CFBundleName "$NAME"
setze CFBundleDisplayName "$NAME"
setze CFBundleExecutable "$NAME"
setze CFBundleIconFile symbol.icns
setze CFBundleIdentifier local.vaultwerk
setze CFBundleShortVersionString "$VERSION"
setze CFBundleVersion "$VERSION"
setze LSApplicationCategoryType public.app-category.productivity
setze CFBundleDevelopmentRegion en
node paket/macostexte.mts "$INHALT"
for eintrag in ElectronAsarIntegrity NSAppTransportSecurity NSAudioCaptureUsageDescription \
  NSBluetoothAlwaysUsageDescription NSBluetoothPeripheralUsageDescription \
  NSCameraUsageDescription NSMicrophoneUsageDescription; do
  plutil -remove "$eintrag" "$PLIST"
done

node paket/schalter.mts "$INHALT/Frameworks/Electron Framework.framework/Versions/A/Electron Framework"

codesign --force --sign - "$INHALT/Resources/kalender"
codesign --force --sign - "$INHALT/Resources/erinnerung"
codesign --force --deep --sign - "$NEU"
codesign --verify --deep --strict "$NEU"

mkdir -p dist
rm -rf "dist/$NAME.app"
mv "$NEU" dist/
echo "Fertig: dist/$NAME.app, Version $VERSION"
