import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { liesBibliothek, type Bibliothek, type Bibliotheksstand, type Pruefliste } from '../shared/bibliothek'
import { PLUGINGROESSE, type Plugindatei } from '../shared/fremdplugins'
import { t } from '../shared/sprache'

/** Hier liegt die Bibliothek, sobald das Repository öffentlich ist. */
export const BIBLIOTHEK = 'https://raw.githubusercontent.com/DASO-dev/vaultwerk/main/bibliothek'
const VERZEICHNIS = 2_000_000
/** So lange gilt ein geladenes Verzeichnis */
const FRISCH = 10 * 60_000

export type Hole = (url: string, hoechstens: number) => Promise<Uint8Array>

/** Lädt eine Datei. Mitgeschickt wird nichts, was etwas über den Benutzer verrät. */
export const holeDatei: Hole = async (url, hoechstens) => {
  const antwort = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error', credentials: 'omit' })
  if (!antwort.ok || !antwort.body) throw new Error(`Antwort ${antwort.status}`)
  const teile: Uint8Array[] = []
  let groesse = 0
  for await (const teil of antwort.body as unknown as AsyncIterable<Uint8Array>) {
    groesse += teil.length
    if (groesse > hoechstens) throw new Error('Zu groß')
    teile.push(teil)
  }
  return Buffer.concat(teile)
}

/** Verzeichnis von Plugins, Themes und Skills. Ohne Internet gilt der Stand, der in der App liegt. */
export class Bibliotheksdienst {
  private stand: { um: number; wert: Bibliotheksstand } | null = null

  constructor(
    private readonly mitgeliefert: string,
    /** null: nie ins Internet */
    private readonly hole: Hole | null
  ) {}

  async lies(): Promise<Bibliotheksstand> {
    if (this.stand && Date.now() - this.stand.um < FRISCH) return this.stand.wert
    const netz = this.hole ? await this.hole(`${BIBLIOTHEK}/index.json`, VERZEICHNIS).then(alsBibliothek, () => null) : null
    const wert: Bibliotheksstand = netz
      ? { ...netz, quelle: 'netz' }
      : { ...((await readFile(join(this.mitgeliefert, 'index.json')).then(alsBibliothek, () => null)) ?? { plugins: [], themes: [], skills: [] }), quelle: 'mitgeliefert' }
    this.stand = { um: Date.now(), wert }
    return wert
  }

  /** Alle Dateien eines Eintrags, jede mit ihrer Prüfsumme verglichen */
  async lade(art: 'plugins' | 'skills', name: string): Promise<Plugindatei[]> {
    const b = await this.lies()
    const dateien: Pruefliste | undefined = art === 'plugins' ? b.plugins.find((p) => p.manifest.id === name)?.dateien : b.skills.find((s) => s.name === name)?.dateien
    if (!dateien) throw new Error(t('bibliothek.weg'))
    return Promise.all(
      Object.entries(dateien).map(async ([pfad, summe]) => {
        const ort = `${art}/${name}/${pfad}`
        const daten = await (b.quelle === 'netz' ? this.hole!(`${BIBLIOTHEK}/${ort}`, PLUGINGROESSE) : readFile(join(this.mitgeliefert, ort))).catch(() => {
          throw new Error(t('bibliothek.netz'))
        })
        if (createHash('sha256').update(daten).digest('hex') !== summe) throw new Error(t('bibliothek.pruefsumme', { name: pfad }))
        return { pfad, inhalt: Buffer.from(daten).toString('base64') }
      })
    )
  }
}

function alsBibliothek(daten: Uint8Array): Bibliothek | null {
  return liesBibliothek(JSON.parse(Buffer.from(daten).toString('utf8')))
}
