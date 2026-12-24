import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Texte, die macOS bei der Frage nach einer Berechtigung zeigt. Die Sprache wählt macOS selbst, nicht die App.
 * Englisch steht in der Info.plist und gilt für alle Sprachen ohne eigene Datei.
 * Aufruf: node macostexte.mts <Contents-Ordner der App>
 */
const SCHLUESSEL = {
  'macos.schreibtisch': 'NSDesktopFolderUsageDescription',
  'macos.dokumente': 'NSDocumentsFolderUsageDescription',
  // Der zweite Name gilt vor macOS 14. Ohne ihn beendet macOS 13 das Programm, sobald es fragt.
  'macos.erinnerungen': ['NSRemindersFullAccessUsageDescription', 'NSRemindersUsageDescription'],
  'macos.kalender': ['NSCalendarsFullAccessUsageDescription', 'NSCalendarsUsageDescription']
} as const

const inhalt = process.argv[2]
if (!inhalt) throw new Error('Der Ordner fehlt')
const sprachen = resolve(import.meta.dirname, '../sprachen')
for (const datei of readdirSync(sprachen).filter((d) => d.endsWith('.json'))) {
  const code = datei.replace('.json', '')
  const tabelle = JSON.parse(readFileSync(join(sprachen, datei), 'utf8')) as Record<string, unknown>
  const texte = Object.fromEntries(Object.entries(SCHLUESSEL).flatMap(([k, namen]) => (typeof tabelle[k] === 'string' ? [namen].flat().map((name) => [name, tabelle[k]]) : [])))
  if (!Object.keys(texte).length) continue
  const ordner = join(inhalt, 'Resources', `${code}.lproj`)
  mkdirSync(ordner, { recursive: true })
  const ziel = join(ordner, 'InfoPlist.strings')
  // Über JSON, damit Anführungszeichen im Text nichts kaputt machen.
  writeFileSync(ziel, JSON.stringify(texte))
  execFileSync('/usr/bin/plutil', ['-convert', 'xml1', ziel])
  if (code === 'en') for (const [name, text] of Object.entries(texte)) execFileSync('/usr/bin/plutil', ['-replace', name, '-string', String(text), join(inhalt, 'Info.plist')])
}
