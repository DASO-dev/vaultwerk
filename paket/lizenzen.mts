import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * Legt alle Lizenztexte in die App: die eigene Lizenz und die aller fremden Bausteine. Bricht ab, wenn zu einem Baustein
 * der Text fehlt oder seine Lizenz noch niemand angesehen hat.
 * Aufruf: node lizenzen.mts <Zielordner>
 */
const WURZEL = resolve(import.meta.dirname, '..')
/** Erlauben alle die Weitergabe zusammen mit der App, solange ihr Text dabei ist */
const GEPRUEFT = new Set(['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0'])
/** Stehen in der Paketliste nur unter Entwicklung, legen aber kleine Hilfen in den fertigen Code */
const AUCH = ['vite', 'rolldown']

interface Paket {
  version?: string
  license?: string
  dev?: boolean
}

export interface Baustein {
  name: string
  version: string
  lizenz: string
  text: string
}

export function bausteine(): Baustein[] {
  const { packages } = JSON.parse(readFileSync(join(WURZEL, 'package-lock.json'), 'utf8')) as { packages: Record<string, Paket> }
  return Object.entries(packages)
    .map(([ort, p]) => ({ ort, name: ort.replace(/^.*node_modules\//, ''), p }))
    .filter(({ ort, name, p }) => ort && (!p.dev || AUCH.includes(name)))
    .map(({ ort, name, p }) => {
      const lizenz = p.license ?? 'unbekannt'
      if (!GEPRUEFT.has(lizenz)) throw new Error(`Lizenz „${lizenz}“ von ${name} ist noch nicht geprüft.`)
      const ordner = join(WURZEL, ort)
      const datei = readdirSync(ordner).find((d) => /^(licen[cs]e|copying)(\.|$)/i.test(d))
      if (!datei) throw new Error(`Zu ${name} fehlt der Lizenztext.`)
      return { name, version: p.version ?? '', lizenz, text: readFileSync(join(ordner, datei), 'utf8').trim() }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Übernommene Zeichnungen, die nicht als Paket installiert sind */
const uebernommen = (): Baustein[] => [
  { name: 'Tabler Icons (14 icons)', version: '3.61.0', lizenz: 'MIT', text: readFileSync(join(WURZEL, 'paket/lizenz-tabler.txt'), 'utf8').trim() }
]

const strich = '-'.repeat(78)

export const uebersicht = (liste: readonly Baustein[]): string => `Third-party software in Vaultwerk

Vaultwerk itself is licensed under LICENSE.md and LICENSE-WORK-USE.md in this folder.
It contains the software listed below, which keeps its own licenses.

Electron: see "Electron LICENSE.txt"
Chromium, Node.js, FFmpeg and other parts of Electron: see "Electron LICENSES.chromium.html"
Weather data: Open-Meteo.com, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
The free Open-Meteo service is for non-commercial use only. Weather is off until you choose a location.

${liste.map((b) => `${b.name} ${b.version} (${b.lizenz})`).join('\n')}

${liste.map((b) => `${strich}\n${b.name} ${b.version}\n${strich}\n\n${b.text}\n`).join('\n')}`

export function legeAb(ziel: string): void {
  const liste = [...bausteine(), ...uebernommen()]
  rmSync(ziel, { recursive: true, force: true })
  mkdirSync(ziel, { recursive: true })
  for (const d of ['LICENSE.md', 'LICENSE-WORK-USE.md', 'NOTICE']) copyFileSync(join(WURZEL, d), join(ziel, d))
  const electron = join(WURZEL, 'node_modules/electron/dist')
  copyFileSync(join(electron, 'LICENSE'), join(ziel, 'Electron LICENSE.txt'))
  copyFileSync(join(electron, 'LICENSES.chromium.html'), join(ziel, 'Electron LICENSES.chromium.html'))
  writeFileSync(join(ziel, 'Third-party licenses.txt'), uebersicht(liste))
  console.log(`Lizenztexte: ${liste.length} Bausteine, dazu Electron und Chromium`)
}

if (import.meta.main) {
  const ziel = process.argv[2]
  if (!ziel) throw new Error('Der Zielordner fehlt')
  legeAb(resolve(ziel))
}
