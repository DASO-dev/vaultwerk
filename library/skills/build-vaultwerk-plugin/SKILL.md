---
name: build-vaultwerk-plugin
description: Builds or changes a plugin for the Mac app Vaultwerk. Use when the user wants their own tab, tool or overview inside Vaultwerk, or mentions plugin.json, main.js or window.vaultwerk.
metadata:
  author: DASO
  category: code
---

# Build a Vaultwerk plugin

A plugin is a folder with plain JavaScript, no build step and no framework. It adds one tab.

```
my-plugin/
  plugin.json   required
  main.js       required, loaded as an ES module, may use top-level await
  style.css     optional
```

## plugin.json

```json
{
  "id": "my-plugin",
  "name": { "en": "My plugin", "de": "Mein Plugin" },
  "description": { "en": "One sentence.", "de": "Ein Satz." },
  "version": "1.0.0",
  "author": "Name",
  "icon": "haken",
  "minApp": "1.26.0",
  "permissions": ["notes.read"],
  "settings": [{ "id": "folder", "type": "text", "name": "Folder", "hint": "Empty for all notes" }]
}
```

- `id`: lowercase letters, digits, hyphens. It never changes later.
- `icon`: for example `haken`, `karten`, `balken`, `graph`, `heute`, `notizen`, `projekte`, `suche`, `kalender`, `uhr`, `tabelle`, `tafel`, `marke`, `kette`, `stift`, `plugin`
- `permissions`: `notes.read`, `notes.write` or empty. Ask only for what is needed.
- `settings` types: `text`, `date`, `switch`. A switch reads as `"ja"` or empty.

## API, everything returns a promise

```js
await vaultwerk.info()                          // { id, version, language, permissions }
await vaultwerk.setting('folder')
await vaultwerk.notes.list()                    // [{ path, modified, size }]
await vaultwerk.notes.read(path)                // { text, version, writable } or null
await vaultwerk.notes.write(path, text, version) // { ok, version } or { ok: false, reason: 'changed' | 'missing' }
await vaultwerk.notes.create(path, text)        // never replaces a note, the folder must exist
await vaultwerk.notes.open(path)
vaultwerk.notes.onChange((paths) => {})         // returns a function that stops it
await vaultwerk.storage.get(key)                // own data, up to 1 MB per vault
await vaultwerk.storage.set(key, value)
await vaultwerk.notify('Short message')
```

## Rules

- There is no internet, no other files, no external scripts, fonts or images. Do not try to work around it.
- Render into `document.getElementById('app')`. Use `textContent`, never `innerHTML` with text from notes.
- Use the variables `--vw-accent`, `--vw-on-accent`, `--vw-text`, `--vw-text-muted`, `--vw-card`, `--vw-line`, `--vw-hover`, `--vw-good`, `--vw-warning`, `--vw-bad`, `--vw-radius`, `--vw-font` instead of fixed colors, so that light, dark and every theme work. `.card`, `.muted` and `button.primary` exist already.
- When writing: read again right before, change only the affected line, handle `changed`. At most 30 changes in 10 seconds.
- Texts in English and German, chosen by `info().language`.
- Show something useful when there are no notes yet.

## Finish

Check `main.js` with `node --check`. Then tell the user: Vaultwerk, Extensions, Plugins, *Add your own*, *Choose a folder*. After a change they load the folder again.
