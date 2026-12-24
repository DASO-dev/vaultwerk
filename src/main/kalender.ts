import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { Kalenderstand, Kalenderstatus, Kalendertermin } from '../shared/schnittstelle'
import type { Ablagefach } from './einstellungen'

/** Antwort des Helfers aus paket/kalender.swift */
interface Antwort {
  status: Kalenderstatus
  kalender: { id: string; name: string; konto: string }[]
  /** kalender ist hier die Kennung */
  termine: Kalendertermin[]
}

type Rufe = (...argumente: string[]) => Promise<Partial<Antwort>>

/** Der Helfer liegt nur in der fertigen App. Ohne ihn gibt es keinen Kalender. */
export const rufeHelfer =
  (pfad: string): Rufe =>
  (...argumente) =>
    new Promise((fertig, fehler) => {
      if (!existsSync(pfad)) return fertig({ status: 'fehlt' })
      // Beim Verbinden wartet der Helfer auf die Antwort in der Frage von macOS.
      const timeout = argumente[0] === 'verbinden' ? 5 * 60_000 : 10_000
      execFile(pfad, argumente, { timeout, maxBuffer: 16 * 1024 * 1024 }, (e, ausgabe) => {
        if (e) return fehler(e)
        try {
          fertig(JSON.parse(ausgabe) as Partial<Antwort>)
        } catch (f) {
          fehler(f)
        }
      })
    })

/** Für die Testkopie: erfundene Termine, der echte Kalender bleibt unberührt. */
export function beispielkalender(verweigert: boolean): Rufe {
  let status: Kalenderstatus = verweigert ? 'verweigert' : 'offen'
  return async (befehl, von) => {
    if (befehl === 'verbinden' && !verweigert) status = 'erlaubt'
    if (befehl !== 'lies' || status !== 'erlaubt') return { status }
    const mitternacht = Number(von)
    const um = (tag: number, stunde: number, dauer: number) => {
      const beginn = mitternacht + tag * 86_400 + stunde * 3600
      return { von: beginn, bis: beginn + dauer * 3600 }
    }
    return {
      status,
      kalender: [
        { id: 'privat', name: 'Privat', konto: 'iCloud' },
        { id: 'arbeit', name: 'Arbeit', konto: 'iCloud' }
      ],
      termine: [
        { titel: 'Teambesprechung', ...um(0, 13, 1), ganztags: false, kalender: 'arbeit' },
        { titel: 'Zahnarzt', ...um(1, 9.5, 0.5), ganztags: false, kalender: 'privat' },
        { titel: 'Geburtstag Beispiel', ...um(3, 0, 24), ganztags: true, kalender: 'privat' }
      ]
    }
  }
}

/** Liest nur. Termine werden nirgends gespeichert, gemerkt wird nur, welche Kalender ausgeblendet sind. */
export class Kalender {
  constructor(
    private readonly rufe: Rufe,
    private readonly fach: Ablagefach
  ) {}

  private async ausgeblendet(): Promise<string[]> {
    const wert = await this.fach.lies('kalenderAus')
    return Array.isArray(wert) ? wert.filter((w): w is string => typeof w === 'string') : []
  }

  async lies(von: unknown, bis: unknown): Promise<Kalenderstand> {
    if (typeof von !== 'number' || typeof bis !== 'number' || !(bis > von) || bis - von > 40 * 86_400) {
      throw new Error('Ungültiger Zeitraum')
    }
    const [{ status = 'offen', kalender = [], termine = [] }, aus] = await Promise.all([
      this.rufe('lies', String(von), String(bis)),
      this.ausgeblendet()
    ])
    const namen = new Map(kalender.map((k) => [k.id, k.name]))
    return {
      status,
      kalender: kalender.map((k) => ({ ...k, an: !aus.includes(k.id) })),
      termine: termine
        .filter((t) => !aus.includes(t.kalender))
        .map((t) => ({ ...t, kalender: namen.get(t.kalender) ?? '' }))
    }
  }

  async verbinde(): Promise<Kalenderstatus> {
    return (await this.rufe('verbinden')).status ?? 'offen'
  }

  async zeige(id: unknown, an: unknown): Promise<void> {
    if (typeof id !== 'string') throw new Error('Kein Kalender')
    const aus = (await this.ausgeblendet()).filter((k) => k !== id)
    await this.fach.setze('kalenderAus', an ? aus : [...aus, id])
  }
}
