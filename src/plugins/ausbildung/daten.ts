import { aufbau } from '../../shared/aufbau'
import { liesAbschnitte, liesAufgaben, textzeilen, type Aufgabe } from '../../shared/aufgaben'
import { ausIso, isoTag } from '../../shared/heute'
import { liesKopf, setzeEigenschaft, zerlegeTabellenzeile } from '../../shared/markdown'
import { anzeigename, dateiname, normal, ordnerVon } from '../../shared/pfad'

/** 1 = sicher, 2 = mittel, 3 = unsicher */
export type Stufe = 1 | 2 | 3

/** Zeile der Tabelle "Lernstand am Ende der Woche" */
interface Tabellenwert {
  pfad: string
  name: string
  wert: string
  bemerkung: string
}

/** Etwas, das bewertet wird: ein Arbeitsblatt, ein Thema aus dem Wochenplan oder ein Test mit Punkten */
export interface Bewertung {
  id: string
  name: string
  /** Zum Beispiel "13.03", leer bei Themen ohne Blatt */
  nummer: string
  woche: number | null
  art: 'konfidenz' | 'punkte'
  /** Wortlaut des geltenden Werts */
  wert: string
  stufe: Stufe | null
  bemerkung: string
  /** Wochenplan und Arbeitsblatt sagen Verschiedenes. Dann gilt der unsicherere Wert. */
  abweichung: boolean
  tabelle: Tabellenwert | null
  blatt: { pfad: string; ar: number; teil2: boolean } | null
}

export interface Wochentag {
  name: string
  /** JJJJ-MM-TT oder leer */
  datum: string
  schwerpunkt: string
  zellen: { titel: string; text: string }[]
}

export interface Woche {
  nr: number
  pfad: string
  ordner: string
  titel: string
  von: string
  bis: string
  tage: Wochentag[]
  vorbereitung: Aufgabe[]
  bewertungen: Bewertung[]
}

export interface Thema {
  ar: number
  name: string
  blaetter: Bewertung[]
  /** Das unsicherste Blatt zählt. null, solange alles offen ist. */
  stufe: Stufe | null
  offen: number
}

/** Abschnitt im Zeitstrahl: eine Woche mit Ordner oder aufeinanderfolgende Wochen ohne */
export interface Zeitabschnitt {
  von: number
  bis: number
  /** Montag der ersten Woche */
  datum: string
  woche: Woche | null
}

export interface AusbildungDaten {
  wochen: Woche[]
  zeitstrahl: Zeitabschnitt[]
  themen: Thema[]
  teil2: Thema[]
  /** Themen ohne Blattnummer, zum Beispiel "Pläne lesen" */
  weitere: Bewertung[]
  punkte: Bewertung[]
}

const ordner = (): string => `${aufbau().bereiche}/Ausbildung/Arbeitsblätter/`.normalize('NFC')
export const brauchtAusbildung = (pfad: string): boolean => {
  const p = pfad.normalize('NFC')
  return !!aufbau().bereiche && (p.startsWith(`${ordner()}Wochen/`) || p.startsWith(`${ordner()}Elektro/`))
}

const nummerAus = (text: string): string => /\bAB (\d{2}\.\d{2})\b/.exec(text)?.[1] ?? ''
const alsStufe = (wert: string): Stufe | null => (/^[123]$/.test(wert) ? (Number(wert) as Stufe) : null)
const plusTage = (iso: string, tage: number): string => {
  const d = ausIso(iso)
  d.setDate(d.getDate() + tage)
  return isoTag(d)
}

function wertAus(text: string): (name: string) => string {
  const { eigenschaften } = liesKopf(text)
  return (name) => {
    const w = eigenschaften.find((e) => e.name === name)?.wert ?? ''
    return Array.isArray(w) ? w.join(', ') : w
  }
}

interface Tabelle {
  kopf: string[]
  zeilen: { nr: number; zellen: string[] }[]
}

/** Erste Tabelle im genannten Abschnitt */
function liesTabelle(zeilen: readonly string[], titel: string): Tabelle | null {
  const a = liesAbschnitte(zeilen).find((x) => normal(x.titel) === normal(titel))
  if (!a) return null
  let von = a.von
  while (von < a.bis && !zeilen[von]!.trim().startsWith('|')) von++
  const inhalt: Tabelle['zeilen'] = []
  for (let nr = von; nr < a.bis && zeilen[nr]!.trim().startsWith('|'); nr++) {
    inhalt.push({ nr, zellen: zerlegeTabellenzeile(zeilen[nr]!) })
  }
  const [kopf, trenner, ...rest] = inhalt
  return kopf && trenner?.zellen.every((z) => /^:?-+:?$/.test(z)) ? { kopf: kopf.zellen, zeilen: rest } : null
}

const LERNSTAND = 'Lernstand am Ende der Woche'

/**
 * Trägt einen Wert in die Lernstandtabelle ein und ändert nur diese eine Zelle.
 * null, wenn es die Zeile nicht genau einmal gibt.
 */
