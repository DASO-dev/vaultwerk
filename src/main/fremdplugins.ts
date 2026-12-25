import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  alsPlugin,
  istNeuer,
  istPluginpfad,
  liesManifest,
  PLUGINDATEIEN,
  PLUGINGROESSE,
  type InstalliertesPlugin,
  type Manifest,
  type Plugindatei,
  type Pluginpaket
} from '../shared/fremdplugins'
import { istVergeben, meldeAb, PLUGIN_ID, registriere } from '../shared/plugins'
import { t } from '../shared/sprache'

/** Prüft Dateien, bevor sie jemand zu sehen bekommt. Wirft mit einem verständlichen Satz. */
export function pruefePaket(dateien: readonly Plugindatei[], appVersion: string): Pluginpaket {
  if (dateien.length > PLUGINDATEIEN || dateien.reduce((n, d) => n + d.inhalt.length * 0.75, 0) > PLUGINGROESSE) throw new Error(t('fremd.zuGross'))
  const falsch = dateien.find((d) => !istPluginpfad(d.pfad))
  if (falsch) throw new Error(t('fremd.dateiart', { name: falsch.pfad }))
  if (new Set(dateien.map((d) => d.pfad.toLowerCase())).size !== dateien.length) throw new Error(t('fremd.ungueltig'))
  const roh = dateien.find((d) => d.pfad === 'plugin.json')
  let manifest: Manifest | null = null
  try {
    manifest = roh ? liesManifest(JSON.parse(Buffer.from(roh.inhalt, 'base64').toString('utf8'))) : null
  } catch {
    // Kein gültiges JSON, die Meldung ist dieselbe.
  }
  if (!manifest || !dateien.some((d) => d.pfad === 'main.js')) throw new Error(t('fremd.ungueltig'))
  if (istNeuer(manifest.minApp, appVersion)) throw new Error(t('fremd.zuNeu', { version: manifest.minApp }))
  return { manifest, dateien: [...dateien] }
}

/** Liest ein Plugin aus einem Ordner, zum Ausprobieren beim Entwickeln */
export async function liesPluginordner(ordner: string, appVersion: string): Promise<Pluginpaket> {
  const dateien: Plugindatei[] = []
  let groesse = 0
  const lies = async (ort: string): Promise<void> => {
    for (const e of await readdir(ort, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue
      const pfad = join(ort, e.name)
      if (e.isDirectory()) await lies(pfad)
      else if (!e.isFile()) throw new Error(t('fremd.dateiart', { name: relative(ordner, pfad) }))
      else {
        groesse += (await stat(pfad)).size
        if (groesse > PLUGINGROESSE || dateien.length >= PLUGINDATEIEN) throw new Error(t('fremd.zuGross'))
        dateien.push({ pfad: relative(ordner, pfad), inhalt: (await readFile(pfad)).toString('base64') })
      }
    }
  }
  await lies(ordner)
  return pruefePaket(dateien, appVersion)
}

/** Installierte Plugins, ein Ordner pro Plugin im Einstellungsordner der App. Sofort gelesen, weil Reiter davon abhängen. */
export class Fremdplugins {
  private readonly alle = new Map<string, InstalliertesPlugin>()

  constructor(
    private readonly ordner: string,
    private readonly appVersion: string
  ) {
    let quellen: Record<string, unknown> = {}
    try {
      quellen = JSON.parse(readFileSync(join(ordner, 'quellen.json'), 'utf8')) as Record<string, unknown>
    } catch {
      // Noch nichts installiert
    }
    let namen: string[] = []
    try {
      namen = readdirSync(ordner)
    } catch {
      return
    }
    for (const id of namen) {
      if (!PLUGIN_ID.test(id)) continue
      try {
        const manifest = liesManifest(JSON.parse(readFileSync(join(ordner, id, 'plugin.json'), 'utf8')))
        // Ein mitgeliefertes Plugin mit derselben Kennung geht vor.
        if (!manifest || manifest.id !== id || istVergeben(id) || istNeuer(manifest.minApp, appVersion)) continue
        this.nimm({ manifest, quelle: quellen[id] === 'bibliothek' || quellen[id] === 'link' ? quellen[id] : 'ordner' })
      } catch {
        // Ein beschädigtes Plugin fehlt, die anderen gehen weiter.
      }
    }
  }

  private nimm(p: InstalliertesPlugin): void {
    this.alle.set(p.manifest.id, p)
    registriere(alsPlugin(p.manifest))
  }

  liste(): InstalliertesPlugin[] {
    return [...this.alle.values()]
  }

  finde(id: string): Manifest | null {
    return this.alle.get(id)?.manifest ?? null
  }

  /** Pfad einer Datei des Plugins. null, wenn es das Plugin nicht gibt oder der Pfad nicht erlaubt ist */
  datei(id: string, pfad: string): string | null {
    return this.alle.has(id) && istPluginpfad(pfad) ? join(this.ordner, id, pfad) : null
  }

  /** Ersetzt eine ältere Fassung in einem Schritt. gezeigt: die Rechte, denen gerade zugestimmt wurde */
  installiere(roh: Pluginpaket, quelle: InstalliertesPlugin['quelle'], gezeigt: readonly string[]): Manifest {
    const { manifest, dateien } = pruefePaket(roh.dateien, this.appVersion)
    if (JSON.stringify(manifest.permissions) !== JSON.stringify(gezeigt)) throw new Error(t('fremd.rechteAnders'))
    if (istVergeben(manifest.id) && !this.alle.has(manifest.id)) throw new Error(t('fremd.vergeben', { id: manifest.id }))
    const ziel = join(this.ordner, manifest.id)
    const zwischen = join(this.ordner, `.neu-${randomUUID().slice(0, 8)}`)
    const alt = join(this.ordner, `.alt-${randomUUID().slice(0, 8)}`)
    try {
      for (const d of dateien) {
        mkdirSync(dirname(join(zwischen, d.pfad)), { recursive: true })
        writeFileSync(join(zwischen, d.pfad), Buffer.from(d.inhalt, 'base64'))
      }
      if (this.alle.has(manifest.id)) renameSync(ziel, alt)
      else rmSync(ziel, { recursive: true, force: true })
      renameSync(zwischen, ziel)
    } finally {
      rmSync(zwischen, { recursive: true, force: true })
      rmSync(alt, { recursive: true, force: true })
    }
    this.nimm({ manifest, quelle })
    this.merkeQuellen()
    return manifest
  }

  entferne(id: string): void {
    if (!this.alle.delete(id)) throw new Error('Nicht installiert')
    meldeAb(id)
    rmSync(join(this.ordner, id), { recursive: true, force: true })
    this.merkeQuellen()
  }

  private merkeQuellen(): void {
    writeFileSync(join(this.ordner, 'quellen.json'), JSON.stringify(Object.fromEntries(this.liste().map((p) => [p.manifest.id, p.quelle])), null, 2))
  }
}
