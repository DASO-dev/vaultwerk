import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, sep } from 'node:path'
import type { Vaulteintrag } from '../shared/schnittstelle'
import { t } from '../shared/sprache'
import { liesJsonDatei } from './beschaedigt'

/** Der erste Vault nutzt die normalen Speicherorte, jeder weitere bekommt eigene. */
export const HAUPT = 'haupt'

interface Gemerkt {
  id: string
  pfad: string
}

/**
 * Welche Vaults die App kennt und welcher offen ist. Eigene Datei und ohne Warten gelesen, weil der Speicherbereich
 * des Fensters schon vor allem anderen feststehen muss.
 */
export class Vaultliste {
  private weitere: Gemerkt[] = []
  private aktivId = HAUPT
  /** Leer, solange noch keiner gewählt ist */
  private haupt = ''
  /** Der erste Vault, nachdem er aus der Liste genommen wurde. Seine Speicherorte gehören weiter nur ihm. */
  private frueher = ''

  constructor(
    private readonly datei: string,
    /** Nur für Prüfungen: gilt, solange nichts gewählt ist */
    vorgabe: string,
    /** Hier merkt sich Obsidian seine Vaults. Wird nur gelesen. */
    private readonly obsidian = ''
  ) {
    this.haupt = vorgabe
    try {
      const roh = (liesJsonDatei(datei) ?? {}) as { haupt?: unknown; frueher?: unknown; aktiv?: unknown; weitere?: unknown }
      if (typeof roh.haupt === 'string' && isAbsolute(roh.haupt)) this.haupt = roh.haupt
      if (typeof roh.frueher === 'string' && isAbsolute(roh.frueher)) [this.haupt, this.frueher] = ['', roh.frueher]
      if (Array.isArray(roh.weitere)) {
        this.weitere = roh.weitere.filter((v: Partial<Gemerkt> | null): v is Gemerkt => /^[0-9a-f]{12}$/.test(String(v?.id)) && typeof v?.pfad === 'string')
      }
      if (this.weitere.some((v) => v.id === roh.aktiv)) this.aktivId = String(roh.aktiv)
    } catch {
      // Fehlt die Datei oder ist sie beschädigt, gibt es nur den ersten Vault.
    }
  }

  private get alle(): Gemerkt[] {
    return [...(this.haupt ? [{ id: HAUPT, pfad: this.haupt }] : []), ...this.weitere]
  }

  /** Alle Vaults, die schon einmal geöffnet wurden und noch da sind. Was Obsidian nur vorschlägt, gehört nicht dazu. */
  bekannte(): { id: string; pfad: string }[] {
    return this.alle.filter((v) => existsSync(v.pfad))
  }

  /** null beim allerersten Start */
  get aktiv(): Gemerkt | null {
    return this.alle.find((v) => v.id === this.aktivId) ?? null
  }

  liste(): Vaulteintrag[] {
    const zeige = (neu: boolean) => ({ id, pfad }: Gemerkt): Vaulteintrag => ({
      id,
      name: basename(pfad),
      ort: dirname(pfad).replace(homedir(), '~'),
      aktiv: id === this.aktivId,
      gefunden: existsSync(pfad),
      neu
    })
    return [...this.alle.map(zeige(false)), ...this.ausObsidian().map(zeige(true))]
  }

  /** Vaults aus Obsidian, die hier noch fehlen und sich öffnen ließen */
  private ausObsidian(): Gemerkt[] {
    if (!this.obsidian) return []
    try {
      const { vaults } = JSON.parse(readFileSync(this.obsidian, 'utf8')) as { vaults?: Record<string, { path?: unknown } | null> }
      const pfade = Object.values(vaults ?? {}).flatMap((v) => (typeof v?.path === 'string' ? [v.path] : []))
      const gefunden = pfade.map((p) => this.pruefe(p)).filter((e): e is Gemerkt => !('fehler' in e))
      return gefunden.filter((v, i) => gefunden.findIndex((w) => w.id === v.id) === i).sort((a, b) => basename(a.pfad).localeCompare(basename(b.pfad), 'de'))
    } catch {
      // Ohne Obsidian oder bei einem anderen Aufbau bleibt der Weg über den Ordner.
      return []
    }
  }

  /** Kennung und echter Pfad, oder der Grund, warum der Ordner nicht geht */
  private pruefe(ordner: string): Gemerkt | { fehler: string } {
    let pfad: string
    try {
      pfad = realpathSync(ordner)
      // Sonst läse die App schnell einmal den ganzen Benutzerordner ein. Nur nachsehen, nichts daraus lesen.
      if (!statSync(join(pfad, '.obsidian')).isDirectory()) throw new Error('kein Ordner')
    } catch {
      return { fehler: t('vaultwahl.keinVault') }
    }
    for (const v of this.alle) {
      const da = existsSync(v.pfad) ? realpathSync(v.pfad) : v.pfad
      if (da === pfad) return { fehler: t('vaultwahl.schonDa', { name: basename(pfad) }) }
      if (pfad.startsWith(da + sep) || da.startsWith(pfad + sep)) return { fehler: t('vaultwahl.ueberschneidet', { name: basename(da) }) }
    }
    return { id: createHash('sha256').update(pfad).digest('hex').slice(0, 12), pfad }
  }

  fuegeHinzu(ordner: string): { id: string } | { fehler: string } {
    const neu = this.pruefe(ordner)
    if ('fehler' in neu) return neu
    // Der allererste nutzt die normalen Speicherorte, auch wenn er zwischendurch nicht in der Liste stand.
    if (!this.haupt && (!this.frueher || this.frueher === neu.pfad)) [this.haupt, this.frueher] = [neu.pfad, '']
    else this.weitere = [...this.weitere, neu]
    this.sichere()
    return { id: this.haupt === neu.pfad ? HAUPT : neu.id }
  }

  /** Nimmt einen Vault aus der Liste von Obsidian auf und liefert seine Kennung. Andere Kennungen bleiben, wie sie sind. */
  uebernimm(id: string): string {
    const v = this.ausObsidian().find((e) => e.id === id)
    const neu = v && this.fuegeHinzu(v.pfad)
    return neu && 'id' in neu ? neu.id : id
  }

  /** Nimmt einen Vault nur aus der Liste. Seine Dateien bleiben, wo sie sind. */
  entferne(id: string): boolean {
    if (id === this.aktivId || !this.alle.some((v) => v.id === id)) return false
    if (id === HAUPT) [this.haupt, this.frueher] = ['', this.haupt]
    this.weitere = this.weitere.filter((v) => v.id !== id)
    this.sichere()
    return true
  }

  kennt(id: string): boolean {
    return this.alle.some((v) => v.id === id && existsSync(v.pfad))
  }

  /** Gilt ab dem nächsten Start. */
  waehle(id: string): void {
    if (!this.alle.some((v) => v.id === id)) return
    this.aktivId = id
    this.sichere()
  }

  private sichere(): void {
    mkdirSync(dirname(this.datei), { recursive: true })
    writeFileSync(`${this.datei}.tmp`, JSON.stringify({ haupt: this.haupt, ...(this.frueher ? { frueher: this.frueher } : {}), aktiv: this.aktivId, weitere: this.weitere }, null, 2), { flush: true })
    renameSync(`${this.datei}.tmp`, this.datei)
  }
}
