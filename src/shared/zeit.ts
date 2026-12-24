import { datumsformat, t } from './sprache'

export interface Zeitblock {
  von: string
  bis: string
}

/** Ganze Kalendertage zwischen zwei Daten, unabhängig von Uhrzeit und Sommerzeit. */
export function tageBis(jetzt: Date, ziel: Date): number {
  const tag = (d: Date): number => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((tag(ziel) - tag(jetzt)) / 86_400_000)
}

const datumMitJahr = datumsformat({ day: '2-digit', month: '2-digit', year: 'numeric' })
const wochentagUndDatum = datumsformat({ weekday: 'short', day: '2-digit', month: '2-digit' })

/** So steht ein Tag überall in der App: "Di., 22.12.", aus einem anderen Jahr "22.12.2025" */
export const kurzerTag = (datum: Date, jetzt = new Date()): string =>
  (datum.getFullYear() === jetzt.getFullYear() ? wochentagUndDatum : datumMitJahr).format(datum)

export function vorTagen(datum: Date, jetzt = new Date()): string {
  const tage = tageBis(datum, jetzt)
  return tage <= 0 ? t('zeit.heute') : tage === 1 ? t('zeit.gestern') : tage < 14 ? t('zeit.vorTagen', { n: tage }) : kurzerTag(datum, jetzt)
}

export function minuten(uhrzeit: string): number {
  const [stunde = 0, minute = 0] = uhrzeit.split(':').map(Number)
  return stunde * 60 + minute
}

/** Index des laufenden Blocks oder -1. Das Ende eines Blocks gehört schon zum nächsten. */
export function laufenderBlock(bloecke: readonly Zeitblock[], jetzt: Date): number {
  const m = jetzt.getHours() * 60 + jetzt.getMinutes()
  return bloecke.findIndex((b) => minuten(b.von) <= m && m < minuten(b.bis))
}
