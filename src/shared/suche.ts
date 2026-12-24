import { liesKopf } from './markdown'
import { anzeigename, dateiname } from './pfad'
import type { Eintrag } from './schnittstelle'

const umlaute: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

/** Ein Zeichen in Vergleichsform: klein, Umlaute ausgeschrieben, ohne Akzente */
const falteZeichen = (z: string): string => {
  const klein = z.toLowerCase()
  return umlaute[klein] ?? klein.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Vergleichsform: "pruefung", "Prüfung" und "PRÜFUNG" sind gleich. */
export const falte = (text: string): string => text.normalize('NFC').replace(/[^\x20-\x40\x5b-\x7e]/g, falteZeichen)

export const suchworte = (eingabe: string): string[] => falte(eingabe).split(/\s+/).filter(Boolean)

/** Zeile, wie man sie liest: ohne Listenzeichen, Sternchen und Linkziele */
export const lesbar = (zeile: string): string =>
  zeile
    .replace(/!?\[\[([^\]|]*?)(?:\\?\|([^\]]*))?\]\]/g, (_, ziel: string, name?: string) => name ?? dateiname(ziel))
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[[ xX/-]\]\s*)?/, '')
    .replace(/\*\*|`|<br>/g, '')
    .replace(/\s*\|\s*/g, ' ')
    .trim()

export interface Suchnotiz {
  pfad: string
  name: string
  geaendert: number
  nameGefaltet: string
  zeilen: string[]
  zeilenGefaltet: string[]
  /** Überschrift, unter der die Zeile steht */
  abschnitte: string[]
  alles: string
}

/** Bereitet eine Datei vor. Ohne Text, zum Beispiel bei PDFs, zählt nur der Name. */
export function bereiteVor({ pfad, geaendert }: Pick<Eintrag, 'pfad' | 'geaendert'>, text = ''): Suchnotiz {
  const zeilen: string[] = []
  const abschnitte: string[] = []
  let abschnitt = ''
  for (const roh of text.normalize('NFC').slice(liesKopf(text.normalize('NFC')).ende).split('\n')) {
    abschnitt = /^#{1,6}\s+(.*?)\s*#*$/.exec(roh)?.[1] ?? abschnitt
    const zeile = lesbar(roh)
    if (!zeile || /^[\s:-]+$/.test(zeile)) continue
    zeilen.push(zeile)
    abschnitte.push(abschnitt)
  }
  const zeilenGefaltet = zeilen.map(falte)
  const name = anzeigename(pfad)
  return { pfad, name, geaendert, nameGefaltet: falte(name), zeilen, zeilenGefaltet, abschnitte, alles: zeilenGefaltet.join('\n') }
}

export interface Treffer {
  pfad: string
  name: string
  /** Passende Zeile, leer bei Treffern im Namen */
  zeile: string
  abschnitt: string
}

/** Steht das Wort am Anfang eines Wortes? "erde" passt zu "Erde" und "Erden", in "werden" nur mittendrin. */
const alsAnfang = (w: string): RegExp => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u')

/**
 * Alle Wörter müssen vorkommen, im Namen oder im Text. Treffer im Namen zuerst, dann im Text. Dort kommen ganze Wörter
 * vor Stellen mitten im Wort, und bei Gleichstand gewinnt das zuletzt Geänderte.
 */
export function suche(notizen: readonly Suchnotiz[], eingabe: string, hoechstens = 30): Treffer[] {
  const worte = suchworte(eingabe)
  if (!worte.length) return []
  const ganz = worte.join(' ')
  const anfaenge = worte.map(alsAnfang)
  const gefunden: { rang: number; geaendert: number; treffer: Treffer }[] = []
  for (const n of notizen) {
    const treffer: Treffer = { pfad: n.pfad, name: n.name, zeile: '', abschnitt: '' }
    if (worte.every((w) => n.nameGefaltet.includes(w))) {
      const amAnfang = anfaenge.every((a) => a.test(n.nameGefaltet))
      const rang = n.nameGefaltet === ganz ? 0 : n.nameGefaltet.startsWith(ganz) ? 1 : amAnfang ? 2 : 3
      gefunden.push({ rang, geaendert: n.geaendert, treffer })
      continue
    }
    if (!worte.every((w) => n.alles.includes(w) || n.nameGefaltet.includes(w))) continue
    let beste = 0
    let nr = -1
    n.zeilenGefaltet.forEach((z, i) => {
      const anzahl = worte.filter((w) => z.includes(w)).length
      if (!anzahl) return
      // Wörter aus der Überschrift darüber zählen halb. So gewinnt der Inhalt vor der Überschrift.
      const abschnitt = falte(n.abschnitte[i]!)
      // Eine Stelle mit ganzen Wörtern geht vor, zählt aber weniger als ein weiteres gefundenes Wort.
      const genau = anfaenge.filter((a) => a.test(z)).length / (2 * worte.length + 1)
      const wert = genau + 2 * anzahl + worte.filter((w) => !z.includes(w) && abschnitt.includes(w)).length
      if (wert > beste) [beste, nr] = [wert, i]
    })
    if (nr < 0) continue
    gefunden.push({
      rang: (Math.floor(beste) === 2 * worte.length ? 4 : 5) + (anfaenge.every((a) => a.test(n.alles) || a.test(n.nameGefaltet)) ? 0 : 2),
      geaendert: n.geaendert,
      treffer: { ...treffer, zeile: n.zeilen[nr]!, abschnitt: n.abschnitte[nr]! }
    })
  }
  return gefunden
    .sort((a, b) => a.rang - b.rang || b.geaendert - a.geaendert || a.treffer.name.localeCompare(b.treffer.name, 'de'))
    .slice(0, hoechstens)
    .map((g) => g.treffer)
}

export interface Stueck {
  text: string
  treffer: boolean
}

/** Zerlegt einen Text in Stücke mit und ohne Treffer. Lange Zeilen beginnen kurz vor dem ersten Treffer. */
export function hebeHervor(text: string, worte: readonly string[], laenge = 140): Stueck[] {
  const zeichen = [...text.normalize('NFC')]
  let gefaltet = ''
  // Für jede Stelle im gefalteten Text die Nummer des ursprünglichen Zeichens
  const herkunft: number[] = []
  zeichen.forEach((z, i) => {
    const f = falte(z)
    gefaltet += f
    for (let k = 0; k < f.length; k++) herkunft.push(i)
  })
  const an = new Array<boolean>(zeichen.length).fill(false)
  for (const w of worte) {
    for (let s = gefaltet.indexOf(w); w && s >= 0; s = gefaltet.indexOf(w, s + w.length)) {
      for (let k = s; k < s + w.length; k++) an[herkunft[k]!] = true
    }
  }
  const erster = Math.max(0, an.indexOf(true))
  let von = 0
  if (zeichen.length > laenge && erster > laenge / 2) {
    // An einer Wortgrenze beginnen, wenn eine in der Nähe ist
    const luecke = zeichen.indexOf(' ', erster - 40)
    von = luecke >= 0 && luecke < erster ? luecke + 1 : erster - 30
  }
  const bis = Math.min(zeichen.length, von + laenge)
  const stuecke: Stueck[] = []
  for (let i = von; i < bis; i++) {
    const letztes = stuecke.at(-1)
    if (letztes && letztes.treffer === an[i]) letztes.text += zeichen[i]
    else stuecke.push({ text: zeichen[i]!, treffer: an[i]! })
  }
  if (von > 0) stuecke.unshift({ text: '… ', treffer: false })
  if (bis < zeichen.length) stuecke.push({ text: ' …', treffer: false })
  return stuecke
}
