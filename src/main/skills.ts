import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import { istSkillAn, mitSkill, skillbeschreibung, SKILLNAME, type Skill, type Skilldatei, type Skillergebnis, type Skillinhalt } from '../shared/skills'
import { t } from '../shared/sprache'
import type { Ablagefach } from './einstellungen'

const FACH = 'skills'
const DATEIEN = 60
const GROESSE = 1_000_000

interface Umfeld {
  /** ~/.claude, bei Prüfungen ein eigener Ordner */
  claude: string
  fach: Ablagefach
  /** Legt einen Ordner in den Papierkorb, damit nichts endgültig weg ist. */
  papierkorb: (pfad: string) => Promise<void>
}

const fehler = (text: string): { art: 'fehler'; text: string } => ({ art: 'fehler', text })
const fehlt = (e: unknown): boolean => (e as NodeJS.ErrnoException).code === 'ENOENT'

/** Einstellungen von Claude Code. {} ohne Datei, null wenn sie beschädigt ist */
async function liesJson(datei: string): Promise<Record<string, unknown> | null> {
  try {
    const wert: unknown = JSON.parse(await readFile(datei, 'utf8'))
    return wert && typeof wert === 'object' && !Array.isArray(wert) ? (wert as Record<string, unknown>) : null
  } catch (e) {
    return fehlt(e) ? {} : null
  }
}

/** Liest einen Skill samt allen Dateien. Wirft mit einem verständlichen Satz, wenn etwas nicht passt. */
export async function liesSkillordner(ordner: string): Promise<Skillinhalt> {
  const wurzel = await realpath(ordner)
  const name = basename(wurzel)
  if (!SKILLNAME.test(name)) throw new Error(t('skills.nameFalsch', { name }))
  const dateien: Skilldatei[] = []
  let groesse = 0
  const lies = async (ort: string): Promise<void> => {
    for (const e of await readdir(ort, { withFileTypes: true })) {
      const pfad = join(ort, e.name)
      if (e.name === '.DS_Store' || e.name === '.git') continue
      if (e.isDirectory()) {
        await lies(pfad)
        continue
      }
      // Eine Verknüpfung könnte auf etwas zeigen, das nicht dazugehört.
      if (!e.isFile()) throw new Error(t('skills.verknuepfung', { name: relative(wurzel, pfad) }))
      groesse += (await stat(pfad)).size
      if (dateien.length >= DATEIEN || groesse > GROESSE) throw new Error(t('skills.zuGross'))
      const daten = await readFile(pfad)
      // Was sich nicht als Text zeigen lässt, kann auch niemand prüfen.
      if (daten.includes(0)) throw new Error(t('skills.keinText', { name: relative(wurzel, pfad) }))
      dateien.push({ pfad: relative(wurzel, pfad), text: daten.toString('utf8') })
    }
  }
  await lies(wurzel)
  const kopf = dateien.find((d) => d.pfad === 'SKILL.md')
  if (!kopf) throw new Error(t('skills.keinSkill'))
  dateien.sort((a, b) => Number(b === kopf) - Number(a === kopf) || a.pfad.localeCompare(b.pfad))
  return { name, beschreibung: skillbeschreibung(kopf.text), dateien }
}

/** Skills von Claude Code: ansehen, pro Projekt schalten, hinzufügen. Geschaltet wird wie mit /skills im Terminal. */
export class Skills {
  constructor(private readonly umfeld: Umfeld) {}

  private ort(code: string | null): string {
    return join(code ? join(code, '.claude') : this.umfeld.claude, 'skills')
  }

  private async eigenePfade(): Promise<string[]> {
    const wert = await this.umfeld.fach.lies(FACH)
    return Array.isArray(wert) ? wert.filter((p): p is string => typeof p === 'string') : []
  }

  /** code: Code-Ordner des Projekts, null nur für die allgemeinen */
  async liste(code: string | null): Promise<Skill[]> {
    const vonHier = new Set(await this.eigenePfade())
    const einstellungen = await Promise.all([
      liesJson(join(this.umfeld.claude, 'settings.json')),
      ...(code ? [liesJson(join(code, '.claude/settings.json')), liesJson(join(code, '.claude/settings.local.json'))] : [])
    ])
    const aus = async (ort: Skill['ort'], ordner: string): Promise<Skill[]> => {
      const namen = await readdir(ordner).catch(() => [])
      const alle = await Promise.all(
        namen.map(async (name): Promise<Skill[]> => {
          const text = SKILLNAME.test(name) ? await readFile(join(ordner, name, 'SKILL.md'), 'utf8').catch(() => null) : null
          return text === null ? [] : [{ name, ort, beschreibung: skillbeschreibung(text), an: istSkillAn(name, ...einstellungen), vonHier: vonHier.has(join(ordner, name)) }]
        })
      )
      return alle.flat().sort((a, b) => a.name.localeCompare(b.name))
    }
    return [...(code ? await aus('projekt', this.ort(code)) : []), ...(await aus('alle', this.ort(null)))]
  }

