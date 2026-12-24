import { istErledigtesZeichen, liesAbschnitte, liesAufgaben } from './aufgaben'
import { istProjekt, istTagebuch, projektname, tagesdatum } from './aufbau'
import { ausIso, isoTag, liesNotiz } from './heute'
import { bedeutet, liesZustand, muster } from './notizwoerter'
import { anzeigename, dateiname, normal } from './pfad'
import type { Kalendertermin } from './schnittstelle'
import { aktivePlugins } from './plugins'
import { t as satz } from './sprache'

export interface Termin {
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

/** Erstes Datum im Text, als JJJJ-MM-TT oder TT.MM.JJJJ geschrieben. Den 31.02. gibt es nicht. */
function liesDatum(text: string): { iso: string; ende: number } | null {
  const t = /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\.(\d{1,2})\.(\d{4}))(?!\d)/.exec(text)
  if (!t) return null
  const iso = t[1] ? `${t[1]}-${t[2]}-${t[3]}` : `${t[6]}-${zwei(t[5]!)}-${zwei(t[4]!)}`
  return isoTag(ausIso(iso)) === iso ? { iso, ende: t[0].length } : null
}

const fristmuster = new RegExp(`^\\s*[-*+]\\s+${muster('notiz.bisWann')}:\\s*(.*)$`, 'i')
const uhrmuster = new RegExp(`^([01]?\\d|2[0-3]):([0-5]\\d)(?:\\s*(?:${muster('notiz.bis')}|[-\\u2010-\\u2014])\\s*([01]?\\d|2[0-3]):([0-5]\\d))?(?:\\s+Uhr\\b)?[\\s,:]*`)

/** "2027-01-15 14:30 bis 16:00 Abgabe". Uhrzeiten sind freiwillig, Abgehaktes zählt nicht. */
export function liesTerminzeile(zeile: string): Pick<Termin, 'titel' | 'tag' | 'von' | 'bis'> | null {
  const punkt = /^\s*[-*+]\s+(?:\[([ xX/-])\]\s+)?(.*)$/.exec(zeile)
  if (!punkt || istErledigtesZeichen(punkt[1] ?? ' ')) return null
  const datum = liesDatum(punkt[2]!)
  if (!datum) return null
  const rest = punkt[2]!.slice(datum.ende).replace(/^[\s,:]+/, '')
  const uhr = uhrmuster.exec(rest)
  const titel = (uhr ? rest.slice(uhr[0].length) : rest).trim()
  return {
    titel: titel || satz('termine.termin'),
    tag: datum.iso,
    von: uhr ? `${zwei(uhr[1]!)}:${uhr[2]}` : '',
    bis: uhr?.[3] ? `${zwei(uhr[3])}:${uhr[4]}` : ''
  }
}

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
    for (const a of abschnitte) {
      const zeilen = notiz.zeilen.slice(a.von, a.bis)
      if (bedeutet(a.titel, 'Termine')) {
        for (const t of zeilen.flatMap((z) => liesTerminzeile(z) ?? [])) termine.push({ ...t, bisTag: t.tag, quelle, pfad })
      }
      if (projekt && bedeutet(a.titel, 'Eckdaten')) {
        const frist = zeilen.flatMap((z) => fristmuster.exec(z)?.[1] ?? [])[0]
        const datum = frist && liesDatum(frist)
        if (datum) termine.push({ titel: satz('termine.frist'), tag: datum.iso, bisTag: datum.iso, von: '', bis: '', quelle, pfad })
      }
    }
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
