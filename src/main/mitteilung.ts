import { Notification } from 'electron'
import { mitteilung, type Lauf } from '../shared/claudelauf'
import type { Mitteilungsstand } from '../shared/schnittstelle'
import type { Ablagefach } from './einstellungen'
import { t } from '../shared/sprache'

interface Umfeld {
  fach: Ablagefach
  /** Liegt das Fenster vorn, reicht ein Hinweis darin. */
  istVorn: () => boolean
  hinweis: (text: string) => void
  zeigeProjekt: (pfad: string) => void
}

const FACH = 'mitteilungen'
const GEFRAGT = 'mitteilungen-gefragt'

/** Mitteilungen von macOS, wenn Claude fertig ist oder etwas braucht */
export class Mitteilungen {
  /** Ohne Verweis räumt der Speicher sie weg, und der Klick käme nicht mehr an. */
  private readonly offen = new Set<Notification>()

  constructor(private readonly umfeld: Umfeld) {}

  async sindAn(): Promise<boolean> {
    return (await this.umfeld.fach.lies(FACH)) !== false
  }

  /** Beim Einschalten kommt gleich eine zur Probe. So fragt macOS nach der Erlaubnis, bevor es darauf ankommt. */
  async setze(an: boolean): Promise<Mitteilungsstand> {
    await this.umfeld.fach.setze(FACH, an)
    if (!an) return 'aus'
    await this.umfeld.fach.setze(GEFRAGT, true)
    return (await this.zeige(t('mitteilung.probeTitel'), t('mitteilung.probe'))) ? 'an' : 'gesperrt'
  }

  async istGefragt(): Promise<boolean> {
    return (await this.umfeld.fach.lies(GEFRAGT)) === true
  }

  /** Beim allerersten Auftrag, damit die Frage von macOS nicht die erste echte Meldung verschluckt */
  async kuendigeAn(): Promise<void> {
    if (!(await this.sindAn()) || (await this.umfeld.fach.lies(GEFRAGT)) === true) return
    await this.umfeld.fach.setze(GEFRAGT, true)
    await this.zeige(t('mitteilung.angefangen'), t('mitteilung.angefangenText'))
  }

  async melde(lauf: Lauf): Promise<void> {
    const m = mitteilung(lauf)
    if (!m) return
    if (this.umfeld.istVorn()) return this.umfeld.hinweis(`${m.titel}: ${m.text.split('\n')[0]}`)
    if (await this.sindAn()) await this.zeige(m.titel, m.text, () => this.umfeld.zeigeProjekt(lauf.projekt))
  }

  /** false, wenn macOS sie nicht annimmt */
  private zeige(title: string, body: string, beiKlick?: () => void): Promise<boolean> {
    if (!Notification.isSupported()) return Promise.resolve(false)
    return new Promise((fertig) => {
      const n = new Notification({ title, body })
      this.offen.add(n)
      const weg = (): void => void this.offen.delete(n)
      n.on('click', () => {
        weg()
        beiKlick?.()
      })
      n.on('close', weg)
      n.on('show', () => fertig(true))
      n.on('failed', (_, grund) => {
        console.error('Mitteilung nicht gezeigt', grund)
        weg()
        fertig(false)
      })
      // Wartet macOS noch auf eine Antwort, ist das kein Fehler.
      setTimeout(() => fertig(true), 4000)
      n.show()
    })
  }
}
