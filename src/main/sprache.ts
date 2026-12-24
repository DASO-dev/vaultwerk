import { readFileSync } from 'node:fs'
import { kenntSprache } from '../shared/sprache'

/** Gewählte Sprache aus den Einstellungen, leer für "wie der Mac". Sofort gelesen, weil Menüs und Fenster sie gleich brauchen. */
export function liesSprachwahl(datei: string): string {
  try {
    const { sprache } = JSON.parse(readFileSync(datei, 'utf8')) as { sprache?: unknown }
    return typeof sprache === 'string' && kenntSprache(sprache) ? sprache : ''
  } catch {
    return ''
  }
}
