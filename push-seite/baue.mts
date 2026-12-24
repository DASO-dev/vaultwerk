import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Stellt die Seite „Meldungen“ zum Hochladen zusammen, mit den Texten aller Sprachen. Lädt nichts hoch.
 * Aufruf: npm run seite. Ergebnis: dist/meldungen (Repository "meldungen") und dist/meldungen-wurzel (konto.github.io)
 */
const wurzel = resolve(import.meta.dirname, '..')

type Satz = string | Record<string, string>
export function texte(): Record<string, Record<string, Satz>> {
  const alle: Record<string, Record<string, Satz>> = {}
  for (const datei of readdirSync(join(wurzel, 'sprachen')).filter((d) => d.endsWith('.json'))) {
    const tabelle = JSON.parse(readFileSync(join(wurzel, 'sprachen', datei), 'utf8')) as Record<string, Satz>
    const eigene = Object.entries(tabelle).filter(([k]) => k.startsWith('seite.')).map(([k, v]) => [k.slice('seite.'.length), v] as const)
    if (eigene.length) alle[datei.replace('.json', '')] = Object.fromEntries(eigene)
  }
  return alle
}

export function baueSeite(ziel: string): void {
  for (const [von, nach] of [['push-seite', 'meldungen'], ['push-wurzel', 'meldungen-wurzel']] as const) {
    const ordner = join(ziel, nach)
    rmSync(ordner, { recursive: true, force: true })
    mkdirSync(ordner, { recursive: true })
    for (const d of readdirSync(join(wurzel, von)).filter((d) => !d.startsWith('.') && !d.endsWith('.mts'))) copyFileSync(join(wurzel, von, d), join(ordner, d))
  }
  writeFileSync(join(ziel, 'meldungen/texte.js'), `// Erzeugt aus sprachen/, nicht von Hand ändern.\nexport const TEXTE = ${JSON.stringify(texte(), null, 1)}\n`)
}

if (import.meta.main) {
  baueSeite(join(wurzel, 'dist'))
  console.log('Fertig: dist/meldungen und dist/meldungen-wurzel. Hochgeladen ist nichts.')
}
