import type { Wetterstand } from '../shared/schnittstelle'
import { liesOrte, liesWetter, pruefeOrt, type Ort, type Wetter } from '../shared/wetter'
import type { Ablagefach } from './einstellungen'
import { sprache } from '../shared/sprache'

const STUNDE = 60 * 60_000
/** Nach einem Fehler nicht sofort wieder fragen */
const PAUSE = 5 * 60_000

type Hole = (url: string) => Promise<unknown>

/** Einzige Stelle der App, die ins Internet geht. Übertragen werden nur Ortsname oder Koordinaten. */
export const holeAusNetz: Hole = async (url) => {
  const antwort = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error', credentials: 'omit' })
  if (!antwort.ok) throw new Error(`Antwort ${antwort.status}`)
  return antwort.json()
}

interface Gemerkt {
  ort: Ort
  wetter: Wetter
  stand: number
}

export class Wetterdienst {
  private fehlerUm = 0
  private laufend: Promise<Wetterstand> | null = null

  constructor(
    private readonly fach: Ablagefach,
    private readonly hole: Hole = holeAusNetz,
    private readonly jetzt: () => number = Date.now
  ) {}

  async suche(eingabe: unknown): Promise<Ort[]> {
    const name = typeof eingabe === 'string' ? eingabe.trim().slice(0, 80) : ''
    if (name.length < 2) return []
    const frage = new URLSearchParams({ name, count: '6', language: sprache(), format: 'json' })
    return liesOrte(await this.hole(`https://geocoding-api.open-meteo.com/v1/search?${frage}`))
  }

  /** null schaltet das Wetter ab. Danach gibt es keine Abfragen mehr. */
  async waehle(roh: unknown): Promise<Wetterstand> {
    const ort = roh === null ? null : pruefeOrt(roh)
    if (roh !== null && !ort) throw new Error('Kein gültiger Ort')
    await this.laufend?.catch(() => undefined)
    this.fehlerUm = 0
    await this.fach.setze('ort', ort)
    if (!ort) await this.fach.setze('wetter', null)
    return this.lies()
  }

  /** Höchstens eine Abfrage pro Stunde. Ohne Internet kommt der letzte Stand. */
  lies(): Promise<Wetterstand> {
    this.laufend ??= this.pruefe().finally(() => {
      this.laufend = null
    })
    return this.laufend
  }

  private async pruefe(): Promise<Wetterstand> {
    const ort = pruefeOrt(await this.fach.lies('ort'))
    if (!ort) return { ort: null, wetter: null, stand: 0, veraltet: false }
    const g = (await this.fach.lies('wetter')) as Gemerkt | null | undefined
    const passt = g && g.ort.breite === ort.breite && g.ort.laenge === ort.laenge ? g : null
    const alter = passt ? this.jetzt() - passt.stand : Infinity
    // Eine zurückgestellte Uhr soll das Wetter nicht einfrieren.
    if (passt && alter >= 0 && alter < STUNDE) return { ort, wetter: passt.wetter, stand: passt.stand, veraltet: false }
    if (this.jetzt() - this.fehlerUm >= PAUSE || this.jetzt() < this.fehlerUm) {
      try {
        const frage = new URLSearchParams({
          latitude: String(ort.breite),
          longitude: String(ort.laenge),
          current: 'temperature_2m,weather_code,is_day',
          daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
          timezone: 'auto',
          forecast_days: '4'
        })
        const wetter = liesWetter(await this.hole(`https://api.open-meteo.com/v1/forecast?${frage}`))
        if (!wetter) throw new Error('Antwort nicht lesbar')
        const stand = this.jetzt()
        await this.fach.setze('wetter', { ort, wetter, stand } satisfies Gemerkt)
        return { ort, wetter, stand, veraltet: false }
      } catch {
        this.fehlerUm = this.jetzt()
      }
    }
    return { ort, wetter: passt?.wetter ?? null, stand: passt?.stand ?? 0, veraltet: true }
  }
}
