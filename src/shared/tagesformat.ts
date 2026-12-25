/**
 * Wie Tagesnotizen in Obsidian heißen und welche Vorlage sie bekommen. Obsidian schreibt das Format mit Buchstaben,
 * zum Beispiel "DD.MM.YYYY". Hier entstehen daraus ein Leser und ein Schreiber.
 */
export interface Tagesangaben {
  /** Leer heißt JJJJ-MM-TT */
  format: string
  /** Ordner im Vault, leer ohne Angabe */
  ordner: string
  /** Text der Vorlage, leer ohne */
  vorlage: string
}
export const OHNE_ANGABEN: Tagesangaben = { format: '', ordner: '', vorlage: '' }

export interface Tagesformat {
  /** So viele Teile des Pfads gehören zum Format, "YYYY/MM/DD" hat drei */
  teile: number
  /** JJJJ-MM-TT, leer wenn der Name nicht passt */
  lies: (name: string) => string
  schreibe: (iso: string, sprache: string) => string
}

const zwei = (n: number | string): string => String(n).padStart(2, '0')
const namen = (art: Intl.DateTimeFormatOptions, tage: Date[]) => (sprache: string): string[] => tage.map((d) => new Intl.DateTimeFormat(sprache, art).format(d))
const monate = Array.from({ length: 12 }, (_, m) => new Date(2026, m, 1))
// Der 04.01.2026 war ein Sonntag.
const wochentage = Array.from({ length: 7 }, (_, t) => new Date(2026, 0, 4 + t))
// Obsidian kürzt deutsche Monate anders ab als der Mac.
const kurzDeutsch = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.']
const langerMonat = namen({ month: 'long' }, monate)
const kurzerMonat = (sprache: string): string[] => (sprache === 'de' ? kurzDeutsch : namen({ month: 'short' }, monate)(sprache))
const langerTag = namen({ weekday: 'long' }, wochentage)
const kurzerTag = (sprache: string): string[] => namen({ weekday: 'short' }, wochentage)(sprache).map((t) => (sprache === 'de' ? `${t.replace('.', '')}.` : t))
const SPRACHEN = ['de', 'en']

