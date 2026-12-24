import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, open, readdir, readFile, rename, rm, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { istTagebuch } from '../../shared/aufbau'
import { istVorlage } from '../../shared/vorlagen'
import { dateiart, dateiname, ordnerVon } from '../../shared/pfad'
import type { GeleseneNotiz, Speicherergebnis } from '../../shared/schnittstelle'
import { sichererPfad } from './sperre'

const AUFHEBEN_TAGE = 14
const kopiere = promisify(execFile)

const pruefsumme = (daten: Uint8Array): string => createHash('sha256').update(daten).digest('hex')
const fehlt = (fehler: unknown): boolean => (fehler as NodeJS.ErrnoException).code === 'ENOENT'
const zwei = (n: number): string => String(n).padStart(2, '0')
const tagesname = (d: Date): string => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`

export function entschluessele(daten: Uint8Array): GeleseneNotiz {
  const version = pruefsumme(daten)
  let roh: string
  try {
    roh = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(daten)
  } catch {
    // Kein sauberes UTF-8: anzeigen ja, aber Speichern würde Zeichen zerstören.
    return { text: new TextDecoder().decode(daten).replace(/\r\n?/g, '\n'), version, schreibbar: false }
  }
  if (!roh.includes('\r')) return { text: roh, version, schreibbar: true }
  const text = roh.replaceAll('\r\n', '\n')
  // Gemischte Zeilenenden ließen sich nicht unverändert zurückschreiben.
  const einheitlich = !text.includes('\r') && text.replaceAll('\n', '\r\n') === roh
  return { text: text.replaceAll('\r', '\n'), version, schreibbar: einheitlich }
}

/**
 * Einzige Stelle der App, die Notizen verändert.
 * Reihenfolge: Konflikt prüfen, sichern, in eine zweite Datei schreiben, nochmal prüfen, ersetzen.
 */
export class Ablage {
  private kette: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly wurzel: string,
    private readonly sicherungen: string,
    private readonly jetzt: () => Date = () => new Date()
  ) {}

  /** Lesen und Schreiben laufen streng nacheinander. */
  private nacheinander<T>(arbeit: () => Promise<T>): Promise<T> {
    const ergebnis = this.kette.then(arbeit)
    this.kette = ergebnis.catch(() => undefined)
    return ergebnis
  }

  private async notizpfad(pfad: unknown): Promise<string> {
    const echt = await sichererPfad(this.wurzel, pfad)
    if (dateiart(echt) !== 'notiz') throw new Error('Keine Notiz')
    return echt
  }

  lies(pfad: string): Promise<GeleseneNotiz | null> {
    return this.nacheinander(async () => {
      try {
        return entschluessele(await readFile(await this.notizpfad(pfad)))
      } catch (fehler) {
        if (fehlt(fehler)) return null
        throw fehler
      }
    })
  }

  /**
   * @param basis Version, auf der die Änderung beruht. null heißt: Die Datei darf es nicht geben.
   * @param sichereImmer Nach einem Konflikt: die Fassung, die ersetzt wird, auf jeden Fall aufheben.
   */
  speichere(pfad: string, text: string, basis: string | null, sichereImmer = false): Promise<Speicherergebnis> {
    return this.nacheinander(async () => {
      if (typeof text !== 'string' || (basis !== null && typeof basis !== 'string')) throw new Error('Ungültige Daten')
      if (basis === null) return this.legeAn(pfad, text)

      let ziel: string
      let vorher: Buffer
      try {
        ziel = await this.notizpfad(pfad)
        vorher = await readFile(ziel)
      } catch (fehler) {
        if (fehlt(fehler)) return { art: 'konflikt', fremd: null }
        throw fehler
      }
      const stand = entschluessele(vorher)
      if (stand.version !== basis) {
        return stand.schreibbar && stand.text === text
          ? { art: 'gespeichert', version: stand.version }
          : { art: 'konflikt', fremd: stand }
      }
      if (!stand.schreibbar) throw new Error('Diese Datei lässt sich nur lesen')
      if (stand.text === text) return { art: 'gespeichert', version: basis }

      // Ist es die erste Änderung heute, reicht die normale Sicherung.
      if (!(await this.sichere(pfad, vorher, false)) && sichereImmer) await this.sichere(pfad, vorher, true)

      const daten = Buffer.from(vorher.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text, 'utf8')
      const zwischen = join(dirname(ziel), `.vaultwerk-${randomUUID()}.tmp`)
      try {
        // Kopie statt neuer Datei, damit Rechte, Erstelldatum und Finder-Etiketten erhalten bleiben.
        // Mit cp, weil copyFile von Node die Etiketten verliert.
        await kopiere('/bin/cp', ['-c', '-p', ziel, zwischen])
        // macOS zieht das Erstelldatum mit, wenn das Änderungsdatum davor liegt.
        const { birthtime } = await stat(ziel)
        await utimes(zwischen, birthtime, birthtime)
        const griff = await open(zwischen, 'r+')
        try {
          await griff.truncate(0)
          await griff.writeFile(daten)
          await griff.sync()
        } finally {
          await griff.close()
        }
        await this.vorErsetzen()
        // Hat in der Zwischenzeit jemand anderes gespeichert?
        const jetzt = await readFile(ziel).catch((fehler: unknown) => {
          if (fehlt(fehler)) return null
          throw fehler
        })
        if (!jetzt || pruefsumme(jetzt) !== basis) {
          await unlink(zwischen)
          return { art: 'konflikt', fremd: jetzt && entschluessele(jetzt) }
        }
        await rename(zwischen, ziel)
      } catch (fehler) {
        await unlink(zwischen).catch(() => undefined)
        throw fehler
      }
      return { art: 'gespeichert', version: pruefsumme(daten) }
    })
  }

  /** Nur für Tests: Stelle direkt vor dem Ersetzen */
  protected async vorErsetzen(): Promise<void> {}

  private async legeAn(pfad: string, text: string): Promise<Speicherergebnis> {
    const ordner = ordnerVon(pfad)
    const name = dateiname(pfad)
    if (!name || name.startsWith('.') || dateiart(name) !== 'notiz') throw new Error('Pfad nicht erlaubt')
    if (istTagebuch(pfad)) {
      // Der Projektordner muss schon da sein.
      const projekt = await sichererPfad(this.wurzel, ordnerVon(ordner))
      await mkdir(join(projekt, dateiname(ordner))).catch((fehler: NodeJS.ErrnoException) => {
        if (fehler.code !== 'EEXIST') throw fehler
      })
    }
    // Der Ordner für Vorlagen entsteht mit der ersten, alles darüber muss es geben.
    if (istVorlage(pfad)) {
      const oben = ordnerVon(ordner)
      await mkdir(join(oben ? await sichererPfad(this.wurzel, oben) : this.wurzel, dateiname(ordner))).catch((fehler: NodeJS.ErrnoException) => {
        if (fehler.code !== 'EEXIST') throw fehler
      })
    }
    const ziel = join(ordner ? await sichererPfad(this.wurzel, ordner) : this.wurzel, name)
    const daten = Buffer.from(text, 'utf8')
    try {
      await writeFile(ziel, daten, { flag: 'wx' })
    } catch (fehler) {
      if ((fehler as NodeJS.ErrnoException).code !== 'EEXIST') throw fehler
      return { art: 'konflikt', fremd: entschluessele(await readFile(await this.notizpfad(pfad))) }
    }
    return { art: 'gespeichert', version: pruefsumme(daten) }
  }

  /** Hebt eine Fassung auf, die beim Lösen eines Konflikts verworfen wird. */
  hebeAuf(pfad: string, text: string): Promise<void> {
    return this.nacheinander(async () => void (await this.sichere(pfad, Buffer.from(text, 'utf8'), true)))
  }

  /** Erste Änderung am Tag: Original ablegen. Mit immer: zusätzliche Fassung mit Uhrzeit. false: heute schon gesichert */
  private async sichere(pfad: string, daten: Uint8Array, immer: boolean): Promise<boolean> {
    const d = this.jetzt()
    const tag = join(this.sicherungen, tagesname(d))
    const ziel = resolve(tag, pfad)
    if (!ziel.startsWith(tag + '/')) throw new Error('Pfad nicht erlaubt')
    const uhrzeit = `${zwei(d.getHours())}-${zwei(d.getMinutes())}-${zwei(d.getSeconds())}`
    const datei = immer
      ? join(dirname(ziel), `${basename(ziel, '.md')} (Konflikt ${uhrzeit} ${randomUUID().slice(0, 4)}).md`)
      : ziel
    await mkdir(dirname(datei), { recursive: true })
    try {
      await writeFile(datei, daten, { flag: 'wx' })
      return true
    } catch (fehler) {
      if ((fehler as NodeJS.ErrnoException).code !== 'EEXIST') throw fehler
      return false
    }
  }

  /** Entfernt Tagesordner, die älter als 14 Tage sind. Alles andere bleibt unberührt. */
  async raeumeAuf(): Promise<void> {
    const d = this.jetzt()
    const grenze = tagesname(new Date(d.getFullYear(), d.getMonth(), d.getDate() - AUFHEBEN_TAGE))
    const ordner = await readdir(this.sicherungen, { withFileTypes: true }).catch(() => [])
    for (const o of ordner) {
      if (o.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(o.name) && o.name < grenze) {
        await rm(join(this.sicherungen, o.name), { recursive: true })
      }
    }
  }
}
