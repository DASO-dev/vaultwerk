import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { legeBeiseite } from './beschaedigt'

/** Kleine JSON-Datei im Einstellungsordner der App, nie im Vault. */
export class Ablagefach {
  private inhalt: Promise<Record<string, unknown>> | null = null
  private kette: Promise<unknown> = Promise.resolve()

  /** geheim: nur für den eigenen Benutzer lesbar */
  constructor(
    private readonly datei: string,
    private readonly geheim = false
  ) {}

  /** Wirft, wenn die Datei da ist, sich aber gerade nicht lesen lässt. Dann darf sie auch niemand ersetzen. */
  private alles(): Promise<Record<string, unknown>> {
    this.inhalt ??= this.liesDatei().catch((fehler: unknown) => {
      this.inhalt = null
      throw fehler
    })
    return this.inhalt
  }

  private async liesDatei(): Promise<Record<string, unknown>> {
    let text: string
    try {
      text = await readFile(this.datei, 'utf8')
    } catch (fehler) {
      if ((fehler as NodeJS.ErrnoException).code === 'ENOENT') return {}
      throw fehler
    }
    try {
      const wert: unknown = JSON.parse(text)
      if (wert && typeof wert === 'object' && !Array.isArray(wert)) return wert as Record<string, unknown>
    } catch {
      // Kein gültiges JSON, das ist dasselbe wie ein falscher Inhalt.
    }
    // Es geht ohne Einstellungen weiter, aber die alten bleiben erhalten.
    legeBeiseite(this.datei)
    return {}
  }

  async lies(name: string): Promise<unknown> {
    return (await this.alles().catch((): Record<string, unknown> => ({})))[name]
  }

  setze(name: string, wert: unknown): Promise<void> {
    const arbeit = this.kette.then(async () => {
      const neu = { ...(await this.alles()), [name]: wert }
      await mkdir(dirname(this.datei), { recursive: true })
      const zwischen = `${this.datei}.tmp`
      if (this.geheim) await rm(zwischen, { force: true })
      // flush: Nach einem Stromausfall soll keine leere Datei übrig sein.
      await writeFile(zwischen, JSON.stringify(neu, null, 2), { flush: true, ...(this.geheim ? { mode: 0o600 } : {}) })
      await rename(zwischen, this.datei)
      this.inhalt = Promise.resolve(neu)
    })
    this.kette = arbeit.catch(() => undefined)
    return arbeit
  }
}
