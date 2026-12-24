import { istNeuer } from '../shared/fremdplugins'
import type { Ablagefach } from './einstellungen'

export const VERSIONEN = 'https://github.com/DASO-dev/vaultwerk/releases/latest'
const ABFRAGE = 'https://api.github.com/repos/DASO-dev/vaultwerk/releases/latest'
const TAG = 24 * 60 * 60_000
const FACH = 'neuheit'

interface Gemerkt {
  aus?: boolean
  gefragt?: number
  /** Neueste bekannte Version */
  version?: string
  /** Für diese Version war „Später“ die Antwort. */
  spaeter?: string
}

export type Frage = () => Promise<unknown>
/** Fragt GitHub nach der neuesten Version. Mitgeschickt wird nichts über den Benutzer. */
export const frageGithub: Frage = async () => {
  const antwort = await fetch(ABFRAGE, { signal: AbortSignal.timeout(8000), redirect: 'error', credentials: 'omit', headers: { accept: 'application/vnd.github+json' } })
  if (!antwort.ok) throw new Error(`Antwort ${antwort.status}`)
  return ((await antwort.json()) as { tag_name?: unknown }).tag_name
}

/** Schaut höchstens einmal am Tag, ob es eine neue Version gibt. Geladen oder installiert wird nichts. */
export class Neuheit {
  constructor(
    private readonly fach: Ablagefach,
    private readonly laeuft: string,
    private readonly frage: Frage,
    private readonly jetzt: () => number = Date.now
  ) {}

  private async gemerkt(): Promise<Gemerkt> {
    const wert = await this.fach.lies(FACH)
    return wert && typeof wert === 'object' ? (wert as Gemerkt) : {}
  }

  async istAn(): Promise<boolean> {
    return !(await this.gemerkt()).aus
  }

  async setze(an: boolean): Promise<void> {
    const { aus: _, ...rest } = await this.gemerkt()
    await this.fach.setze(FACH, an ? rest : { ...rest, aus: true })
  }

  /** Neue Version, auf die noch niemand „Später“ gesagt hat, sonst leer */
  async schaue(): Promise<string> {
    let stand = await this.gemerkt()
    if (stand.aus) return ''
    if (this.jetzt() - (stand.gefragt ?? 0) >= TAG) {
      // Auch ein Fehler zählt als Versuch, sonst fragt die App ohne Internet ständig.
      const tag = await this.frage().catch(() => null)
      const version = typeof tag === 'string' ? /^v?(\d{1,4}\.\d{1,4}\.\d{1,4})$/.exec(tag)?.[1] : undefined
      stand = { ...stand, gefragt: this.jetzt(), ...(version ? { version } : {}) }
      await this.fach.setze(FACH, stand)
    }
    return stand.version && stand.version !== stand.spaeter && istNeuer(stand.version, this.laeuft) ? stand.version : ''
  }

  async spaeter(version: string): Promise<void> {
    await this.fach.setze(FACH, { ...(await this.gemerkt()), spaeter: version })
  }
}
