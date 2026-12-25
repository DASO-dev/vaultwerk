import { istErledigtesZeichen, liesAbschnitte, liesAufgaben } from './aufgaben'
import { istProjekt, istTagebuch, projektname, tagesdatum } from './aufbau'
import { ausIso, isoTag, liesNotiz } from './heute'
import { bedeutet, liesZustand, muster, notizsprache } from './notizwoerter'
import { anzeigename, dateiname, normal } from './pfad'
import type { Kalendertermin } from './schnittstelle'
import { aktivePlugins } from './plugins'
import { t as satz } from './sprache'

export interface Termin {
  /** Frist aus den Eckdaten eines Projekts */
  frist?: true
  titel: string
  /** Erster und letzter Tag, JJJJ-MM-TT */
  tag: string
  bisTag: string
  /** HH:MM, leer bei ganztägigen Terminen */
  von: string
  bis: string
  /** Zum Beispiel der Name des Projekts oder des Kalenders */
  quelle: string
  /** Notiz, aus der der Termin stammt. Leer bei Terminen aus dem Kalender. */
  pfad: string
}

const zwei = (n: number | string): string => String(n).padStart(2, '0')

/** Datum am Anfang des Texts, als JJJJ-MM-TT, TT.MM.JJJJ, TT.MM.JJ oder TT.MM. geschrieben. Den 31.02. gibt es nicht. */
function liesDatum(text: string): { iso: string; ende: number } | null {
  const t = /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?)(?!\d)/.exec(text)
  if (!t) return null
  const bau = (jahr: number | string, monat: string, tag: string): string => `${jahr}-${zwei(monat)}-${zwei(tag)}`
  let iso = t[1] ? bau(t[1], t[2]!, t[3]!) : bau(t[6]?.length === 2 ? `20${t[6]}` : (t[6] ?? ''), t[5]!, t[4]!)
  if (!t[1] && !t[6]) {
    // Ohne Jahr ist der nächstgelegene Tag gemeint: Im Dezember ist "05.01." im neuen Jahr.
    const jetzt = new Date()
    const jahre = [-1, 0, 1].map((n) => bau(jetzt.getFullYear() + n, t[5]!, t[4]!)).filter((x) => isoTag(ausIso(x)) === x)
    const abstand = (x: string): number => Math.abs(ausIso(x).getTime() - jetzt.getTime())
    iso = jahre.sort((a, b) => abstand(a) - abstand(b))[0] ?? ''
  }
  return iso && isoTag(ausIso(iso)) === iso ? { iso, ende: t[0].length } : null
}

const fristmuster = new RegExp(`^\\s*[-*+]\\s+${muster('notiz.bisWann')}:\\s*(.*)$`, 'i')
const BIS = `(?:${muster('notiz.bis')}\\b|[-\\u2010-\\u2014])`
/** "9:00 am Bahnhof" ist im Deutschen ein Ort und kein Vormittag. */
const uhr = (zusatz: string): string => `(\\d{1,2})(?::([0-5]\\d))?(?:\\s*(${zusatz}p\\.?m\\b\\.?|Uhr\\b))?`
const [uhrmuster, uhrmusterDeutsch] = ['a\\.?m\\b\\.?|', ''].map((z) =>
  // Zuerst als Spanne, sonst als einzelne Uhrzeit
  [`(?:\\s*${BIS}\\s*${uhr(z)})`, ''].map((spanne) => new RegExp(`^${uhr(z)}${spanne}(?!\\d|:\\d)[\\s,:]*`, 'i'))
) as [RegExp[], RegExp[]]
const bismuster = new RegExp(`^\\s*${BIS}\\s*`, 'i')

/** "14:30", "2:30 pm", "9 Uhr" und Spannen daraus. Eine einzelne Zahl wie in "2 Kisten" ist keine Uhrzeit. */
function liesUhr(text: string): { von: string; bis: string; ende: number } | null {
  for (const m of notizsprache() === 'de' ? uhrmusterDeutsch : uhrmuster) {
    const u = m.exec(text)
    const gelesen = u && rechneUhr(u)
    if (gelesen) return gelesen
  }
  return null
}

