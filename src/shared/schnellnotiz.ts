import { aufbau } from './aufbau'
import { wort } from './notizwoerter'

/** Dateiname aus der ersten Zeile, ohne Markdown und ohne Zeichen, die in Namen oder Links nicht gehen */
export function schnellname(text: string, jetzt: Date): string {
  const erste = text.split('\n').find((z) => z.trim()) ?? ''
  const name = erste
    .normalize('NFC')
    .replace(/!?\[\[([^\]|]*?)(?:\|([^\]]*))?\]\]/g, (_, ziel: string, anzeige?: string) => anzeige ?? ziel)
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/, '')
    .replace(/https?:\/\/(?:www\.)?/g, '')
    .replace(/[\\/:*?"<>|#^[\]{}`\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
    .trim()
  // An einer Wortgrenze kürzen
  const kurz = [...name].length <= 60 ? name : [...name].slice(0, 60).join('').replace(/\s+\S*$/, '')
  const sauber = kurz.replace(/[.,;\s]+$/, '')
  const zwei = (n: number): string => String(n).padStart(2, '0')
  return sauber || `${wort('notiz.schnellnotiz')} ${zwei(jetzt.getHours())}-${zwei(jetzt.getMinutes())}`
}

export const schnelltext = (text: string, iso: string): string =>
  `---\ntags: [inbox]\ndate: ${iso}\n---\n\n${text.replace(/^(?:[ \t]*\n)+/, '').trimEnd()}\n`

/** Erst der Name selbst, dann mit Nummer */
export const schnellpfad = (name: string, versuch: number): string =>
  `${aufbau().inbox}/${name}${versuch > 1 ? ` ${versuch}` : ''}.md`

type Speichere = (pfad: string, text: string, basis: null) => Promise<{ art: string }>

/** Legt immer eine neue Datei an. Belegte Namen lehnt das Speichern ab, dann folgt die nächste Nummer. */
export async function legeSchnellnotizAn(speichere: Speichere, text: string, jetzt: Date, iso: string): Promise<string> {
  const name = schnellname(text, jetzt)
  const inhalt = schnelltext(text, iso)
  for (let versuch = 1; versuch <= 50; versuch++) {
    const pfad = schnellpfad(name, versuch)
    if ((await speichere(pfad, inhalt, null)).art === 'gespeichert') return pfad
  }
  throw new Error('Kein freier Name')
}
