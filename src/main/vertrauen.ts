import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Ordnerfrage } from '../shared/vertrauen'
import type { Ablagefach } from './einstellungen'
import { findeOrdner } from './projekt'

const FACH = 'ordner'

/**
 * Ordner, in denen Claude arbeiten darf. Im Terminal fragt Claude Code das selbst. Gestartet von der App kann es nicht
 * fragen, deshalb tut es die App, einmal pro Ordner. Gemerkt wird der echte Pfad, für alle Vaults zusammen.
 */
export class Vertrauen {
  constructor(private readonly fach: Ablagefach) {}

  async liste(): Promise<string[]> {
    const wert = await this.fach.lies(FACH)
    return Array.isArray(wert) ? wert.filter((o): o is string => typeof o === 'string') : []
  }

  async gilt(ordner: string): Promise<boolean> {
    return (await this.liste()).includes(ordner)
  }

  /** false, wenn es den Ordner nicht gibt oder er nicht im Benutzerordner liegt */
  async gib(ordner: string): Promise<boolean> {
    const echt = await findeOrdner(ordner)
    if (!echt) return false
    if (!(await this.gilt(echt))) await this.fach.setze(FACH, [...(await this.liste()), echt])
    return true
  }

  async nimm(ordner: string): Promise<void> {
    await this.fach.setze(FACH, (await this.liste()).filter((o) => o !== ordner))
  }
}

const gibtEs = (pfad: string): Promise<boolean> => lstat(pfad).then(() => true, () => false)

/** Woher ein Git-Projekt kommt, ohne git zu starten. Zugangsdaten in der Adresse fallen weg. */
export function herkunftAus(konfiguration: string): string {
  const adresse = /^\s*\[remote "origin"\][^[]*?^\s*url\s*=\s*(\S+)\s*$/m.exec(konfiguration)?.[1] ?? ''
  const t = /^(?:[a-z][a-z\d+.-]*:\/\/)?(?:[^@/\s]*@)?([\w.-]+\.[a-z]{2,})(?::\d+)?[:/]([^?#\s]+?)(?:\.git)?\/?$/i.exec(adresse)
  return t ? `${t[1]}/${t[2]}`.slice(0, 120) : ''
}

/** Was jemand vor der Antwort wissen sollte. Es wird nur nachgesehen, nichts gestartet. */
export async function beschreibeOrdner(ordner: string): Promise<Ordnerfrage> {
  const [anweisungen, einstellungen, git] = await Promise.all([
    gibtEs(join(ordner, 'CLAUDE.md')),
    gibtEs(join(ordner, '.claude')),
    readFile(join(ordner, '.git/config'), 'utf8').catch(() => '')
  ])
  return { art: 'vertrauen', ordner, herkunft: herkunftAus(git.slice(0, 100_000)), anweisungen: anweisungen || einstellungen }
}
