import { execFile } from 'node:child_process'
import { lstat, mkdir, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import { dirname, join, sep } from 'node:path'
import { promisify } from 'node:util'
import { wort } from '../shared/notizwoerter'
import { aufbau } from '../shared/aufbau'
import { normal } from '../shared/pfad'
import type { Anlegeergebnis } from '../shared/schnittstelle'
import { kennungAus, pruefeName, type Projektplan } from '../shared/vorlagen'
import { sichererPfad } from './vault/sperre'
import { t } from '../shared/sprache'

const fuehreAus = promisify(execFile)

/** Nur diese Dateien entstehen im Code-Ordner. */
const codeDateien = new Set(['CLAUDE.md', '.claude/settings.json', '.gitignore'])

async function gibtEs(pfad: string): Promise<boolean> {
  try {
    await lstat(pfad)
    return true
  } catch (fehler) {
    if ((fehler as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw fehler
  }
}

/** Leer, wenn alles frei ist, sonst ein Satz für die Oberfläche. Verändert nichts. */
export async function pruefePlatz(wurzel: string, codeOrt: string, name: string, kennung: string): Promise<string> {
  const fehler = pruefeName(name)
  if (fehler) return fehler
  const projekte = await sichererPfad(wurzel, aufbau().projekte).catch(() => '')
  if (!projekte) return t('anlegen.ordnerFehlt', { ordner: aufbau().projekte || t('leiste.projekte') })
  const gesucht = normal(name)
  if ((await readdir(projekte)).some((e) => [gesucht, `${gesucht}.md`].includes(normal(e)))) {
    return t('anlegen.gibtEsSchon', { name })
  }
  if (!kennung) return ''
  if (kennung !== kennungAus(name)) return t('anlegen.codeName')
  if (!(await stat(codeOrt).catch(() => null))?.isDirectory()) return t('anlegen.codeOrtFehlt', { ordner: codeOrt })
  if (await gibtEs(join(codeOrt, kennung))) return t('anlegen.codeGibtEs', { name: kennung })
  return ''
}

/**
 * Legt ein Projekt aus einem geprüften Plan an. Überschreibt und löscht nichts.
 * Erst der Code-Ordner, zuletzt die Projektnotiz: Taucht das Projekt im Dashboard auf, ist es vollständig.
 * @param codeOrt Echter Ordner, in dem Code-Projekte liegen
 */
export async function legeProjektAn(wurzel: string, codeOrt: string, plan: Projektplan): Promise<Anlegeergebnis> {
  const problem = await pruefePlatz(wurzel, codeOrt, plan.name, plan.kennung)
  if (problem) return { art: 'fehler', text: problem, entstanden: [] }
  const [datei] = plan.vault
  if (plan.vault.length !== 1 || datei?.pfad !== `${aufbau().projekte}/${plan.name}/${plan.name}.md` || datei.pfad !== plan.notiz) {
    throw new Error('Pfad nicht erlaubt')
  }
  if (plan.code.some((d) => !codeDateien.has(d.pfad)) || !!plan.kennung !== plan.code.length > 0) throw new Error('Pfad nicht erlaubt')

  const entstanden: string[] = []
  // Ohne recursive schlägt mkdir fehl, wenn es den Ordner inzwischen doch gibt.
  const ordner = async (pfad: string): Promise<void> => {
    await mkdir(pfad)
    entstanden.push(pfad + sep)
  }
  const schreibe = async (pfad: string, text: string): Promise<void> => {
    await writeFile(pfad, text, { flag: 'wx' })
    entstanden.push(pfad)
  }

  try {
    if (plan.kennung) {
      const ziel = join(await realpath(codeOrt), plan.kennung)
      await ordner(ziel)
      for (const { pfad, text } of plan.code) {
        const voll = join(ziel, pfad)
        if (dirname(voll) !== ziel) await ordner(dirname(voll))
        await schreibe(voll, text)
      }
      // Leere Vorlage, damit keine fremden Git-Skripte in das neue Projekt kommen. Kein Commit.
      await fuehreAus('/usr/bin/git', ['init', '--quiet', '--template=', '--initial-branch=main', ziel], { timeout: 8000 })
      entstanden.push(join(ziel, '.git') + sep)
    }
    const projekt = join(await sichererPfad(wurzel, aufbau().projekte), plan.name)
    await ordner(projekt)
    await ordner(join(projekt, wort('notiz.tagebuch')))
    await schreibe(join(projekt, `${plan.name}.md`), datei.text)
    return { art: 'angelegt', notiz: plan.notiz }
  } catch (fehler) {
    console.error('Projekt nicht vollständig angelegt', fehler)
    return { art: 'fehler', text: t('anlegen.mittendrin'), entstanden }
  }
}
