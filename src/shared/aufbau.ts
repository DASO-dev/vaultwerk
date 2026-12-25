import { muster, setzeNotizsprache, wort } from './notizwoerter'
import { anzeigename, dateiname, normal, ordnerVon } from './pfad'
import { tagesformat } from './tagesformat'

/** Ein Projekt, das von Hand ausgewählt wurde. */
export interface Projektwahl {
  /** Notiz, die das Projekt beschreibt */
  notiz: string
  /** Ordner, der dazugehört. Leer, wenn nur die Notiz zählt */
  ordner: string
}

/** Welcher Ordner im Vault welche Aufgabe hat. Leer heißt: gibt es hier nicht. */
export interface Aufbau {
  inbox: string
  projekte: string
  bereiche: string
  ressourcen: string
  tagesnotizen: string
  /** Sprache neuer Notizen, zum Beispiel "de" */
  sprache: string
  /** Projekte, die nicht schon durch ihren Platz im Projektordner zu erkennen sind */
  weitere: Projektwahl[]
  /** Notizen im Projektordner, die nicht als Projekt erscheinen sollen */
  ohne: string[]
}

export const STANDARD: Aufbau = {
  inbox: '01 Inbox',
  projekte: '02 Projekte',
  bereiche: '03 Bereiche',
  ressourcen: '04 Ressourcen',
  tagesnotizen: '05 Daily Notes',
  sprache: 'de',
  weitere: [],
  ohne: []
}

// Pro Programmlauf ist genau ein Vault offen. Hauptprozess und jedes Fenster setzen ihn beim Start.
let aktuell = STANDARD
export const aufbau = (): Aufbau => aktuell
export function setzeAufbau(neu: Aufbau): void {
  aktuell = neu
  setzeNotizsprache(neu.sprache)
}

/** Teile des Pfads unterhalb eines Ordners. null, wenn er woanders liegt */
export const unter = (pfad: string, ordner: string): string[] | null =>
  ordner && pfad.startsWith(`${ordner}/`) ? pfad.slice(ordner.length + 1).split('/') : null

export const inInbox = (pfad: string): boolean => !!unter(pfad, aktuell.inbox)

/** JJJJ-MM-TT aus dem Namen einer Tagesnotiz, sonst leer */
export const tagesdatum = (pfad: string): string => {
  const teile = unter(pfad, aktuell.tagesnotizen)
  // Viele sortieren nach Jahr und Monat, zum Beispiel Daily/2026/12/2026-12-25.md
  if (!teile || teile.length > 4 || !/\.md$/i.test(pfad)) return ''
  const f = tagesformat()
  return (f && teile.length >= f.teile && f.lies(teile.slice(-f.teile).join('/').slice(0, -3))) || /^(\d{4}-\d{2}-\d{2})\.md$/.exec(teile.at(-1)!)?.[1] || ''
}

const monatsnamen = ['de', 'en'].flatMap((s) => (['long', 'short'] as const).map((l) => Array.from({ length: 12 }, (_, m) => new Intl.DateTimeFormat(s, { month: l }).format(new Date(2026, m, 1)))))
/** "2026/12-Dezember" wird zu "{J}/{M}-{0}" */
const alsMuster = (ordner: string, iso: string): string => {
  const [jahr = '', monat = ''] = iso.split('-')
  let m = ordner.replaceAll(jahr, '{J}')
  const art = monatsnamen.findIndex((namen) => m.includes(namen[Number(monat) - 1]!))
  if (art >= 0) m = m.replaceAll(monatsnamen[art]![Number(monat) - 1]!, `{${art}}`)
  return m.replace(new RegExp(`(?<!\\d)${monat}(?!\\d)`, 'g'), '{M}')
}
const fuelleMuster = (m: string, iso: string): string => {
  const [jahr = '', monat = ''] = iso.split('-')
  return m.replaceAll('{J}', jahr).replaceAll('{M}', monat).replace(/\{(\d)\}/g, (_, art: string) => monatsnamen[Number(art)]![Number(monat) - 1]!)
}
let tagesmuster = ''
/** Sprache der Monatsnamen in den Dateinamen. Leer, solange keine Notiz sie verrät */
let namenssprache = ''
let vorhanden = new Map<string, string>()
const nameFuer = (iso: string): string => tagesformat()?.schreibe(iso, namenssprache || aktuell.sprache) ?? iso
/** Neue Tagesnotizen kommen dorthin, wo die letzten liegen. Passen die beiden neuesten nicht zusammen, gilt der Ordner selbst. */
export function merkeTagesmuster(pfade: Iterable<string>): void {
  const tief = tagesformat()?.teile ?? 1
  const tage = [...pfade]
    .flatMap((p) => (tagesdatum(p) ? [{ iso: tagesdatum(p), pfad: p, teile: unter(p, aktuell.tagesnotizen)! }] : []))
    .sort((a, b) => b.iso.localeCompare(a.iso))
  vorhanden = new Map(tage.map((x) => [x.iso, x.pfad]))
  // Steht der Unterordner schon im Format, gibt es daran nichts abzuschauen.
  const [neu, davor] = tief > 1 ? [] : tage.map((x) => ({ iso: x.iso, ordner: x.teile.slice(0, -1).join('/') }))
  const m = neu ? alsMuster(neu.ordner, neu.iso) : ''
  tagesmuster = !davor || fuelleMuster(m, davor.iso) === davor.ordner ? m : ''
  namenssprache = ['de', 'en'].find((s) => tage.some((x) => x.teile.slice(-tief).join('/').normalize('NFC') === `${tagesformat()?.schreibe(x.iso, s)}.md`)) ?? ''
}
/** Gibt es für den Tag schon eine Notiz, ist es immer diese. */
export const tagesnotizPfad = (iso: string): string =>
  aktuell.tagesnotizen ? (vorhanden.get(iso) ?? [aktuell.tagesnotizen, fuelleMuster(tagesmuster, iso), `${nameFuer(iso)}.md`].filter(Boolean).join('/')) : ''

