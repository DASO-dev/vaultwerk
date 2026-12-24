import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { STANDARD, type Aufbau } from '../shared/aufbau'
import { liesAufbau, planeEinrichtung, type Einrichtungswunsch } from '../shared/einrichtung'
import { dateiname, ordnerVon } from '../shared/pfad'
import type { Einrichtungsergebnis, Eintrag } from '../shared/schnittstelle'
import { kenntSprache, t } from '../shared/sprache'
import { liesJsonDatei } from './beschaedigt'
import { sichererPfad } from './vault/sperre'

/** Merkt sich pro Vault, welcher Ordner welche Aufgabe hat. Liegt bei der App, im Vault steht davon nichts. */
export class Einrichtung {
  private gemerkt: Aufbau | null = null

  constructor(private readonly datei: string) {
    this.gemerkt = liesAufbau(liesJsonDatei(datei))
  }

  get eingerichtet(): boolean {
    return !!this.gemerkt
  }

  get aufbau(): Aufbau {
    return this.gemerkt ?? STANDARD
  }

  /**
   * Legt Fehlendes an und merkt sich den Aufbau. Ändert und löscht nichts, was schon da ist.
   * Der Plan entsteht hier noch einmal aus dem echten Bestand, die Oberfläche nennt nur ihre Auswahl.
   */
  async richteEin(wurzel: string, eintraege: readonly Eintrag[], wunsch: Einrichtungswunsch): Promise<Einrichtungsergebnis> {
    const angelegt: string[] = []
    try {
      const plan = planeEinrichtung(eintraege, wunsch)
      const ort = async (pfad: string): Promise<string> => join(ordnerVon(pfad) ? await sichererPfad(wurzel, ordnerVon(pfad)) : wurzel, dateiname(pfad))
      for (const pfad of plan.ordner) {
        const ziel = await ort(pfad)
        try {
          await mkdir(ziel)
          angelegt.push(`${pfad}/`)
        } catch (fehler) {
          // Inzwischen hat ihn jemand anderes angelegt, dann passt es auch.
          if ((fehler as NodeJS.ErrnoException).code !== 'EEXIST' || !(await stat(ziel)).isDirectory()) throw fehler
        }
      }
      for (const { pfad, text } of plan.notizen) {
        try {
          await writeFile(await ort(pfad), text, { flag: 'wx' })
          angelegt.push(pfad)
        } catch (fehler) {
          if ((fehler as NodeJS.ErrnoException).code !== 'EEXIST') throw fehler
        }
      }
      this.merke(plan.aufbau)
      return { art: 'fertig', angelegt }
    } catch (fehler) {
      const e = fehler as NodeJS.ErrnoException
      if (e.code) console.error('Einrichten fehlgeschlagen', e)
      return { art: 'fehler', text: e.code ? t('einrichtung.schreibfehler') : e.message, angelegt }
    }
  }

  private merke(aufbau: Aufbau): void {
    mkdirSync(dirname(this.datei), { recursive: true })
    writeFileSync(`${this.datei}.tmp`, JSON.stringify(aufbau, null, 2), { flush: true })
    renameSync(`${this.datei}.tmp`, this.datei)
    this.gemerkt = aufbau
  }
}

/** Von der Oberfläche kommt alles ungeprüft an. */
export function liesWunsch(roh: unknown): Einrichtungswunsch {
  const r = roh as { ordner?: Record<string, unknown>; projekte?: unknown; gezeigt?: unknown; nurNotizen?: unknown } | null
  const text = (name: string): string => (typeof r?.ordner?.[name] === 'string' ? r.ordner[name].trim() : '')
  const sprache = (roh as { sprache?: unknown } | null)?.sprache
  return {
    sprache: typeof sprache === 'string' && kenntSprache(sprache) ? sprache : STANDARD.sprache,
    ordner: { inbox: text('inbox'), projekte: text('projekte'), tagesnotizen: text('tagesnotizen'), bereiche: text('bereiche'), ressourcen: text('ressourcen') },
    projekte: Array.isArray(r?.projekte) ? r.projekte.filter((p): p is string => typeof p === 'string') : [],
    ...(Array.isArray(r?.gezeigt) ? { gezeigt: r.gezeigt.filter((p): p is string => typeof p === 'string') } : {}),
    nurNotizen: r?.nurNotizen === true
  }
}
