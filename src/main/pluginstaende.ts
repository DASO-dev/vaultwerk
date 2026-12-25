import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { findePlugin, liesPluginstaende, passtZuFeld, setzePluginstaende, type Pluginstaende, type Pluginstand } from '../shared/plugins'
import { liesJsonDatei } from './beschaedigt'

/** Fehlt die Datei oder ist sie beschädigt, gelten die Vorgaben. */
export function liesPluginstandDatei(datei: string): Pluginstaende {
  try {
    return liesPluginstaende(liesJsonDatei(datei))
  } catch {
    return {}
  }
}

/**
 * Welche Plugins an sind und was in ihnen eingestellt ist. Eine Datei pro Vault, ohne Warten gelesen, weil Fenster und
 * Seitenleiste es schon beim Öffnen wissen müssen.
 */
export class Pluginablage {
  private staende: Pluginstaende = {}

  constructor(private readonly datei: string) {
    this.staende = liesPluginstandDatei(datei)
    setzePluginstaende(this.staende)
  }

  schalte(id: string, an: boolean): void {
    if (!findePlugin(id)) throw new Error('Unbekanntes Plugin')
    this.aendere(id, ({ weg: _, ...alt }) => ({ ...alt, an }))
  }

  /** Ein mitgeliefertes Plugin zurück in die Bibliothek. false, wenn es dort nicht hingehört */
  legeZurueck(id: string): boolean {
    if (!findePlugin(id)?.bibliothek) return false
    this.aendere(id, ({ an: _, ...alt }) => ({ ...alt, weg: true }))
    return true
  }

  setzeWert(id: string, feld: string, wert: unknown): boolean {
    const f = findePlugin(id)?.felder?.find((x) => x.id === feld)
    if (!f || !passtZuFeld(f, wert)) return false
    this.aendere(id, (alt) => ({ ...alt, werte: { ...alt.werte, [feld]: wert } }))
    return true
  }

  vergiss(id: string): void {
    const { [id]: _, ...rest } = this.staende
    this.sichere(rest)
  }

  private aendere(id: string, wie: (alt: Pluginstand) => Pluginstand): void {
    this.sichere({ ...this.staende, [id]: wie(this.staende[id] ?? {}) })
  }

  private sichere(neu: Pluginstaende): void {
    mkdirSync(dirname(this.datei), { recursive: true })
    writeFileSync(`${this.datei}.tmp`, JSON.stringify(neu, null, 2), { flush: true })
    renameSync(`${this.datei}.tmp`, this.datei)
    this.staende = neu
    setzePluginstaende(neu)
  }
}
