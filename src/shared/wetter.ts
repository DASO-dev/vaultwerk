import { t } from './sprache'

/** Wetter von Open-Meteo. Hier steht nur das Auslesen, abgefragt wird im Hauptprozess. */
export interface Ort {
  name: string
  /** Zum Beispiel "Bayern, Deutschland" */
  region: string
  breite: number
  laenge: number
}

export interface Wetter {
  grad: number
  code: number
  /** false bei Nacht */
  tag: boolean
  /** Heute und die nächsten drei Tage */
  tage: { datum: string; code: number; hoch: number; tief: number; regen: number | null }[]
}

const zahl = (wert: unknown): number | null => (typeof wert === 'number' && Number.isFinite(wert) ? wert : null)
const text = (wert: unknown): string => (typeof wert === 'string' ? wert.slice(0, 100) : '')

export function pruefeOrt(roh: unknown): Ort | null {
  const o = (roh ?? {}) as Record<string, unknown>
  const breite = zahl(o['breite'])
  const laenge = zahl(o['laenge'])
  const name = text(o['name'])
  if (!name || breite === null || laenge === null || Math.abs(breite) > 90 || Math.abs(laenge) > 180) return null
  return { name, region: text(o['region']), breite, laenge }
}

/** Zwei Nachkommastellen reichen für das Wetter und verraten keine Adresse. */
const grob = (n: number): number => Math.round(n * 100) / 100

export function liesOrte(antwort: unknown): Ort[] {
  const { results } = (antwort ?? {}) as { results?: unknown }
  if (!Array.isArray(results)) return []
  return results.flatMap((r: Record<string, unknown>) => {
    const breite = zahl(r['latitude'])
    const laenge = zahl(r['longitude'])
    const region = [text(r['admin1']), text(r['country'])].filter(Boolean).join(', ')
    const ort = pruefeOrt({ name: r['name'], region, breite: breite && grob(breite), laenge: laenge && grob(laenge) })
    return ort ?? []
  })
}

/** null, wenn etwas Nötiges fehlt */
export function liesWetter(antwort: unknown): Wetter | null {
  const { current, daily } = (antwort ?? {}) as { current?: Record<string, unknown>; daily?: Record<string, unknown[]> }
  const grad = zahl(current?.['temperature_2m'])
  const code = zahl(current?.['weather_code'])
  if (grad === null || code === null || !Array.isArray(daily?.['time'])) return null
  const tage = daily['time'].flatMap((datum, i) => {
    const wert = (name: string): number | null => zahl(daily[name]?.[i])
    const [c, hoch, tief] = [wert('weather_code'), wert('temperature_2m_max'), wert('temperature_2m_min')]
    if (typeof datum !== 'string' || c === null || hoch === null || tief === null) return []
    return [{ datum, code: c, hoch, tief, regen: wert('precipitation_probability_max') }]
  })
  return tage.length ? { grad, code, tag: current?.['is_day'] !== 0, tage } : null
}

export type Wetterbild = 'sonne' | 'mond' | 'wolkig' | 'wolke' | 'nebel' | 'regen' | 'schnee' | 'gewitter'

/** Wettercodes der WMO, wie Open-Meteo sie liefert */
export function beschreibe(code: number, tag = true): { bild: Wetterbild; text: string } {
  if (code === 0) return { bild: tag ? 'sonne' : 'mond', text: t('wetter.klar') }
  if (code <= 2) return { bild: tag ? 'wolkig' : 'mond', text: code === 1 ? t('wetter.meistKlar') : t('wetter.teilsBewoelkt') }
  if (code === 3) return { bild: 'wolke', text: t('wetter.bedeckt') }
  if (code <= 48) return { bild: 'nebel', text: t('wetter.nebel') }
  if (code <= 57) return { bild: 'regen', text: code >= 56 ? t('wetter.gefrierenderNiesel') : t('wetter.niesel') }
  if (code <= 67) return { bild: 'regen', text: code >= 66 ? t('wetter.gefrierenderRegen') : t('wetter.regnet') }
  if (code <= 77) return { bild: 'schnee', text: t('wetter.schnee') }
  if (code <= 82) return { bild: 'regen', text: t('wetter.schauer') }
  if (code <= 86) return { bild: 'schnee', text: t('wetter.schneeschauer') }
  return { bild: 'gewitter', text: t('wetter.gewitter') }
}