  /** Ganzer Inhalt eines vorhandenen Skills */
  async lies(code: string | null, name: string): Promise<Skillinhalt> {
    if (!SKILLNAME.test(name)) throw new Error('Ungültiger Name')
    return liesSkillordner(join(this.ort(code), name))
  }

  async schalte(code: string, name: string, an: boolean): Promise<Skillergebnis> {
    if (!SKILLNAME.test(name)) return fehler(t('skills.nameFalsch', { name }))
    const datei = join(code, '.claude/settings.local.json')
    const [allgemein, projekt, eigene] = await Promise.all([liesJson(join(this.umfeld.claude, 'settings.json')), liesJson(join(code, '.claude/settings.json')), liesJson(datei)])
    // Eine beschädigte Datei wird nie überschrieben, darin könnten Freigaben stehen.
    if (!eigene) return fehler(t('skills.einstellungenKaputt'))
    const neu = mitSkill(eigene, name, an, allgemein, projekt)
    await mkdir(dirname(datei), { recursive: true })
    const zwischen = `${datei}.${randomUUID().slice(0, 8)}.tmp`
    await writeFile(zwischen, `${JSON.stringify(neu, null, 2)}\n`)
    await rename(zwischen, datei)
    await this.haltAusGit(code)
    return { art: 'gut' }
  }

  /** Eigene Einstellungen gehören nicht ins Projekt. Claude Code trägt sie genauso nur für diesen Mac aus. */
  private async haltAusGit(code: string): Promise<void> {
    const zeile = '**/.claude/settings.local.json'
    const datei = join(code, '.git/info/exclude')
    const text = await readFile(datei, 'utf8').catch(() => null)
    if (text === null || text.split('\n').some((z) => z.trim() === zeile)) return
    await writeFile(datei, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${zeile}\n`).catch(() => undefined)
  }

  /** Schreibt genau das, was vorher gezeigt wurde. Vorhandenes bleibt unberührt. */
  async fuegeHinzu(code: string | null, inhalt: Skillinhalt): Promise<Skillergebnis> {
    const { name, dateien } = inhalt
    if (!SKILLNAME.test(name) || !dateien.some((d) => d.pfad === 'SKILL.md') || dateien.length > DATEIEN) return fehler(t('skills.keinSkill'))
    if (dateien.some((d) => !d.pfad || d.pfad.startsWith('/') || d.pfad.split('/').some((x) => !x || x === '..' || x === '.'))) return fehler(t('skills.keinSkill'))
    const ziel = join(this.ort(code), name)
    if (await lstat(ziel).then(() => true, () => false)) return fehler(t('skills.gibtEsSchon', { name }))
    // Erst vollständig daneben, dann in einem Schritt an seinen Platz
    const zwischen = join(this.ort(code), `.${name}-${randomUUID().slice(0, 8)}`)
    try {
      for (const d of dateien) {
        await mkdir(dirname(join(zwischen, d.pfad)), { recursive: true })
        await writeFile(join(zwischen, d.pfad), d.text)
      }
      await rename(zwischen, ziel)
    } catch (e) {
      await rm(zwischen, { recursive: true, force: true })
      throw e
    }
    await this.umfeld.fach.setze(FACH, [...new Set([...(await this.eigenePfade()), ziel])])
    return { art: 'gut' }
  }

  /** Nur was über die App dazukam. Es landet im Papierkorb. */
  async entferne(code: string | null, name: string): Promise<Skillergebnis> {
    const ziel = join(this.ort(code), name)
    const pfade = await this.eigenePfade()
    if (!SKILLNAME.test(name) || !pfade.includes(ziel)) return fehler(t('skills.nichtVonHier'))
    await this.umfeld.papierkorb(ziel)
    await this.umfeld.fach.setze(FACH, pfade.filter((p) => p !== ziel))
    return { art: 'gut' }
  }
}