/** Notiz direkt im Projektordner oder in einem gleichnamigen Unterordner */
export function istVonSelbstProjekt(pfad: string, a = aktuell): boolean {
  const teile = unter(pfad, a.projekte)
  if (!teile || !/\.md$/i.test(pfad)) return false
  return teile.length === 1 || (teile.length === 2 && normal(teile[0]!) === normal(anzeigename(teile[1]!)))
}

const gewaehlt = (pfad: string): Projektwahl | undefined => aktuell.weitere.find((w) => w.notiz === pfad)

export const istProjekt = (pfad: string): boolean => !!gewaehlt(pfad) || (istVonSelbstProjekt(pfad) && !aktuell.ohne.includes(pfad))

/** Aus einem Vault übernommen, dessen Notizen nicht nach den Regeln des Dashboards aufgebaut sind */
export const istUebernommen = (pfad: string): boolean => !!gewaehlt(pfad)

/** Eigener Ordner eines Projekts, leer bei einzelnen Notizen */
export function projektordner(notiz: string): string {
  const wahl = gewaehlt(notiz)
  if (wahl) return wahl.ordner
  return unter(notiz, aktuell.projekte)?.length === 2 ? ordnerVon(notiz) : ''
}

/** "README" oder "index" sagt nichts, dann zählt der Name des Ordners. */
export const projektname = (notiz: string): string => anzeigename(dateiname(projektordner(notiz) || notiz))

/** Eigene Projektvorlagen. Ohne Ordner für Wissen liegen sie ganz oben im Vault. */
export const vorlagenordner = (): string => `${aktuell.ressourcen ? `${aktuell.ressourcen}/` : ''}${wort('notiz.projektvorlagen')}`
const vorlagenmuster = new RegExp(`^${muster('notiz.projektvorlagen')}(?:/|$)`, 'i')
/** Liegt im Ordner für Vorlagen, egal in welcher Sprache er heißt */
export const inVorlagen = (pfad: string): boolean =>
  aktuell.ressourcen ? vorlagenmuster.test(unter(pfad, aktuell.ressourcen)?.join('/') ?? '') : vorlagenmuster.test(pfad)

export const tagebuchmuster = new RegExp(`^(.+)/${muster('notiz.tagebuch')}/(\\d{4}-\\d{2}-\\d{2})(?: [^/]*)?\\.md$`, 'i')

/** Projektordner und Datum eines Tagebucheintrags */
export function tagebuch(pfad: string): { ordner: string; datum: string } | null {
  const t = tagebuchmuster.exec(pfad)
  if (!t) return null
  const ordner = t[1]!
  return unter(ordner, aktuell.projekte)?.length === 1 || aktuell.weitere.some((w) => w.ordner === ordner) ? { ordner, datum: t[2]! } : null
}
export const istTagebuch = (pfad: string): boolean => !!tagebuch(pfad)

/** Gehört die Notiz zu einem übernommenen Projekt, ist aber nicht seine Hauptnotiz? */
export const uebernommenesProjekt = (pfad: string): string =>
  aktuell.weitere.find((w) => w.ordner && w.notiz !== pfad && pfad.startsWith(`${w.ordner}/`))?.notiz ?? ''