interface Baustein {
  art: 'jahr' | 'monat' | 'tag' | ''
  muster: string
  wert: (text: string) => number
  schreibe: (d: Date, sprache: string) => string
}
const zahl = (art: Baustein['art'], muster: string, schreibe: (d: Date) => string, plus = 0): Baustein => ({ art, muster, wert: (t) => Number.parseInt(t, 10) + plus, schreibe })
const wortteil = (art: Baustein['art'], liste: (sprache: string) => string[], nr: (d: Date) => number): Baustein => ({
  art,
  muster: SPRACHEN.flatMap(liste)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replaceAll('.', '\\.'))
    .join('|'),
  wert: (t) => Math.max(...SPRACHEN.map((s) => liste(s).findIndex((w) => w.toLowerCase() === t.toLowerCase()))) + 1,
  schreibe: (d, sprache) => liste(sprache)[nr(d)]!
})
const endung = (n: number): string => (n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'))
const bausteine: Record<string, Baustein> = {
  YYYY: zahl('jahr', '\\d{4}', (d) => String(d.getFullYear())),
  YY: zahl('jahr', '\\d{2}', (d) => zwei(d.getFullYear() % 100), 2000),
  MMMM: wortteil('monat', langerMonat, (d) => d.getMonth()),
  MMM: wortteil('monat', kurzerMonat, (d) => d.getMonth()),
  MM: zahl('monat', '\\d{2}', (d) => zwei(d.getMonth() + 1)),
  M: zahl('monat', '\\d{1,2}', (d) => String(d.getMonth() + 1)),
  DD: zahl('tag', '\\d{2}', (d) => zwei(d.getDate())),
  D: zahl('tag', '\\d{1,2}', (d) => String(d.getDate())),
  Do: { ...zahl('tag', '\\d{1,2}(?:st|nd|rd|th|\\.)', (d) => String(d.getDate())), schreibe: (d, s) => `${d.getDate()}${s === 'de' ? '.' : endung(d.getDate())}` },
  dddd: wortteil('', langerTag, (d) => d.getDay()),
  ddd: wortteil('', kurzerTag, (d) => d.getDay())
}

type Teil = string | Baustein
/** null, wenn etwas vorkommt, das hier niemand kennt, zum Beispiel die Kalenderwoche */
function zerlege(format: string): Teil[] | null {
  const teile: Teil[] = []
  for (const [stueck, woertlich, buchstabe] of format.matchAll(/\[([^\]]*)\]|Do|([A-Za-z])\2*|[^A-Za-z[]+|\[/g)) {
    if (woertlich !== undefined) teile.push(woertlich)
    else if (stueck === 'Do' || buchstabe) {
      const b = bausteine[stueck]
      if (!b) return null
      teile.push(b)
    } else teile.push(stueck)
  }
  return teile
}

const ausIso = (iso: string): Date => {
  const [j = 0, m = 1, t = 1] = iso.split('-').map(Number)
  return new Date(j, m - 1, t)
}
const setze = (teile: readonly Teil[], iso: string, sprache: string): string => teile.map((x) => (typeof x === 'string' ? x : x.schreibe(ausIso(iso), sprache))).join('')

/** null, wenn sich aus dem Format kein eindeutiger Tag oder kein erlaubter Dateiname ergibt */
export function baueTagesformat(format: string): Tagesformat | null {
  const teile = zerlege(format.trim())
  if (!teile || !(['jahr', 'monat', 'tag'] as const).every((a) => teile.some((x) => typeof x !== 'string' && x.art === a))) return null
  const probe = setze(teile, '2026-12-25', 'de').split('/')
  if (probe.length > 4 || probe.some((p) => !p.trim() || p.startsWith('.') || /[\\:*?"<>|]/.test(p))) return null
  const muster = new RegExp(`^${teile.map((x) => (typeof x === 'string' ? x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : `(${x.muster})`)).join('')}$`, 'i')
  const felder = teile.filter((x) => typeof x !== 'string')
  return {
    teile: probe.length,
    lies: (name) => {
      const t = muster.exec(name.normalize('NFC'))
      if (!t) return ''
      const w: Partial<Record<Baustein['art'], number>> = {}
      for (const [i, f] of felder.entries()) {
        const n = f.wert(t[i + 1]!)
        if (f.art && w[f.art] !== undefined && w[f.art] !== n) return ''
        w[f.art] = n
      }
      const d = new Date(w.jahr!, w.monat! - 1, w.tag)
      // Den 31.02. gibt es nicht.
      return d.getMonth() + 1 === w.monat && d.getDate() === w.tag ? `${w.jahr}-${zwei(w.monat)}-${zwei(w.tag!)}` : ''
    },
    schreibe: (iso, sprache) => setze(teile, iso, sprache)
  }
}

let angaben = OHNE_ANGABEN
let eigenes: Tagesformat | null = null
export const tagesangaben = (): Tagesangaben => angaben
/** Format aus Obsidian. null, wenn das übliche JJJJ-MM-TT gilt */
export const tagesformat = (): Tagesformat | null => eigenes
/** Gilt wie der Aufbau für genau einen Vault. */
export function setzeTagesangaben(neu: Tagesangaben): void {
  angaben = neu
  eigenes = neu.format && neu.format !== 'YYYY-MM-DD' ? baueTagesformat(neu.format) : null
}
/** Das Format aus Obsidian, wenn die App es nicht versteht. Sonst leer */
export const fremdesFormat = (): string => (angaben.format && angaben.format !== 'YYYY-MM-DD' && !eigenes ? angaben.format : '')

/** Füllt {{date}}, {{date:DD.MM.YYYY}}, {{time}} und {{title}} wie Obsidian. Unbekanntes bleibt stehen. */
export function fuelleVorlage(vorlage: string, iso: string, titel: string, sprache: string, jetzt = new Date()): string {
  const uhrzeit = `${zwei(jetzt.getHours())}:${zwei(jetzt.getMinutes())}`
  return vorlage.replace(/\{\{\s*(date|time|title)\s*(?::([^}]*))?\}\}/gi, (alt, was: string, format?: string) => {
    if (was.toLowerCase() === 'title') return titel
    if (was.toLowerCase() === 'time') return !format || format.trim() === 'HH:mm' ? uhrzeit : alt
    const teile = format ? zerlege(format.trim()) : null
    return format ? (teile ? setze(teile, iso, sprache) : alt) : iso
  })
}
