import { dateiname, normal, ordnerVon } from './pfad'
import type { Eintrag } from './schnittstelle'

export interface Wikilink {
  ziel: string
  abschnitt: string
  text: string
}

/** Findet [[Ziel#Abschnitt|Text]] und ![[...]]. In Tabellen steht der Strich als \| */
export const wikilinkMuster = /(!?)\[\[([^\[\]\n]+)\]\]/g

export function zerlegeWikilink(inhalt: string): Wikilink {
  const strich = inhalt.indexOf('|')
  const links = (strich < 0 ? inhalt : inhalt.slice(0, strich)).replace(/\\$/, '').trim()
  const raute = links.indexOf('#')
  const ziel = (raute < 0 ? links : links.slice(0, raute)).trim()
  const abschnitt = raute < 0 ? '' : links.slice(raute + 1).trim()
  return { ziel, abschnitt, text: strich < 0 ? links : inhalt.slice(strich + 1).trim() || links }
}

export type Aufloesung =
  | { art: 'gefunden'; pfad: string }
  | { art: 'mehrdeutig'; pfade: string[] }
  | { art: 'fehlt' }

/** Schlägt Linkziele nach. Bei gleichen Namen wird nicht geraten, sondern "mehrdeutig" gemeldet. */
export function baueAufloeser(eintraege: readonly Eintrag[]): (ziel: string) => Aufloesung {
  const nachPfad = new Map<string, string>()
  const nachName = new Map<string, string[]>()
  for (const { pfad, art } of eintraege) {
    if (art === 'ordner') continue
    nachPfad.set(normal(pfad), pfad)
    const name = normal(dateiname(pfad))
    const liste = nachName.get(name)
    if (liste) liste.push(pfad)
    else nachName.set(name, [pfad])
  }

  return (ziel) => {
    const gesucht = normal(ziel).replace(/^\/+/, '')
    if (!gesucht) return { art: 'fehlt' }
    for (const name of [gesucht, `${gesucht}.md`]) {
      if (ordnerVon(name)) {
        const genau = nachPfad.get(name)
        if (genau) return { art: 'gefunden', pfad: genau }
      }
      const gleiche = (nachName.get(dateiname(name)) ?? []).filter(
        (p) => !ordnerVon(name) || normal(p).endsWith(`/${name}`)
      )
      if (gleiche.length === 1) return { art: 'gefunden', pfad: gleiche[0]! }
      if (gleiche.length > 1) return { art: 'mehrdeutig', pfade: gleiche }
    }
    return { art: 'fehlt' }
  }
}