function rechneUhr(u: RegExpExecArray): { von: string; bis: string; ende: number } | null {
  const art = (roh?: string): string => (roh ?? '').toLowerCase().replaceAll('.', '')
  const [vonArt, bisArt] = [art(u[3]), art(u[6])]
  const da = u[4] !== undefined
  // "9 bis 11 Uhr" und "2-4 pm": Der Zusatz am Ende gilt für beide.
  if (!(u[2] || vonArt || (da && bisArt)) || (da && !(u[5] || bisArt || vonArt))) return null
  const stelle = (stunde: string, minute: string | undefined, a: string): string => {
    const h = Number(stunde)
    if (a === 'am' || a === 'pm') return h < 1 || h > 12 ? (h > 12 && h < 24 ? `${h}:${minute ?? '00'}` : '') : `${zwei((h % 12) + (a === 'pm' ? 12 : 0))}:${minute ?? '00'}`
    return h > 23 ? '' : `${zwei(h)}:${minute ?? '00'}`
  }
  let von = stelle(u[1]!, u[2], vonArt || (bisArt === 'uhr' ? '' : bisArt))
  const bis = da ? stelle(u[4]!, u[5], bisArt || (vonArt === 'uhr' ? '' : vonArt)) : ''
  // "11-1 pm" beginnt am Vormittag.
  if (!vonArt && bisArt === 'pm' && von > bis) von = stelle(u[1]!, u[2], 'am')
  return von && (!da || bis) ? { von, bis, ende: u[0].length } : null
}

/** Datum am Ende der Zeile, zum Beispiel "Abgabe am 15.01.2027" */
const amEnde = /^(.*?\S)[\s,:(]+(?:(?:am|on|bis|by)\s+)?(\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})?)\)?$/i

/** "2027-01-15 14:30 bis 16:00 Abgabe". Uhrzeiten sind freiwillig, Abgehaktes zählt nicht. */
export function liesTerminzeile(zeile: string): Pick<Termin, 'titel' | 'tag' | 'bisTag' | 'von' | 'bis'> | null {
  const punkt = /^\s*[-*+]\s+(?:\[([ xX/-])\]\s+)?(.*)$/.exec(zeile)
  if (!punkt || istErledigtesZeichen(punkt[1] ?? ' ')) return null
  // Fett geschrieben oder als Link auf die Tagesnotiz ist es dasselbe Datum.
  const inhalt = punkt[2]!.replace(/^(\*\*|__)(.*?)\1/, '$2').replace(/\[\[(\d{4}-\d{2}-\d{2})(?:\|[^\]]*)?\]\]/g, '$1').trim()
  const datum = liesDatum(inhalt)
  if (!datum) {
    const t = amEnde.exec(inhalt)
    const ende = t && liesDatum(t[2]!)
    return ende ? { titel: t[1]!, tag: ende.iso, bisTag: ende.iso, von: '', bis: '' } : null
  }
  let rest = inhalt.slice(datum.ende)
  let bisTag = datum.iso
  const spanne = (): boolean => {
    const b = bismuster.exec(rest)
    const zweites = b && liesDatum(rest.slice(b[0].length))
    if (!zweites || zweites.iso < datum.iso) return false
    bisTag = zweites.iso
    rest = rest.slice(b[0].length + zweites.ende)
    return true
  }
  spanne()
  rest = rest.replace(/^[\s,:]+/, '')
  let uhr = liesUhr(rest)
  if (uhr) rest = rest.slice(uhr.ende)
  // "29.12.2026 9:00 bis 31.12.2026 17:00"
  if (uhr && bisTag === datum.iso && spanne()) {
    rest = rest.replace(/^[\s,:]+/, '')
    const ende = liesUhr(rest)
    if (ende && !ende.bis) {
      uhr = { ...uhr, bis: ende.von }
      rest = rest.slice(ende.ende)
    }
  }
  return { titel: rest.replace(/^[\s,:]+/, '').trim() || satz('termine.termin'), tag: datum.iso, bisTag, von: uhr?.von ?? '', bis: uhr?.bis ?? '' }
}

