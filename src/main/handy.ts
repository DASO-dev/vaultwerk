import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mitteilung, type Lauf } from '../shared/claudelauf'
import type { Handystand } from '../shared/schnittstelle'
import type { Ablagefach } from './einstellungen'
import { t } from '../shared/sprache'

/** Antwort des Helfers aus paket/erinnerung.swift */
export type Erinnere = (...argumente: string[]) => Promise<string>

/** Der Helfer liegt nur in der fertigen App. */
export const rufeErinnerung =
  (pfad: string): Erinnere =>
  (...argumente) =>
    new Promise((fertig, fehler) => {
      if (!existsSync(pfad)) return fertig('fehlt')
      // Beim Verbinden wartet der Helfer auf die Antwort in der Frage von macOS.
      execFile(pfad, argumente, { timeout: argumente[0] === 'verbinden' ? 5 * 60_000 : 20_000 }, (e, ausgabe) => {
        if (e) return fehler(e)
        try {
          fertig(String((JSON.parse(ausgabe) as { status?: unknown }).status))
        } catch (f) {
          fehler(f)
        }
      })
    })

const FACH = 'handy'

/** Mitteilungen aufs iPhone über Apples Erinnerungen und iCloud, ohne fremden Dienst */
export class Handy {
  constructor(
    private readonly erinnere: Erinnere,
    private readonly fach: Ablagefach
  ) {}

  /** Aus, bis es jemand einschaltet: Die App schreibt damit in die Erinnerungen. */
  async istAn(): Promise<boolean> {
    return (await this.fach.lies(FACH)) === true
  }

  /** Beim Einschalten geht gleich eine zur Probe raus. Klappt das nicht, bleibt es aus. */
  async setze(an: boolean): Promise<Handystand> {
    if (!an) {
      await this.fach.setze(FACH, false)
      return 'aus'
    }
    const stand = await this.probiere()
    await this.fach.setze(FACH, stand === 'an')
    return stand
  }

  private async probiere(): Promise<Handystand> {
    try {
      let status = await this.erinnere('verbinden')
      if (status === 'erlaubt') status = await this.erinnere('zeige', t('handy.probeTitel'), t('mitteilung.probe'))
      if (status === 'erlaubt') return 'an'
      return status === 'verweigert' ? 'gesperrt' : status === 'ohneICloud' ? 'ohneICloud' : 'fehler'
    } catch (e) {
      console.error('Erinnerung nicht angelegt', e)
      return 'fehler'
    }
  }

  async melde(lauf: Lauf): Promise<void> {
    const m = mitteilung(lauf)
    if (!m || !(await this.istAn())) return
    const [aufgabe = '', satz = ''] = m.text.split('\n')
    await this.erinnere('zeige', `${m.titel}: ${aufgabe}`, satz).catch((e) => console.error('Erinnerung nicht angelegt', e))
  }
}
