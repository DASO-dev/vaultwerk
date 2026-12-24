import { watch, type FSWatcher } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { dateiart } from '../../shared/pfad'
import type { Eintrag, VaultAenderung } from '../../shared/schnittstelle'
import { istVerborgen } from './sperre'

/** Liest alle Ordner und Dateien. Verborgenes und Verknüpfungen werden übersprungen. */
export async function erfasse(wurzel: string, ordner = ''): Promise<Eintrag[]> {
  const inhalt = await readdir(join(wurzel, ordner), { withFileTypes: true }).catch((fehler: NodeJS.ErrnoException) => {
    // Ein Unterordner kann während des Lesens verschwinden, die Wurzel nicht.
    if (ordner && fehler.code === 'ENOENT') return []
    throw fehler
  })
  const teile = await Promise.all(
    inhalt.map(async (e): Promise<Eintrag[]> => {
      const pfad = ordner ? `${ordner}/${e.name}` : e.name
      if (istVerborgen(e.name)) return []
      if (e.isDirectory()) return [{ pfad, art: 'ordner', geaendert: 0, groesse: 0 }, ...(await erfasse(wurzel, pfad))]
      if (!e.isFile()) return []
      const s = await stat(join(wurzel, pfad)).catch(() => null)
      return s ? [{ pfad, art: dateiart(pfad), geaendert: s.mtimeMs, groesse: s.size }] : []
    })
  )
  return teile.flat()
}

export function vergleiche(alt: readonly Eintrag[], neu: readonly Eintrag[]): string[] {
  const rest = new Map(alt.map((e) => [e.pfad, e]))
  const betroffen: string[] = []
  for (const e of neu) {
    const vorher = rest.get(e.pfad)
    rest.delete(e.pfad)
    if (!vorher || vorher.geaendert !== e.geaendert || vorher.groesse !== e.groesse) betroffen.push(e.pfad)
  }
  return [...betroffen, ...rest.keys()]
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/**
 * Nach jeder neuen Version fragt macOS einmal, ob die App auf den Schreibtisch darf.
 * Solange die Frage offen ist, bricht das Lesen mit EINTR ab. Dann wird es wieder versucht.
 */
export async function warteAufZugriff<T>(lies: () => Promise<T> | T, abstand = 300): Promise<T> {
  for (;;) {
    try {
      return await lies()
    } catch (fehler) {
      if ((fehler as NodeJS.ErrnoException).code !== 'EINTR') throw fehler
      await pause(abstand)
    }
  }
}

/** Hält den Bestand aktuell und meldet Änderungen von Obsidian, Claude Code oder Finder. */
export class Bestand {
  eintraege: Eintrag[] = []
  private waechter: FSWatcher | null = null
  private timer: NodeJS.Timeout | null = null
  private nachlauf: NodeJS.Timeout | null = null
  private laeuft = false
  private nochmal = false
  private gestartet = false

  constructor(
    readonly wurzel: string,
    private readonly melde: (aenderung: VaultAenderung) => void
  ) {}

  /** Darf nach einem Fehler noch einmal aufgerufen werden. */
  async starte(): Promise<void> {
    // Erst lesen, dann überwachen: watch würde das Fenster blockieren, solange macOS fragt.
    await warteAufZugriff(() => readdir(this.wurzel))
    this.waechter ??= await warteAufZugriff(() => this.ueberwache())
    this.eintraege = await warteAufZugriff(() => erfasse(this.wurzel))
    this.gestartet = true
    // macOS meldet Änderungen erst kurz nach dem Anmelden. Was dazwischen passiert, findet dieser Abgleich.
    this.nachlauf = setTimeout(() => void this.gleicheAb(), 1000)
  }

  private ueberwache(): FSWatcher {
    const waechter = watch(this.wurzel, { recursive: true }, (_, datei) => {
      if (datei && istVerborgen(datei)) return
      // Kurz sammeln: Ein Speichervorgang löst meist mehrere Meldungen aus.
      this.timer ??= setTimeout(() => {
        this.timer = null
        void this.gleicheAb()
      }, 60)
    })
    waechter.on('error', (fehler) => console.error('Überwachung gestört', fehler))
    return waechter
  }

  /** Vergleicht mit der Platte. Läuft auch beim Zurückkehren ins Fenster, falls eine Meldung fehlte. */
  async gleicheAb(): Promise<void> {
    if (!this.gestartet) return
    if (this.laeuft) {
      this.nochmal = true
      return
    }
    this.laeuft = true
    try {
      do {
        this.nochmal = false
        const neu = await erfasse(this.wurzel)
        const betroffen = vergleiche(this.eintraege, neu)
        this.eintraege = neu
        if (betroffen.length) this.melde({ eintraege: neu, betroffen })
      } while (this.nochmal)
    } catch (fehler) {
      console.error('Vault nicht lesbar', fehler)
    } finally {
      this.laeuft = false
    }
  }

  beende(): void {
    this.waechter?.close()
    if (this.timer) clearTimeout(this.timer)
    if (this.nachlauf) clearTimeout(this.nachlauf)
  }
}
