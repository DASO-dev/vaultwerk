import type { AppSchnittstelle, GeleseneNotiz } from '../../../shared/schnittstelle'

type Platte = Pick<AppSchnittstelle, 'liesNotiz' | 'speichereNotiz' | 'hebeAuf'>

export type Zustand = 'laedt' | 'sauber' | 'geaendert' | 'konflikt' | 'fehler' | 'weg'

export interface Stand {
  zustand: Zustand
  text: string
  schreibbar: boolean
  /** Nur bei Konflikt: die andere Fassung, null wenn die Datei gelöscht wurde */
  fremd: GeleseneNotiz | null
}

const WARTEZEIT = 1000
const SPAETESTENS = 8000

/** Eine geöffnete Notiz. Kennt den getippten Text und die Version, auf der er beruht. */
export class Dokument {
  stand: Stand = { zustand: 'laedt', text: '', schreibbar: false, fremd: null }
  private version: string | null = null
  private gespeichert = ''
  private aufgehoben: string | null = null
  private hebtAuf: Promise<boolean> = Promise.resolve(false)
  /** Seit wann etwas ungespeichert ist */
  private seit = 0
  private uhr: ReturnType<typeof setTimeout> | null = null
  private laufend: Promise<void> | null = null
  private readonly hoerer = new Set<() => void>()

  constructor(
    readonly pfad: string,
    private readonly platte: Platte,
    private readonly beiWechsel: () => void = () => undefined
  ) {}

  readonly abonniere = (rueckruf: () => void): (() => void) => {
    this.hoerer.add(rueckruf)
    return () => this.hoerer.delete(rueckruf)
  }

  get offen(): boolean {
    return ['geaendert', 'konflikt', 'fehler'].includes(this.stand.zustand) && this.stand.text !== this.gespeichert
  }

  get beobachtet(): boolean {
    return this.hoerer.size > 0
  }

  /** Braucht einen Menschen: Konflikt, oder das Speichern scheitert */
  get haengt(): boolean {
    return this.offen && ['konflikt', 'fehler'].includes(this.stand.zustand)
  }

  private setze(teil: Partial<Stand>): void {
    this.stand = { ...this.stand, ...teil }
    // Der eigene Text soll auch einen Absturz überstehen, bis jemand entschieden hat.
    if (this.haengt && this.aufgehoben !== this.stand.text) {
      const { text } = this.stand
      this.aufgehoben = text
      this.hebtAuf = this.platte.hebeAuf(this.pfad, text).then(() => true, () => false)
    }
    this.beiWechsel()
    for (const h of this.hoerer) h()
  }

  private uebernimm(g: GeleseneNotiz): void {
    this.version = g.version
    this.gespeichert = g.text
    this.setze({ zustand: 'sauber', text: g.text, schreibbar: g.schreibbar, fremd: null })
  }

  private haltUhr(): void {
    if (this.uhr) clearTimeout(this.uhr)
    this.uhr = null
  }

  /** Beim Öffnen und bei jeder Meldung, dass sich die Datei geändert hat. */
  async pruefe(): Promise<void> {
    await this.laufend
    let g: GeleseneNotiz | null
    try {
      g = await this.platte.liesNotiz(this.pfad)
    } catch {
      if (!this.offen) this.setze({ zustand: 'fehler' })
      return
    }
    // Während des Lesens kann getippt oder gespeichert worden sein.
    if (this.laufend) return this.pruefe()
    if (g && g.version === this.version && this.stand.zustand === 'konflikt') {
      // Die Datei ist wieder, wie sie war, zum Beispiel nach einem Umbenennen und zurück.
      this.setze({ zustand: 'geaendert', fremd: null })
      return this.sichere()
    }
    if (g && g.version === this.version && this.stand.zustand !== 'weg') {
      if (this.stand.zustand === 'laedt' || (this.stand.zustand === 'fehler' && !this.offen)) this.uebernimm(g)
      return
    }
    if (!this.offen) {
      if (g) this.uebernimm(g)
      else this.setze({ zustand: 'weg' })
    } else if (g && g.text === this.stand.text) {
      this.uebernimm(g)
    } else {
      this.haltUhr()
      this.setze({ zustand: 'konflikt', fremd: g })
    }
  }

  tippe(text: string): void {
    if (!this.stand.schreibbar || text === this.stand.text) return
    if (this.stand.zustand === 'konflikt') return
    this.setze({ zustand: 'geaendert', text })
    if (!this.uhr) this.seit = Date.now()
    this.haltUhr()
    // Wer ohne Pause schreibt, wird trotzdem alle paar Sekunden gespeichert.
    this.uhr = setTimeout(() => void this.sichere(), Math.max(0, Math.min(WARTEZEIT, this.seit + SPAETESTENS - Date.now())))
  }

  /** Speichert sofort. Kehrt zurück, wenn alles auf der Platte ist oder ein Mensch entscheiden muss. */
  async sichere(): Promise<void> {
    this.haltUhr()
    if (this.laufend) {
      await this.laufend
      return this.sichere()
    }
    if (this.stand.zustand !== 'geaendert' && this.stand.zustand !== 'fehler') return
    if (!this.offen) {
      // Zum Beispiel getippt und wieder gelöscht
      if (this.version !== null) this.setze({ zustand: 'sauber' })
      return
    }
    this.laufend = this.schreibe(this.stand.text, this.version, false)
    await this.laufend
  }