export function setzeTabellenwert(text: string, name: string, wert: string): string | null {
  const treffer = liesTabelle(textzeilen(text), LERNSTAND)?.zeilen.filter((z) => z.zellen[0] === name) ?? []
  if (treffer.length !== 1 || /[|\n]/.test(wert)) return null
  const { nr, zellen } = treffer[0]!
  if (zellen[1] === undefined) return null
  if (zellen[1] === wert) return text
  const zeilen = text.split('\n')
  const zelle = /^(\s*\|(?:\\.|[^|\\])*\|)((?:\\.|[^|\\])*)(?=\|)/.exec(zeilen[nr]!)
  if (!zelle) return null
  zeilen[nr] = `${zelle[1]} ${wert}${wert && ' '}${wert ? '' : ' '}${zeilen[nr]!.slice(zelle[0].length)}`
  return zeilen.join('\n')
}

/** Trägt konfidenz ins Arbeitsblatt ein. null, wenn es das Feld nicht gibt oder es nicht sicher änderbar ist. */
export function setzeKonfidenz(text: string, wert: string): string | null {
  const { eigenschaften } = liesKopf(text)
  const nr = eigenschaften.findIndex((e) => e.name === 'konfidenz')
  if (nr < 0) return null
  if (eigenschaften[nr]!.wert === wert) return text
  const a = setzeEigenschaft(text, nr, 'konfidenz', wert)
  return a && text.slice(0, a.from) + a.insert + text.slice(a.to)
}

/** Macht aus "AB 13.03" einen Link auf das Blatt. Vorhandene Links bleiben, wie sie sind. */
export function verlinkeBlaetter(text: string, blaetter: ReadonlyMap<string, string>): string {
  return text.replace(/\[\[[^\]]*\]\]|\bAB (\d{2}\.\d{2})\b/g, (ganz, nummer?: string) => {
    const pfad = nummer && blaetter.get(nummer)
    return pfad ? `[[${pfad}|${ganz}]]` : ganz
  })
}

function bewerte(tabelle: Tabellenwert | null, blatt: Blatt | null, woche: number | null): Bewertung {
  const name = tabelle?.name ?? anzeigename(dateiname(blatt!.pfad))
  const punkte = !!tabelle && /punkte/i.test(name)
  const imPlan = tabelle?.wert ?? ''
  // Bei Tests stehen in der Tabelle Punkte, das Feld im Blatt meint etwas anderes.
  const imBlatt = punkte ? '' : (blatt?.konfidenz ?? '')
  const a = alsStufe(imPlan)
  const b = alsStufe(imBlatt)
  const stufe = punkte ? null : a && b ? (Math.max(a, b) as Stufe) : (a ?? b)
  return {
    id: tabelle ? `${tabelle.pfad}\n${tabelle.name}` : blatt!.pfad,
    name,
    nummer: blatt?.nummer ?? nummerAus(name),
    woche,
    art: punkte ? 'punkte' : 'konfidenz',
    wert: stufe ? String(stufe) : imPlan || imBlatt,
    stufe,
    bemerkung: tabelle?.bemerkung ?? '',
    abweichung: !!imPlan && !!imBlatt && imPlan !== imBlatt,
    tabelle,
    blatt: blatt && { pfad: blatt.pfad, ar: blatt.ar, teil2: blatt.teil2 }
  }
}

interface Blatt {
  pfad: string
  nummer: string
  ar: number
  woche: number | null
  teil2: boolean
  konfidenz: string
}

function baueThemen(bewertungen: Bewertung[], namen: ReadonlyMap<number, string>): Thema[] {
  const nachAr = new Map<number, Bewertung[]>()
  for (const b of bewertungen) nachAr.set(b.blatt!.ar, [...(nachAr.get(b.blatt!.ar) ?? []), b])
  // Lücken zuerst: unsicher, mittel, noch offen, sicher
  const rang = (t: Thema): number => (t.stufe === 3 ? 0 : t.stufe === 2 ? 1 : t.offen ? 2 : 3)
  return [...nachAr]
    .map(([ar, blaetter]): Thema => {
      const stufen = blaetter.flatMap((b) => b.stufe ?? [])
      return {
        ar,
        name: namen.get(ar) ?? `AR ${ar}`,
        blaetter: blaetter.sort((a, b) => a.nummer.localeCompare(b.nummer)),
        stufe: stufen.length ? (Math.max(...stufen) as Stufe) : null,
        offen: blaetter.length - stufen.length
      }
    })
    .sort((a, b) => rang(a) - rang(b) || a.ar - b.ar)
}

