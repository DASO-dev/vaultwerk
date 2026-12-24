import { dateiart, dateiname, ordnerVon } from './pfad'

/** Ein aufgehobener Stand einer Notiz */
export interface Sicherung {
  /** Pfad im Sicherungsordner, beginnt mit dem Tag */
  id: string
  /** Notiz im Vault, zu der der Stand gehört. Es kann sie inzwischen nicht mehr geben. */
  pfad: string
  /** JJJJ-MM-TT */
  tag: string
  /** HH:MM:SS, wenn der Stand beim Ersetzen aufgehoben wurde. Leer: Stand vor der ersten Änderung des Tages */
  uhrzeit: string
}

/** null, wenn die Datei keine Sicherung einer Notiz ist */
export function zerlegeSicherung(id: string): Sicherung | null {
  const t = /^(\d{4}-\d{2}-\d{2})\/(.+)$/.exec(id)
  if (!t || dateiart(id) !== 'notiz') return null
  const [, tag, rest] = t as unknown as [string, string, string]
  const ersetzt = /^(.+) \(Konflikt (\d{2})-(\d{2})-(\d{2}) [0-9a-f]{4}\)\.md$/.exec(dateiname(rest))
  if (!ersetzt) return { id, pfad: rest, tag, uhrzeit: '' }
  const ordner = ordnerVon(rest)
  return { id, pfad: `${ordner && `${ordner}/`}${ersetzt[1]}.md`, tag, uhrzeit: ersetzt.slice(2).join(':') }
}

const gleich = (a: string, b: string): boolean => a.normalize('NFC') === b.normalize('NFC')

/** Neueste zuerst. Der Stand vor der ersten Änderung ist der älteste seines Tages. */
export const sortiere = (alle: readonly Sicherung[]): Sicherung[] =>
  [...alle].sort((a, b) => b.tag.localeCompare(a.tag) || b.uhrzeit.localeCompare(a.uhrzeit) || a.pfad.localeCompare(b.pfad, 'de'))

export const staendeVon = (alle: readonly Sicherung[], pfad: string): Sicherung[] => sortiere(alle.filter((s) => gleich(s.pfad, pfad)))

/** Eine Zeile pro Notiz, zuletzt gesicherte zuerst */
export function nachNotiz(alle: readonly Sicherung[]): { pfad: string; tag: string; anzahl: number }[] {
  const notizen = new Map<string, { pfad: string; tag: string; anzahl: number }>()
  for (const s of sortiere(alle)) {
    const schluessel = s.pfad.normalize('NFC')
    const da = notizen.get(schluessel)
    if (da) da.anzahl++
    else notizen.set(schluessel, { pfad: s.pfad, tag: s.tag, anzahl: 1 })
  }
  return [...notizen.values()]
}
