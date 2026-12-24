import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Baut index.json aus allem, was in diesem Ordner liegt. Start: npm run bibliothek
 * Ein Test vergleicht das Ergebnis, damit niemand eine Datei ändert, ohne dass die Prüfsumme es zeigt.
 */
const ORT = import.meta.dirname
type Objekt = Record<string, unknown>

const ordner = (pfad: string): string[] =>
  existsSync(pfad) ? readdirSync(pfad, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []

function dateien(pfad: string, vor = ''): string[] {
  return readdirSync(pfad, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .flatMap((e) => (e.isDirectory() ? dateien(join(pfad, e.name), `${vor}${e.name}/`) : [`${vor}${e.name}`]))
    .sort()
}
const summen = (pfad: string): Record<string, string> =>
  Object.fromEntries(dateien(pfad).map((d) => [d, createHash('sha256').update(readFileSync(join(pfad, d))).digest('hex')]))
const json = (pfad: string): Objekt => JSON.parse(readFileSync(pfad, 'utf8')) as Objekt
/** Eine Zeile aus dem Kopf von SKILL.md */
const kopf = (text: string, name: string): string => (new RegExp(`^\\s*${name}:\\s*(.+)$`, 'm').exec(/^---\n([^]*?)\n---/.exec(text)?.[1] ?? '')?.[1] ?? '').replace(/^"(.*)"$/, '$1')

export function baueVerzeichnis(): string {
  const plugins = ordner(join(ORT, 'plugins')).map((id) => ({ manifest: json(join(ORT, 'plugins', id, 'plugin.json')), files: summen(join(ORT, 'plugins', id)) }))
  const themes = readdirSync(join(ORT, 'themes')).filter((n) => n.endsWith('.json')).sort().map((n) => json(join(ORT, 'themes', n)))
  // Kurze Beschreibung für Menschen. Die in SKILL.md ist für Claude und bleibt englisch.
  const texte = json(join(ORT, 'skills', 'texte.json'))
  const skills = ordner(join(ORT, 'skills')).map((name) => {
    const text = readFileSync(join(ORT, 'skills', name, 'SKILL.md'), 'utf8')
    return { name, ...(texte[name] ? { summary: texte[name] } : {}), description: kopf(text, 'description'), author: kopf(text, 'author'), files: summen(join(ORT, 'skills', name)) }
  })
  return `${JSON.stringify({ format: 1, plugins, themes, skills }, null, 2)}\n`
}

if (process.argv[1] === import.meta.filename) {
  const neu = baueVerzeichnis()
  writeFileSync(join(ORT, 'index.json'), neu)
  const { plugins, themes, skills } = JSON.parse(neu) as Record<string, unknown[]>
  console.log(`index.json: ${plugins!.length} Plugins, ${themes!.length} Themes, ${skills!.length} Skills`)
}