/** Punkt mit etwas, das nach einem Datum aussieht, aus dem aber keiner wurde, zum Beispiel "12/27/2026" */
const wieDatum = /\b\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?\b|\b\d{4}[-/]\d{1,2}\b/
const istUnklar = (zeile: string): boolean => /^\s*[-*+]\s+(?!\[[xX-]\])/.test(zeile) && wieDatum.test(zeile) && !liesTerminzeile(zeile)

/** Angaben des Obsidian-Plugins Tasks: Zeichen mit Datum, Wiederholung, Vorrang und die Schreibweise von Dataview */
const DATUM = '(\\d{4}-\\d{2}-\\d{2})'
const faellig = new RegExp(`(?:[\\u{1F4C5}\\u{1F4C6}\\u{1F5D3}]\\uFE0F?\\s*|[[(]due::\\s*)${DATUM}`, 'u')
const geplant = new RegExp(`(?:\\u23F3\\uFE0F?\\s*|[[(]scheduled::\\s*)${DATUM}`, 'u')
const angaben = new RegExp(
  [`[\\u{1F4C5}\\u{1F4C6}\\u{1F5D3}\\u23F3\\u231B\\u{1F6EB}\\u2795\\u2705\\u274C]\\uFE0F?\\s*${DATUM}`, '\\u{1F501}\\uFE0F?[^\\u{1F4C5}\\u23F3\\u{1F6EB}\\u2795#]*', '[\\u{1F53A}\\u23EB\\u{1F53C}\\u{1F53D}\\u23EC]\\uFE0F?', '[[(][a-z]+::[^\\])]*[\\])]'].join('|'),
  'gu'
)

/** Fälligkeit einer Aufgabe im Text. Ohne sie zählt der Tag, für den sie geplant ist. null ohne beides */
export function liesFaelligkeit(text: string): { titel: string; tag: string } | null {
  const tag = (faellig.exec(text) ?? geplant.exec(text))?.[1]
  if (!tag || liesDatum(tag)?.iso !== tag) return null
  return { titel: text.replace(angaben, ' ').replace(/\s+/g, ' ').trim() || satz('termine.termin'), tag }
}

const FRISTFELDER = ['deadline', 'Deadline', 'frist', 'Frist', 'due', 'Due', 'due date', 'fällig', 'bis wann']

/** Notizen, in denen unter "Termine" ein Datum steht, das niemand lesen kann. Sonst fehlte es ohne ein Wort. */
export const unklareTermine = (texte: ReadonlyMap<string, string>): { pfad: string; zeile: string }[] =>
  [...texte]
    .filter(([pfad]) => istProjekt(pfad) || !!tagesdatum(pfad) || istTagebuch(pfad))
    .flatMap(([pfad, text]) => {
      const notiz = liesNotiz(pfad, text)
      if (istProjekt(pfad) && !['', 'aktiv'].includes(liesZustand(notiz.wert('status')))) return []
      return liesAbschnitte(notiz.zeilen)
        .filter((a) => bedeutet(a.titel, 'Termine'))
        .flatMap((a) => notiz.zeilen.slice(a.von, a.bis).filter(istUnklar).map((zeile) => ({ pfad, zeile: zeile.replace(/^\s*[-*+]\s+/, '') })))
    })

