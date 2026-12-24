import { aufbau, unter } from '../../shared/aufbau'
import { kernVon, liesAbschnitte, type Haken } from '../../shared/aufgaben'
import { aufgabenAus, isoTag, type Aufgabengruppe, type Notiz } from '../../shared/heute'
import { zerlegeTabellenzeile } from '../../shared/markdown'
import { anzeigename, dateiname, normal } from '../../shared/pfad'
import { pluginwert } from '../../shared/plugins'
import type { Termin } from '../../shared/termine'

export const KENNUNG = 'ausbildung'

/** Tag der Prüfung aus den Einstellungen. null, solange keiner eingetragen ist */
export function pruefung(): Date | null {
  const [jahr, monat, tag] = pluginwert(KENNUNG, 'pruefung').split('-').map(Number)
  return jahr && monat && tag ? new Date(jahr, monat - 1, tag) : null
}
export const pruefungsname = (): string => pluginwert(KENNUNG, 'name') || 'Prüfung'

export interface Ablaufblock {
  /** Leer, wenn die Tabelle keine Uhrzeiten hat */
  von: string
  bis: string
  /** Erste Spalte im Wortlaut, falls es keine Uhrzeit ist */
  wann: string
  text: string
  pause: boolean
  haken: Haken | null
}

export interface Tagesauftrag {
  pfad: string
  titel: string
  woche: string
  /** JJJJ-MM-TT */
  datum: string
  ablauf: Ablaufblock[]
}

function liesAuftrag(notiz: Notiz): Tagesauftrag {
  const { pfad, zeilen, wert } = notiz
  const tag = wert('tag')
  const titel = wert('titel') || anzeigename(dateiname(pfad))
  const abschnitt = liesAbschnitte(zeilen).find((a) => normal(a.titel) === 'ablauf')
  const ablauf: Ablaufblock[] = []
  let kopf: string[] | null = null
  for (let i = abschnitt?.von ?? 0; i < (abschnitt?.bis ?? 0); i++) {
    const zeile = zeilen[i]!
    if (!zeile.trim().startsWith('|')) {
      if (kopf) break
      continue
    }
    const zellen = zerlegeTabellenzeile(zeile)
    if (!kopf) {
      kopf = zellen.map(normal)
      continue
    }
    if (zellen.every((z) => /^:?-+:?$/.test(z)) && ablauf.length === 0) continue
    const zelle = (name: string): string => zellen[kopf!.indexOf(name)] ?? ''
    const wann = zellen[0] ?? ''
    // U+2011 ist der geschützte Bindestrich aus den Tagesaufträgen.
    const zeit = /^(\d{1,2}:\d{2})\s*(?:[-\u2010-\u2014]|bis)\s*(\d{1,2}:\d{2})/.exec(wann)
    const text = zelle('was ist zu tun?') || (zellen[1] ?? '')
    const erledigt = zelle('erledigt')
    ablauf.push({
      von: zeit?.[1] ?? '',
      bis: zeit?.[2] ?? '',
      wann,
      text,
      pause: /^\**pause\**$/i.test(text),
      haken: /[☐☑]/.test(erledigt) ? { zeile: i, kern: kernVon(zeile), erledigt: erledigt.includes('☑') } : null
    })
  }
  return {
    pfad,
    titel: tag && titel.startsWith(`${tag}, `) ? titel.slice(tag.length + 2) : titel,
    woche: wert('woche') && `Woche ${wert('woche')}`,
    datum: wert('datum'),
    ablauf
  }
}

/** Zeitraum "TT.MM.JJJJ bis TT.MM.JJJJ" als ISO-Tage */
export function liesZeitraum(text: string): [string, string] | null {
  const t = /(\d{2})\.(\d{2})\.(\d{4})\s+bis\s+(\d{2})\.(\d{2})\.(\d{4})/.exec(text)
  return t && [`${t[3]}-${t[2]}-${t[1]}`, `${t[6]}-${t[5]}-${t[4]}`]
}

/** Tagesauftrag von heute, sonst der nächste */
export function naechsterAuftrag(notizen: readonly Notiz[], heute: string): Tagesauftrag | null {
  const auftrag = notizen
    .filter((n) => n.wert('typ') === 'tagesauftrag' && n.wert('datum') >= heute)
    .sort((a, b) => a.wert('datum').localeCompare(b.wert('datum')))[0]
  return auftrag ? liesAuftrag(auftrag) : null
}

/** Notizen aus den Wochenordnern */
export const istAusWoche = (pfad: string): boolean => !!unter(pfad, aufbau().bereiche) && pfad.includes('/Wochen/')

/** Vorbereitung der laufenden und der nächsten Woche, für die Startseite */
export function vorbereitung(notizen: readonly Notiz[], heute: string): Aufgabengruppe[] {
  const wochen = notizen
    .flatMap((notiz) => {
      const zeitraum = notiz.tags.includes('wochenplan') ? liesZeitraum(notiz.wert('zeitraum')) : null
      return zeitraum && zeitraum[1] >= heute ? [{ notiz, von: zeitraum[0] }] : []
    })
    .sort((a, b) => a.von.localeCompare(b.von))
  // Die laufende Woche (falls es für sie einen Ordner gibt) und die nächste vorhandene
  const laufend = wochen.filter((w) => w.von <= heute)
  const naechste = wochen.filter((w) => w.von > heute).slice(0, 1)
  return [...laufend, ...naechste].map(({ notiz }) => ({
    name: `Vorbereitung Woche ${notiz.wert('woche')}`,
    pfad: notiz.pfad,
    aufgaben: aufgabenAus(notiz, 'Vorbereitung für den Ausbilder') ?? []
  }))
}

/** Die Prüfung und die Ausbildungswochen. Die Prüfung gehört nur in einen Vault mit Wochenplänen. */
export function ausbildungstermine(notizen: readonly Notiz[]): Termin[] {
  const wochen = notizen.filter((n) => n.tags.includes('wochenplan'))
  const tag = pruefung()
  const fest = { von: '', bis: '', quelle: 'Ausbildung' }
  return [
    ...(tag && wochen.length ? [{ ...fest, titel: pruefungsname(), tag: isoTag(tag), bisTag: isoTag(tag), pfad: '' }] : []),
    ...wochen.flatMap((n) => {
      const z = liesZeitraum(n.wert('zeitraum'))
      return z ? [{ ...fest, titel: `Woche ${n.wert('woche')}`, tag: z[0], bisTag: z[1], pfad: n.pfad }] : []
    })
  ]
}
