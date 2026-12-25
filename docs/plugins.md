# Building a plugin

A plugin adds its own tab to Vaultwerk. It is a folder with a few files, written in plain JavaScript. No build step, no framework.

```
my-plugin/
  plugin.json   name, version, permissions
  main.js       your code, loaded as a module
  style.css     optional
```

You do not have to write it yourself: the skill `build-vaultwerk-plugin` from the library teaches Claude everything on this page.

Complete examples are in [`library/plugins`](../library/plugins).

## Try it

1. Create a folder with the files below.
2. In Vaultwerk, open **Extensions**, then **Plugins**, choose **Add your own** and then **Choose a folder**.
3. Vaultwerk shows what the plugin may do. Install it, and the tab appears.
4. After a change, load the folder again.

`plugin.json`

```json
{
  "id": "open-tasks",
  "name": { "en": "Open tasks", "de": "Offene Aufgaben" },
  "description": "Counts the open tasks in the vault.",
  "version": "1.0.0",
  "author": "Your name",
  "icon": "haken",
  "minApp": "1.26.0",
  "permissions": ["notes.read"],
  "settings": []
}
```

`main.js`

```js
const notes = await vaultwerk.notes.list()
let open = 0
for (const { path } of notes) {
  const note = await vaultwerk.notes.read(path)
  open += note?.text.match(/^\s*- \[ \] \S/gm)?.length ?? 0
}
document.getElementById('app').innerHTML = `<h1>Open tasks</h1><p class="card">${open}</p>`
```

## plugin.json

| Field | Meaning |
| --- | --- |
| `id` | Lowercase letters, digits and hyphens, starting with a letter. Never change it later. |
| `name`, `description` | A text, or one text per language: `{ "en": "…", "de": "…" }` |
| `version` | Three numbers such as `1.0.0` |
| `author` | Shown before installing |
| `icon` | Name of an icon from [`Symbol.tsx`](../src/renderer/src/bausteine/Symbol.tsx), for example `karten`, `balken`, `graph` |
| `category` | Only for the library: `planning`, `overview`, `rediscover`, `focus`, `learning` or `care` |
| `minApp` | Oldest version of Vaultwerk it works with |
| `permissions` | See below. Leave the list empty if you do not need notes. |
| `settings` | Fields that Vaultwerk shows for you: `{ "id", "type": "text" \| "date" \| "switch", "name", "hint", "default" }` |

## Permissions

| Permission | Allows |
| --- | --- |
| `notes.read` | List and read all notes in vaults where the plugin is on |
| `notes.write` | Change notes and create new ones. Vaultwerk makes a backup before every change. |

Everyone sees these before installing. If an update asks for more, they are asked again.

Plugins can never go online, read other files, start programs, or delete and move notes. There is no permission for that. Every plugin runs in its own sandboxed process, and the app checks each request.

## What you can call

Everything is on `window.vaultwerk` and returns a promise.

| Call | Returns |
| --- | --- |
| `info()` | `{ id, version, language, permissions }` |
| `setting(id)` | Value from the settings, as text. A switch is `"ja"` or empty. |
| `notes.list()` | `[{ path, modified, size }]` |
| `notes.read(path)` | `{ text, version, writable }`, or `null` if the note is gone |
| `notes.write(path, text, version)` | `{ ok: true, version }`, or `{ ok: false, reason: "changed" \| "missing" }` |
| `notes.create(path, text)` | Like `write`. Never replaces a note. The folder has to exist. |
| `notes.open(path)` | Opens the note in Vaultwerk |
| `notes.onChange(callback)` | Calls you with changed paths. Returns a function that stops it. |
| `storage.get(key)`, `storage.set(key, value)` | Your own data, up to 1 MB per vault |
| `notify(text)` | Shows a short message at the bottom of the window |

`version` is a fingerprint of the text you read. If someone changed the note in the meantime, nothing is overwritten and you get `"changed"`. Read again and repeat your change. A plugin can make up to 30 changes in 10 seconds.

## Looks

Your page starts with fitting basics for headings, buttons, fields and `.card`. Use these variables and your plugin follows the theme, light and dark:

`--vw-accent`, `--vw-on-accent`, `--vw-text`, `--vw-text-muted`, `--vw-card`, `--vw-line`, `--vw-hover`, `--vw-good`, `--vw-warning`, `--vw-bad`, `--vw-radius`, `--vw-font`

## Share it

1. Put the folder into `library/plugins/<id>`.
2. Run `npm run library` and `npm test`.
3. Open a pull request. Say what the plugin does and why it needs its permissions.

We read every line before a plugin gets in, and again for every update. Please keep the code readable, do not minify it, and include third-party code only with its license. Themes go into `library/themes`, skills into `library/skills`.
