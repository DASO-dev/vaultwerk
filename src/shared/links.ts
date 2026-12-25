import { anzeigename, dateiname, normal, ordnerVon } from './pfad'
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

/** [Text](Ziel.md), aber keine Bilder */
const markdownlink = /(?<!!)\[[^\]\n]*\]\((<[^>\n]+>|[^)\s]+)(?:\s+"[^"]*")?\)/g

/**
 * Adresse aus einem Markdown-Link als Ziel im Vault, so geschrieben wie in [[...]]. Leer bei Adressen im Internet.
 * von ist die Notiz mit dem Link, denn "../Work/Tools.md" gilt ab ihrem Ordner.
 */
export function zielAusAdresse(roh: string, von: string): string {
  const adresse = roh.replace(/^<(.*)>$/, '$1')
  if (!adresse || /^(?:[a-z][a-z\d+.-]*:|\/\/|www\.)/i.test(adresse)) return ''
  let text = adresse
  try {
    text = decodeURIComponent(adresse)
  } catch {
    // Ein % ohne Zahl dahinter gehört wohl zum Namen.
  }
  const raute = text.indexOf('#')
  const [pfad, abschnitt] = raute < 0 ? [text, ''] : [text.slice(0, raute), text.slice(raute)]
  if (!pfad) return abschnitt
  const teile = pfad.startsWith('/') ? [] : ordnerVon(von).split('/').filter(Boolean)
  for (const teil of pfad.split('/')) {
    if (teil === '..') teile.pop()
    else if (teil && teil !== '.') teile.push(teil)
  }
  return `${teile.join('/')}${abschnitt}`
}

/** Schlägt das Ziel aus zielAusAdresse nach. Obsidian schreibt dort oft nur den Namen, ohne den Ordner. */
export function loeseAdresse(ziel: string, roh: string, aufloesen: (ziel: string) => Aufloesung): string {
  const { ziel: pfad, abschnitt } = zerlegeWikilink(ziel)
  if (!pfad || aufloesen(pfad).art !== 'fehlt') return ziel
  const kurz = zielAusAdresse(roh, '')
  return aufloesen(zerlegeWikilink(kurz).ziel).art === 'fehlt' ? ziel : `${zerlegeWikilink(kurz).ziel}${abschnitt && `#${abschnitt}`}`
}

/** Notizen und Dateien, auf die eine Zeile verweist, egal in welcher Schreibweise */
export function verweise(zeile: string, von: string, aufloesen: (ziel: string) => Aufloesung): string[] {
  const ziele = [...zeile.matchAll(wikilinkMuster)].map((t) => zerlegeWikilink(t[2]!).ziel)
  for (const [, roh = ''] of zeile.includes('](') ? zeile.matchAll(markdownlink) : []) {
    const ziel = zielAusAdresse(roh, von)
    if (ziel && !ziel.startsWith('#')) ziele.push(zerlegeWikilink(loeseAdresse(ziel, roh, aufloesen)).ziel)
  }
  return [...new Set(ziele.flatMap((z) => (z ? [aufloesen(z)] : [])).flatMap((a) => (a.art === 'gefunden' ? [a.pfad] : [])))]
}

export interface Rueckverweis {
  pfad: string
  zeile: string
}

/** Notizen, die auf diese verweisen, mit der ersten Zeile, in der das steht */
export function rueckverweise(pfad: string, texte: ReadonlyMap<string, string>, aufloesen: (ziel: string) => Aufloesung): Rueckverweis[] {
  const name = normal(anzeigename(dateiname(pfad)))
  const kodiert = normal(encodeURIComponent(anzeigename(dateiname(pfad))))
  return [...texte].flatMap(([von, text]) => {
    if (von === pfad) return []
    // Ohne den Namen irgendwo im Text gibt es auch keinen Link. Das spart bei großen Vaults fast alle Arbeit.
    const klein = normal(text)
    if (!klein.includes(name) && !klein.includes(kodiert)) return []
    const zeile = text.split('\n').find((z) => (z.includes('[[') || z.includes('](')) && verweise(z, von, aufloesen).includes(pfad))
    return zeile === undefined ? [] : [{ pfad: von, zeile }]
  })
}