export function baueAusbildung(texte: ReadonlyMap<string, string>): AusbildungDaten {
  const blaetter = new Map<string, Blatt>()
  const arNamen = new Map<number, string>()
  const plaene: { pfad: string; text: string; wert: (name: string) => string }[] = []

  for (const [pfad, text] of texte) {
    const wert = wertAus(text)
    if (/(^|, )wochenplan(,|$)/.test(wert('tags'))) plaene.push({ pfad, text, wert })
    const nummer = nummerAus(dateiname(pfad))
    if (!nummer || !pfad.normalize('NFC').startsWith(`${ordner()}Elektro/`)) continue
    const ar = Number(wert('ar_nr')) || Number(nummer.slice(0, 2))
    const woche = Number(wert('woche')) || null
    blaetter.set(nummer, {
      pfad,
      nummer,
      ar,
      woche,
      teil2: /teil 2/i.test(wert('pruefungsteil')),
      konfidenz: wert('konfidenz').trim()
    })
    arNamen.set(ar, dateiname(ordnerVon(pfad)))
  }
  const blattpfade = new Map([...blaetter].map(([nummer, b]) => [nummer, b.pfad]))

  const imPlan = new Set<string>()
  const wochen = plaene
    .flatMap(({ pfad, text, wert }): Woche[] => {
      const nr = Number(wert('woche'))
      const z = /(\d{2})\.(\d{2})\.(\d{4})\s+bis\s+(\d{2})\.(\d{2})\.(\d{4})/.exec(wert('zeitraum'))
      if (!nr || !z) return []
      const zeilen = textzeilen(text)
      const plan = liesTabelle(zeilen, 'Wochenübersicht')
      const tage = (plan?.zeilen ?? []).map(({ zellen }): Wochentag => {
        const [name = '', schwerpunkt = '', ...rest] = zellen
        const d = /(\d{2})\.(\d{2})\./.exec(name)
        return {
          name,
          datum: d ? `${z[3]}-${d[2]}-${d[1]}` : '',
          schwerpunkt,
          zellen: rest.flatMap((t, i) => (t ? [{ titel: plan!.kopf[i + 2] ?? '', text: verlinkeBlaetter(t, blattpfade) }] : []))
        }
      })
      const bewertungen = (liesTabelle(zeilen, LERNSTAND)?.zeilen ?? []).map(({ zellen }) => {
        const nummer = nummerAus(zellen[0] ?? '')
        const blatt = blaetter.get(nummer) ?? null
        if (blatt) imPlan.add(nummer)
        return bewerte({ pfad, name: zellen[0] ?? '', wert: zellen[1] ?? '', bemerkung: zellen[2] ?? '' }, blatt, nr)
      })
      const v = liesAbschnitte(zeilen).find((a) => a.titel === 'Vorbereitung für den Ausbilder')
      return [
        {
          nr,
          pfad,
          ordner: ordnerVon(pfad),
          titel: wert('titel').replace(/^Woche \d+, /, '') || anzeigename(dateiname(pfad)),
          von: `${z[3]}-${z[2]}-${z[1]}`,
          bis: `${z[6]}-${z[5]}-${z[4]}`,
          tage,
          vorbereitung: v ? liesAufgaben(pfad, zeilen, v.von, v.bis) : [],
          bewertungen
        }
      ]
    })
    .sort((a, b) => a.nr - b.nr)

  // Blätter, die in keiner Lernstandtabelle stehen, kommen zu ihrer Woche dazu.
  const ohneWoche: Bewertung[] = []
  for (const b of [...blaetter.values()].sort((x, y) => x.nummer.localeCompare(y.nummer))) {
    if (imPlan.has(b.nummer)) continue
    const bewertung = bewerte(null, b, b.woche)
    const woche = wochen.find((w) => w.nr === b.woche)
    if (woche) woche.bewertungen.push(bewertung)
    else ohneWoche.push(bewertung)
  }

  const zeitstrahl: Zeitabschnitt[] = []
  wochen.forEach((woche, i) => {
    const davor = wochen[i - 1]
    if (davor && woche.nr - davor.nr > 1) {
      zeitstrahl.push({ von: davor.nr + 1, bis: woche.nr - 1, datum: plusTage(davor.von, 7), woche: null })
    }
    zeitstrahl.push({ von: woche.nr, bis: woche.nr, datum: woche.von, woche })
  })

  const alle = [...wochen.flatMap((w) => w.bewertungen), ...ohneWoche]
  const mitStufe = alle.filter((b) => b.art === 'konfidenz')
  const mitBlatt = mitStufe.filter((b) => b.blatt)
  return {
    wochen,
    zeitstrahl,
    themen: baueThemen(mitBlatt.filter((b) => !b.blatt!.teil2), arNamen),
    teil2: baueThemen(mitBlatt.filter((b) => b.blatt!.teil2), arNamen),
    weitere: mitStufe.filter((b) => !b.blatt),
    punkte: alle.filter((b) => b.art === 'punkte')
  }
}

/** Laufende Woche, sonst die nächste vorhandene, sonst die letzte */
export function passendeWoche(wochen: readonly Woche[], heute: string): Woche | undefined {
  return wochen.find((w) => w.bis >= heute) ?? wochen.at(-1)
}
