# Included plugins

A plugin adds a tab, and optionally a card, tasks and dates on the Today page. Every folder in here with a `plugin.ts` is one plugin. There is no list to maintain: a new folder shows up by itself, and deleting the folder removes the plugin.

Plugins in this folder are part of the app. They are reviewed, built with it and can use everything the app can. If you want to share a plugin without changing the app, build an installable one instead, see [docs/plugins.md](../../docs/plugins.md).

## Files

| File | What it does |
| --- | --- |
| `plugin.ts` | Registers the plugin: id, name, icon, folders it needs, settings, tasks and dates. Runs in the main process too, so no React here. |
| `ansicht.tsx` | Exports the tab (`Ansicht`) and optionally the card for Today (`Heutekarte`). |

With `bibliothek: 'learning'` the plugin is listed in the library and people add or remove it there. Without it, it is on as soon as its folder exists. `ausbildung` uses both: it appears by itself in vaults that have its folder.

The folder name is the id: lowercase letters, digits and hyphens.

## Smallest plugin

`src/plugins/hello/plugin.ts`

```ts
import { registriere } from '../../shared/plugins'

registriere({
  id: 'hello',
  name: () => 'Hello',
  beschreibung: () => 'Says hello.',
  symbol: 'sonne',
  felder: [{ id: 'who', art: 'text', name: 'Who', vorgabe: 'world' }]
})
```

`src/plugins/hello/ansicht.tsx`

```tsx
import type { Reiteransicht } from '../../renderer/src/reiter/verzeichnis'
import { pluginwert } from '../../shared/plugins'

const Hello = () => <h1>Hello {pluginwert('hello', 'who')}</h1>

export default { Ansicht: Hello } satisfies Reiteransicht
```

## Rules

- Read notes with `useTexte`, change them only with `dokumente.aendere`. That way backups and conflicts keep working.
- Keep code and styles in your folder. The core should not need to know a plugin by name.
- Anything that changes notes needs a test.
- The app has to work the same when your plugin is off.

`ausbildung` is a complete example. The types are in `src/shared/plugins.ts` and `src/renderer/src/reiter/verzeichnis.ts`.