  private async schreibe(text: string, basis: string | null, sichereImmer: boolean): Promise<void> {
    try {
      const r = await this.platte.speichereNotiz(this.pfad, text, basis, sichereImmer)
      if (r.art === 'gespeichert') {
        this.version = r.version
        this.gespeichert = text
        // Inzwischen Getipptes hat seine eigene Uhr.
        this.setze({ zustand: this.stand.text === text ? 'sauber' : 'geaendert', fremd: null })
      } else {
        this.haltUhr()
        this.setze({ zustand: 'konflikt', fremd: r.fremd })
      }
    } catch {
      this.setze({ zustand: 'fehler' })
    } finally {
      this.laufend = null
    }
  }

  /** Eigene Fassung behalten. Die andere landet in den Sicherungen. */
  async nimmMeine(): Promise<void> {
    if (this.stand.zustand !== 'konflikt' || this.laufend) return
    this.laufend = this.schreibe(this.stand.text, this.stand.fremd?.version ?? null, true)
    await this.laufend
  }

  /**
   * Holt einen früheren Stand zurück. Was jetzt in der Notiz steht, landet vorher in den Sicherungen.
   * Klappt es nicht, bleibt alles, wie es war.
   */
  async ersetze(text: string): Promise<boolean> {
    await this.sichere()
    const vorher = this.stand
    const weg = vorher.zustand === 'weg'
    if (this.laufend || (!weg && (vorher.zustand !== 'sauber' || !vorher.schreibbar))) return false
    if (!weg && vorher.text === text) return true
    this.setze({ zustand: 'geaendert', text })
    this.laufend = this.schreibe(text, weg ? null : this.version, true)
    await this.laufend
    const { zustand } = this.stand as Stand
    if (zustand === 'sauber') {
      this.setze({ schreibbar: true })
      return true
    }
    this.setze(vorher)
    await this.pruefe()
    return false
  }

  /** Andere Fassung nehmen. Die eigene landet in den Sicherungen. */
  async nimmFremde(): Promise<void> {
    const { zustand, fremd, text } = this.stand
    if (zustand !== 'konflikt') return
    // Scheitert das Aufheben, bleibt der Konflikt offen und nichts geht verloren.
    if (this.aufgehoben !== text || !(await this.hebtAuf)) await this.platte.hebeAuf(this.pfad, text)
    if (fremd) this.uebernimm(fremd)
    else {
      this.version = null
      this.gespeichert = text
      this.setze({ zustand: 'weg', fremd: null })
    }
    await this.pruefe()
  }
}

/** Alle geöffneten Notizen. Ungespeichertes bleibt hier, auch wenn der Tab gewechselt wird. */
export class Dokumente {
  private readonly alle = new Map<string, Dokument>()
  private kette: Promise<unknown> = Promise.resolve()
  private readonly hoerer = new Set<() => void>()
  /** Notizen, die auf eine Entscheidung warten. Dieselbe Liste, solange sich nichts ändert */
  haengende: readonly string[] = []

  constructor(private readonly platte: Platte) {}

  readonly abonniere = (rueckruf: () => void): (() => void) => {
    this.hoerer.add(rueckruf)
    return () => this.hoerer.delete(rueckruf)
  }
  private readonly melde = (): void => {
    const neu = [...this.alle.values()].filter((d) => d.haengt).map((d) => d.pfad)
    if (neu.join('\n') === this.haengende.join('\n')) return
    this.haengende = neu
    for (const h of this.hoerer) h()
  }

  hole(pfad: string): Dokument {
    let d = this.alle.get(pfad)
    if (!d) this.alle.set(pfad, (d = new Dokument(pfad, this.platte, this.melde)))
    return d
  }

  /** Beim Verlassen einer Notiz: speichern und vergessen, sobald nichts mehr offen ist. */
  async verlasse(d: Dokument): Promise<void> {
    await d.sichere()
    if (!d.offen && !d.beobachtet && this.alle.get(d.pfad) === d) this.alle.delete(d.pfad)
  }

  /**
   * Ändert eine Notiz, ohne dass sie im Editor offen sein muss, zum Beispiel beim Abhaken.
   * aenderung liefert null, wenn die Stelle nicht mehr zu finden ist. Gibt zurück, ob es geklappt hat.
   */
  aendere(pfad: string, aenderung: (text: string) => string | null): Promise<boolean> {
    const ergebnis = this.kette.then(() => this.fuehreAus(pfad, aenderung))
    this.kette = ergebnis.catch(() => undefined)
    return ergebnis.catch(() => false)
  }

  private async fuehreAus(pfad: string, aenderung: (text: string) => string | null): Promise<boolean> {
    const offen = this.alle.get(pfad)
    if (offen && (offen.beobachtet || offen.offen)) {
      // Im Editor geöffnet: dort ändern, damit nichts Getipptes verloren geht.
      await offen.pruefe()
      const { zustand, schreibbar, text } = offen.stand
      if (!schreibbar || (zustand !== 'sauber' && zustand !== 'geaendert')) return false
      const neu = aenderung(text)
      if (neu === null) return false
      offen.tippe(neu)
      await offen.sichere()
      return offen.stand.zustand === 'sauber' || offen.stand.zustand === 'geaendert'
    }
    // Ändert gerade jemand anderes die Datei, einmal mit dem neuen Stand wiederholen.
    for (let versuch = 0; versuch < 2; versuch++) {
      const g = await this.platte.liesNotiz(pfad)
      const neu = g?.schreibbar ? aenderung(g.text) : null
      if (!g || neu === null) return false
      if ((await this.platte.speichereNotiz(pfad, neu, g.version)).art === 'gespeichert') return true
    }
    return false
  }

  /** Speichert alles und nennt die Notizen, die trotzdem offen bleiben. */
  async sichereAlle(): Promise<string[]> {
    await Promise.all([...this.alle.values()].map((d) => d.sichere()))
    return [...this.alle.values()].filter((d) => d.offen).map((d) => d.pfad)
  }
}
