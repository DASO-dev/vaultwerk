import { liesKopf } from './markdown'

/** Eine abhakbare Zeile. Zeilennummer und Kern zusammen finden sie beim Abhaken wieder. */
export interface Haken {
  zeile: number
  /** Die Zeile im nicht abgehakten Zustand */
  kern: string
  erledigt: boolean
}

export interface Aufgabe extends Haken {
  pfad: string
  text: string
  /** Eingerückte Zeilen darunter, die selbst keine Aufgaben sind */
  zusatz: string[]
}

export interface Abschnitt {
  titel: string
  ebene: number
  /** Erste Zeile nach der Überschrift */
  von: number
  /** Zeile hinter dem Ende, Unterabschnitte gehören dazu */
  bis: number
}

/**
 * Neben [ ] und [x] kennt die App zwei Zeichen, die in Obsidian üblich sind: [/] ist angefangen und damit offen,
 * [-] ist abgebrochen und damit nicht mehr zu tun. Andere Zeichen haben keine feste Bedeutung und bleiben Text.
 */
const aufgabenMuster = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX/-])(\](?:\s+(.*))?)$/
export const istErledigtesZeichen = (zeichen: string): boolean => zeichen !== ' ' && zeichen !== '/'

export const kernVon = (zeile: string): string => zeile.replace(aufgabenMuster, '$1 $3').replaceAll('☑', '☐')

/** Zeilen der Notiz. Frontmatter und Codeblöcke sind leer, die Nummern bleiben gleich. */
export function textzeilen(text: string): string[] {
  const kopfzeilen = text.slice(0, liesKopf(text).ende).split('\n').length - 1
  let zaun = ''
  return text.split('\n').map((zeile, i) => {
    if (i < kopfzeilen) return ''
    const marke = /^\s*(`{3,}|~{3,})/.exec(zeile)?.[1]
    if (zaun) {
      if (marke?.startsWith(zaun)) zaun = ''
      return ''
    }
    if (marke) {
      zaun = marke
      return ''
    }
    return zeile
  })
}

/**
 * "## Titel ##" ohne die Zeichen drumherum. null, wenn die Zeile keine Überschrift ist.
 * In zwei Schritten, weil ein einziges Muster bei sehr vielen Leerzeichen minutenlang rechnet.
 */
export function ueberschriftAus(zeile: string): { ebene: number; titel: string } | null {
  const treffer = /^(#{1,6})\s+/.exec(zeile)
  if (!treffer) return null
  let titel = zeile.slice(treffer[0].length).trimEnd()
  let ende = titel.length
  while (titel[ende - 1] === '#') ende--
  titel = titel.slice(0, ende).trimEnd()
  return { ebene: treffer[1]!.length, titel }
}

export function liesAbschnitte(zeilen: readonly string[]): Abschnitt[] {
  const abschnitte = zeilen.flatMap((z, i): Abschnitt[] => {
    const u = ueberschriftAus(z)
    return u ? [{ titel: u.titel, ebene: u.ebene, von: i + 1, bis: zeilen.length }] : []
  })
  abschnitte.forEach((a, i) => {
    const naechster = abschnitte.slice(i + 1).find((b) => b.ebene <= a.ebene)
    if (naechster) a.bis = naechster.von - 1
  })
  return abschnitte
}

/** Aufgaben in einem Zeilenbereich. Leere und Platzhalter wie "[Wird vom Nutzer gefüllt]" zählen nicht. */
export function liesAufgaben(pfad: string, zeilen: readonly string[], von = 0, bis = zeilen.length): Aufgabe[] {
  const aufgaben: Aufgabe[] = []
  let letzte: { aufgabe: Aufgabe; einzug: number } | null = null
  for (let i = von; i < bis; i++) {
    const zeile = zeilen[i]!
    const einzug = zeile.length - zeile.trimStart().length
    const treffer = aufgabenMuster.exec(zeile)
    if (treffer) {
      const text = (treffer[4] ?? '').trim()
      letzte = null
      if (!text || /^\[(?!\[)[^\]]*\]$/.test(text)) continue
      const aufgabe = { pfad, zeile: i, kern: kernVon(zeile), erledigt: istErledigtesZeichen(treffer[2]!), text, zusatz: [] }
      aufgaben.push(aufgabe)
      letzte = { aufgabe, einzug }
    } else if (letzte && zeile.trim() && einzug > letzte.einzug) letzte.aufgabe.zusatz.push(zeile.trim())
    else if (zeile.trim()) letzte = null
  }
  return aufgaben
}

/**
 * Setzt oder entfernt genau einen Haken: [ ] und [x] bei Aufgaben, ☐ und ☑ in Tabellen.
 * null, wenn die Zeile nicht mehr eindeutig zu finden ist.
 */
export function setzeHaken(text: string, haken: Haken, an: boolean): string | null {
  const zeilen = text.split('\n')
  let nr = haken.zeile
  if (kernVon(zeilen[nr] ?? '') !== haken.kern) {
    const gleiche = zeilen.flatMap((z, i) => (kernVon(z) === haken.kern ? [i] : []))
    if (gleiche.length !== 1) return null
    nr = gleiche[0]!
  }
  const alt = zeilen[nr]!
  const aufgabe = aufgabenMuster.exec(alt)
  if (aufgabe) {
    if (istErledigtesZeichen(aufgabe[2]!) === an) return text
    zeilen[nr] = `${aufgabe[1]}${an ? 'x' : ' '}${aufgabe[3]}`
  } else {
    const stelle = Math.max(alt.lastIndexOf('☐'), alt.lastIndexOf('☑'))
    if (stelle < 0) return null
    zeilen[nr] = alt.slice(0, stelle) + (an ? '☑' : '☐') + alt.slice(stelle + 1)
  }
  return zeilen.join('\n')
}
