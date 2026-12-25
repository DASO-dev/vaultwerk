import { ueberschriftAus } from './aufgaben'
import { zerlegeTabellenzeile } from './markdown'

/** Ein Stück einer Antwort von Claude. tiefe: Einrückung bei Listen */
export type Textteil =
  | { art: 'absatz' | 'titel' | 'zitat'; text: string }
  | { art: 'punkt'; text: string; tiefe: number; nummer: string; kasten: '' | 'offen' | 'fertig' }
  | { art: 'code'; text: string; sprache: string }
  | { art: 'tabelle'; kopf: string[]; zeilen: string[][] }

/** Zerlegt Markdown, wie Claude es schreibt. Auch halbe Antworten, die noch entstehen, sollen gut aussehen. */
export function zerlegeAntwort(text: string): Textteil[] {
  const teile: Textteil[] = []
  const zeilen = text.split('\n')
  for (let i = 0; i < zeilen.length; i++) {
    const zeile = zeilen[i]!
    const zaun = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(zeile)
    if (zaun) {
      const inhalt: string[] = []
      while (++i < zeilen.length && !zeilen[i]!.trim().startsWith(zaun[1]!)) inhalt.push(zeilen[i]!)
      teile.push({ art: 'code', text: inhalt.join('\n'), sprache: zaun[2]! })
      continue
    }
    if (!zeile.trim() || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(zeile)) continue
    if (/^\s*\|.*\|\s*$/.test(zeile) && /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(zeilen[i + 1] ?? '')) {
      const kopf = zerlegeTabellenzeile(zeile)
      const inhalt: string[][] = []
      for (i += 2; i < zeilen.length && zeilen[i]!.trim().startsWith('|'); i++) inhalt.push(zerlegeTabellenzeile(zeilen[i]!))
      i--
      teile.push({ art: 'tabelle', kopf, zeilen: inhalt })
      continue
    }
    const titel = ueberschriftAus(zeile)
    if (titel) {
      teile.push({ art: 'titel', text: titel.titel })
      continue
    }
    const punkt = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(zeile)
    if (punkt) {
      const einzug = punkt[1]!.replaceAll('\t', '    ').length
      teile.push({ art: 'punkt', text: punkt[4]!, tiefe: Math.min(3, Math.floor(einzug / 2)), nummer: punkt[2] ?? '', kasten: punkt[3] === undefined ? '' : punkt[3] === ' ' ? 'offen' : 'fertig' })
      continue
    }
    const zitat = /^\s*>\s?(.*)$/.exec(zeile)
    teile.push(zitat ? { art: 'zitat', text: zitat[1]! } : { art: 'absatz', text: zeile.trim() })
  }
  return teile
}
