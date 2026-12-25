import { baueUeberblick, brauchtUeberblick, type Vaultueberblick } from '../shared/alle'
import { setzeHaken, type Haken } from '../shared/aufgaben'
import { aufbau, setzeAufbau, type Aufbau } from '../shared/aufbau'
import { pluginstaende, setzePluginstaende, type Pluginstaende } from '../shared/plugins'
import { t } from '../shared/sprache'
import { setzeTagesangaben, tagesangaben, type Tagesangaben } from '../shared/tagesformat'
import { liesTagesangaben } from './vault/tagesangaben'
import type { Ablage } from './vault/ablage'
import { erfasse, warteAufZugriff } from './vault/bestand'

export interface Vaultort {
  id: string
  name: string
  pfad: string
  aktiv: boolean
  aufbau: Aufbau
  plugins: Pluginstaende
  /** Schreibt in genau diesen Vault, mit seinen eigenen Sicherungen */
  ablage: Ablage
}

/**
 * Rechnet kurz mit dem Aufbau eines anderen Vaults. Danach gilt wieder der offene. tu darf nicht warten, sonst sähe
 * anderer Code dazwischen den falschen Aufbau.
 */
function mit<T>(ort: Vaultort, angaben: Tagesangaben, tu: () => T): T {
  const [a, p, g] = [aufbau(), pluginstaende(), tagesangaben()]
  setzeTagesangaben(angaben)
  setzeAufbau(ort.aufbau)
  setzePluginstaende(ort.plugins)
  try {
    return tu()
  } finally {
    setzeAufbau(a)
    setzePluginstaende(p)
    setzeTagesangaben(g)
  }
}

/** Aufgaben, Termine und Projekte aus allen bekannten Vaults. Gelesen wird nur, wenn die Ansicht offen ist. */
export class AlleVaults {
  private readonly gelesen = new Map<string, { stand: string; text: string }>()

  constructor(private readonly orte: () => Vaultort[]) {}

  lies(heute: string): Promise<Vaultueberblick[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(heute)) throw new Error('Ungültiges Datum')
    return Promise.all(this.orte().map((o) => this.liesEinen(o, heute)))
  }

  private async liesEinen(ort: Vaultort, heute: string): Promise<Vaultueberblick> {
    const { id, name, aktiv } = ort
    const leer = { id, name, aktiv, fehler: '', weitermachen: null, ueberfaellig: [], gruppen: [], aeltere: [], projekte: [], termine: [] }
    try {
      const eintraege = await warteAufZugriff(() => erfasse(ort.pfad))
      const angaben = await liesTagesangaben(ort.pfad)
      const gebraucht = mit(ort, angaben, () => eintraege.filter((e) => e.art === 'notiz' && brauchtUeberblick(e.pfad)))
      const texte = new Map<string, string>()
      await Promise.all(
        gebraucht.map(async (e) => {
          const schluessel = `${id}\n${e.pfad}`
          const stand = `${e.geaendert}:${e.groesse}`
          const bekannt = this.gelesen.get(schluessel)
          const text = bekannt?.stand === stand ? bekannt.text : (await ort.ablage.lies(e.pfad).catch(() => null))?.text
          if (text === undefined) return
          this.gelesen.set(schluessel, { stand, text })
          texte.set(e.pfad, text)
        })
      )
      return { ...leer, ...mit(ort, angaben, () => baueUeberblick(texte, eintraege, heute)) }
    } catch {
      return { ...leer, fehler: t('alle.nichtLesbar') }
    }
  }

  /** Hakt in dem Vault ab, aus dem die Aufgabe stammt. false, wenn die Zeile nicht mehr eindeutig ist */
  async hakeAb(id: string, pfad: string, haken: Haken, an: boolean): Promise<boolean> {
    const ort = this.orte().find((o) => o.id === id)
    if (!ort || typeof haken?.kern !== 'string' || !Number.isInteger(haken.zeile)) return false
    // Speichert Obsidian im selben Moment, wird mit dem neuen Stand noch einmal versucht.
    for (let versuch = 0; versuch < 3; versuch++) {
      const notiz = await ort.ablage.lies(pfad)
      const neu = notiz?.schreibbar ? setzeHaken(notiz.text, haken, an) : null
      if (!notiz || neu === null) return false
      if ((await ort.ablage.speichere(pfad, neu, notiz.version)).art === 'gespeichert') return true
    }
    return false
  }
}