/** Fristen aktiver Projekte, alles unter "Termine", Aufgaben mit Fälligkeit und was Plugins beitragen */
export function vaultTermine(texte: ReadonlyMap<string, string>): Termin[] {
  const notizen = [...texte].map(([pfad, text]) => liesNotiz(pfad, text))
  const termine: Termin[] = aktivePlugins().flatMap((p) => p.termine?.(notizen) ?? [])
  for (const notiz of notizen) {
    const { pfad } = notiz
    const projekt = istProjekt(pfad)
    const name = anzeigename(dateiname(pfad))
    if (!projekt && !tagesdatum(pfad) && !istTagebuch(pfad)) continue
    if (projekt && !['', 'aktiv'].includes(liesZustand(notiz.wert('status')))) continue
    const quelle = projekt ? projektname(pfad) : tagesdatum(pfad) ? satz('heute.tagesnotiz') : name.replace(/^\d{4}-\d{2}-\d{2} ?/, '')
    const abschnitte = liesAbschnitte(notiz.zeilen)
    const eigene = abschnitte.filter((a) => bedeutet(a.titel, 'Termine'))
    for (const a of liesAufgaben(pfad, notiz.zeilen)) {
      const f = a.erledigt || eigene.some((x) => x.von <= a.zeile && a.zeile < x.bis && liesTerminzeile(notiz.zeilen[a.zeile]!)) ? null : liesFaelligkeit(a.text)
      if (f) termine.push({ ...f, bisTag: f.tag, von: '', bis: '', quelle, pfad })
    }
    const fristen: string[] = []
    for (const a of abschnitte) {
      const zeilen = notiz.zeilen.slice(a.von, a.bis)
      if (bedeutet(a.titel, 'Termine')) {
        for (const t of zeilen.flatMap((z) => liesTerminzeile(z) ?? [])) termine.push({ ...t, quelle, pfad })
      }
      if (projekt && bedeutet(a.titel, 'Eckdaten')) {
        const frist = zeilen.flatMap((z) => fristmuster.exec(z)?.[1] ?? [])[0]
        const datum = frist && liesDatum(frist)
        if (datum) fristen.push(datum.iso)
      }
    }
    // Viele schreiben die Frist in die Eigenschaften statt in den Text.
    const imKopf = projekt ? liesDatum(FRISTFELDER.map((f) => notiz.wert(f).trim()).find(Boolean) ?? '')?.iso : ''
    const frist = fristen[0] ?? imKopf
    if (frist) termine.push({ frist: true, titel: satz('termine.frist'), tag: frist, bisTag: frist, von: '', bis: '', quelle, pfad })
  }
  return termine
}

export function ausKalender(termine: readonly Kalendertermin[]): Termin[] {
  const uhr = (d: Date): string => `${zwei(d.getHours())}:${zwei(d.getMinutes())}`
  return termine.map((t) => {
    const von = new Date(t.von * 1000)
    // Ein Termin bis Mitternacht gehört noch zum Tag davor.
    const letzter = new Date(Math.max(t.von, t.bis - 1) * 1000)
    return {
      titel: t.titel || satz('termine.ohneTitel'),
      tag: isoTag(von),
      bisTag: isoTag(letzter),
      von: t.ganztags ? '' : uhr(von),
      bis: t.ganztags || t.bis <= t.von ? '' : uhr(new Date(t.bis * 1000)),
      quelle: t.kalender,
      pfad: ''
    }
  })
}

export interface Terminplan {
  /** Heute und die nächsten sieben Tage, nur Tage mit Terminen */
  tage: { tag: string; termine: Termin[] }[]
  /** Nächster Termin aus dem Vault, der weiter weg ist */
  danach: Termin | null
}

export function planeTermine(vault: readonly Termin[], kalender: readonly Termin[], heute: string): Terminplan {
  const ende = ausIso(heute)
  ende.setDate(ende.getDate() + 7)
  const bis = isoTag(ende)
  // Steht derselbe Termin in Vault und Kalender, reicht der aus dem Vault: Er führt zur Notiz.
  const bekannt = new Set(vault.map((t) => `${t.tag}\n${normal(t.titel)}`))
  const alle = [...vault, ...kalender.filter((t) => !bekannt.has(`${t.tag}\n${normal(t.titel)}`))].filter((t) => t.bisTag >= heute)
  const tage = new Map<string, Termin[]>()
  for (const t of alle) {
    // Was schon läuft, steht bei heute.
    const tag = t.tag < heute ? heute : t.tag
    if (tag <= bis) tage.set(tag, [...(tage.get(tag) ?? []), t])
  }
  // Ganztägiges zuerst, dann nach Uhrzeit. Ein gestern begonnener Termin zählt heute als ganztägig.
  const beginn = (t: Termin, tag: string): string => (t.tag < tag ? '' : t.von)
  return {
    tage: [...tage]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([tag, termine]) => ({
        tag,
        termine: termine.sort((a, b) => beginn(a, tag).localeCompare(beginn(b, tag)) || a.titel.localeCompare(b.titel, 'de'))
      })),
    danach: vault.filter((t) => t.tag > bis).sort((a, b) => a.tag.localeCompare(b.tag))[0] ?? null
  }
}
