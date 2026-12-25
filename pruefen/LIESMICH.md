# App von außen prüfen

`npm run oberflaeche` geht von selbst alle Seiten in fünf Designs durch, hell und dunkel, groß und klein, und meldet überlaufenden oder zu blassen Text, verdeckte Knöpfe und Fehler. Nach jeder Änderung am Aussehen laufen lassen. Dauert gut eine Minute, dabei erscheint kurz ein Fenster.

Von Hand geht es so:

Startet die App mit eigenem Profil und dem Demo-Vault, nie mit dem echten Vault.

`npm run demo` baut `demo-vault`, `demo-vault-en` und `demo-code` neu, mit erfundenen Notizen aus `demo/de` und `demo/en` und Tagen ab heute. Den englischen öffnet `TESTVAULT=demo-vault-en`. Änderungen darin gehen dabei verloren. Platzhalter in den Notizen: `@-1@` ist gestern, `@+2@` übermorgen, `@CODE@` der Code-Ordner.

```bash
npm run demo
npm run build
P=$(mktemp -d)
env -u ELECTRON_RENDERER_URL npx electron . --user-data-dir=$P --remote-debugging-port=9333 &
node pruefen/cdp.mjs "(async()=>{$(cat pruefen/hilfe.js) $(cat pruefen/region.js) await w(500); k('Einstellungen'); return blockiert()})()" bild.png
pkill -f "user-data-dir=$P"
```

- `cdp.mjs`: führt JavaScript in der App aus und macht auf Wunsch ein Bild
- `hilfe.js`: `w` wartet, `bis` wartet auf eine Bedingung, `k` klickt einen Knopf nach Text, `tippe` füllt ein Feld, `karte` sucht eine Karte
- Bilder zeigen die Seitenleiste durchsichtig, weil das Glas von macOS fehlt. Vorher `document.documentElement.style.background` setzen
- `region.js`: `blockiert()` findet Knöpfe, die unter der Ziehfläche des Fensters liegen. Nachgestellte Klicks merken das nicht, bei jeder Änderung oben im Fenster prüfen
- `ansehen.js`: `gehe` wechselt den Reiter, `pruefe` findet überlaufenden Text, `kontrast` zu blassen
- Eigenes Profil ist Pflicht. Hängt noch eine Testapp am Port 9333, zuerst diese beenden

`neugierig` ist ein Plugin, das alles versucht, was Plugins nicht dürfen. Nach jeder Änderung an `src/main/pluginraum.ts` und nach jedem neuen Electron laufen lassen: mit `PLUGINWAHL` auf den Ordner starten, „Eigenes hinzufügen“, „Ordner auswählen“, Reiter öffnen, dann in `document.querySelector('webview').executeJavaScript('window.ergebnis')` nachsehen. Den Anschluss eines eigenen Servers zum Mithören trägt man vorher unter `{"neugierig":{"port":9555}}` in `plugin-speicher.json` im Prüfprofil ein.

Schalter nur für Prüfungen, in der fertigen App ohne Wirkung: `TESTVAULT` (leer: wie beim allerersten Start), `OBSIDIAN` (Datei mit Vaultliste), `VAULTWAHL`, `CODEWAHL`, `CLAUDE_STAND`, `CLAUDE_ERSATZ`, `SORTIERER`, `SPRACHE` (Sprachen des Macs, zum Beispiel `en`), `ERINNERUNG`, `KALENDER`, `NETZ`, `EXTRAS`, `PUSHSEITE`, `GITHUB_ERSATZ`, `THEMEDATEI`, `SKILLWAHL`, `PLUGINWAHL`, `NEUHEIT` (Version, die es auf GitHub gäbe), `PLIST`, `CODEORT` (Ordner für neue Code-Projekte), `LINKNETZ` (`1`: Links zu GitHub wirklich laden).
