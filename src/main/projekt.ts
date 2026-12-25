import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { istSitzung } from '../shared/claudelauf'
import { liesKopf } from '../shared/markdown'
import type { Gitstand, Programm, Projektordner } from '../shared/schnittstelle'
import { t } from '../shared/sprache'
import { findeGit } from './git'

const VSCODE = 'Visual Studio Code'

function fuehreAus(programm: string, argumente: string[], ordner?: string): Promise<string> {
  return new Promise((fertig, fehler) => {
    execFile(
      programm,
      argumente,
      { cwd: ordner, timeout: 8000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } },
      (e, ausgabe) => (e ? fehler(e) : fertig(ausgabe))
    )
  })
}

/** Nur lesende Befehle. Ohne Sperrdateien und ohne Programme aus der Git-Konfiguration des Ordners. */
const rufeGit = (programm: string, ordner: string, ...befehl: string[]): Promise<string> =>
  fuehreAus(programm, ['--no-pager', '-c', 'core.fsmonitor=false', ...befehl], ordner)

/** Wert von code: aus den Eigenschaften, leer wenn er fehlt */
export function codeAus(text: string): string {
  const wert = liesKopf(text).eigenschaften.find((e) => e.name === 'code')?.wert
  return typeof wert === 'string' ? wert.trim() : ''
}

/** Echter Pfad des Code-Ordners. null, wenn es ihn nicht gibt oder er nicht im Benutzerordner liegt. */
export async function findeOrdner(code: string, heim = homedir()): Promise<string | null> {
  const pfad = code === '~' || code.startsWith('~/') ? join(heim, code.slice(1)) : code
  if (!pfad.startsWith('/')) return null
  try {
    const [echt, echtesHeim] = await Promise.all([realpath(pfad), realpath(heim)])
    return echt.startsWith(echtesHeim + sep) && (await stat(echt)).isDirectory() ? echt : null
  } catch {
    return null
  }
}

/** null, wenn der Ordner kein Git-Projekt ist oder Git auf diesem Mac fehlt */
export async function liesGit(ordner: string): Promise<Gitstand | null> {
  const programm = await findeGit()
  if (!programm) return null
  /**
   * In .git/config eines kopierten Ordners können Filter stehen, das sind Programme, die git beim Vergleichen startet.
   * Das Lesen der Einstellungen startet noch nichts. Jeder Filter von dort wird danach ausgeschaltet.
   */
  const eigene = await rufeGit(programm, ordner, 'config', '--local', '--includes', '--name-only', '--get-regexp', '^filter\\.').catch(() => '')
  const filter = [...new Set(eigene.split('\n').flatMap((z) => /^(filter\..+)\.[^.]+$/.exec(z.trim())?.[1] ?? []))]
  const aus = ['core.hooksPath=/dev/null', ...filter.flatMap((f) => [`${f}.clean=`, `${f}.smudge=`, `${f}.process=`, `${f}.required=false`])].flatMap((x) => ['-c', x])
  const git = (...befehl: string[]): Promise<string> => rufeGit(programm, ordner, ...aus, ...befehl)
  try {
    const [zweig, status, log] = await Promise.all([
      git('branch', '--show-current'),
      git('status', '--porcelain', '--ignore-submodules=all'),
      // Ohne ersten Commit schlägt log fehl.
      git('log', '-5', '--no-show-signature', '--format=%h%x1f%cI%x1f%s').catch(() => '')
    ])
    return {
      zweig: zweig.trim(),
      geaendert: status.split('\n').filter(Boolean).length,
      commits: log
        .split('\n')
        .filter(Boolean)
        .map((zeile) => {
          const [kennung = '', datum = '', text = ''] = zeile.split('\x1f')
          return { kennung, datum, text }
        })
    }
  } catch {
    return null
  }
}

const hatVsCode = (): boolean =>
  ['/Applications', join(homedir(), 'Applications')].some((o) => existsSync(join(o, `${VSCODE}.app`)))

export async function liesProjektordner(notiz: string): Promise<Projektordner | null> {
  const code = codeAus(await readFile(notiz, 'utf8'))
  if (!code) return null
  const ordner = await findeOrdner(code)
  const git = ordner ? await liesGit(ordner) : null
  const gitFehlt = !!ordner && !git && existsSync(join(ordner, '.git')) && !(await findeGit())
  return { code, gefunden: !!ordner, git, gitFehlt, vsCode: hatVsCode() }
}

/** Für die Shell in Anführungszeichen, auch wenn selbst welche vorkommen */
const alsText = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`

/** Skript, das im Terminal in den Ordner wechselt und Claude Code startet. Danach bleibt die Shell offen. */
export function claudeSkript(ordner: string, sitzung = ''): string {
  if (sitzung && !istSitzung(sitzung)) throw new Error('Keine Sitzung')
  const sicher = alsText(ordner)
  return `#!/bin/zsh -il
cd -- ${sicher} || exit 1
# Direkt nach dem Installieren kennt die Shell den Ordner von Claude Code oft noch nicht.
path+=(~/.local/bin /opt/homebrew/bin /usr/local/bin)
clear
if command -v claude >/dev/null; then
  claude${sitzung && ` --resume ${sitzung}`}
else
  echo ${alsText(t('terminal.claudeFehlt'))}
fi
exec /bin/zsh -il
`
}

export const zeigeTerminal = async (): Promise<void> => void (await fuehreAus('/usr/bin/open', ['-a', 'Terminal']))

export async function oeffneTerminal(ordner: string, ablage: string, sitzung = ''): Promise<void> {
  await mkdir(ablage, { recursive: true })
  const datei = join(ablage, 'Claude Code.command')
  await writeFile(datei, claudeSkript(ordner, sitzung), { mode: 0o700 })
  await fuehreAus('/usr/bin/open', ['-a', 'Terminal', datei])
}

/** Führt durch die Anmeldung von Claude Code. programm ist der gefundene Pfad. */
export const anmeldeSkript = (programm: string): string => `#!/bin/zsh -il
clear
echo ${alsText(t('terminal.browser'))}
echo
${alsText(programm)} auth login
echo
echo ${alsText(t('terminal.fertig'))}
`

export async function oeffneAnmeldung(programm: string, ablage: string): Promise<void> {
  await mkdir(ablage, { recursive: true })
  const datei = join(ablage, 'Claude anmelden.command')
  await writeFile(datei, anmeldeSkript(programm), { mode: 0o700 })
  await fuehreAus('/usr/bin/open', ['-a', 'Terminal', datei])
}

/** "~/Developer/app" für die Notiz. null, wenn der Ordner nicht im Benutzerordner liegt */
export async function alsCode(ordner: string, heim = homedir()): Promise<string | null> {
  const echt = await findeOrdner(ordner, heim)
  return echt && `~${echt.slice((await realpath(heim)).length)}`
}

/** Öffnet den Code-Ordner der Notiz im gewünschten Programm. */
export async function starteProgramm(notiz: string, programm: Programm, ablage: string): Promise<void> {
  const code = codeAus(await readFile(notiz, 'utf8'))
  if (!code && programm === 'finder') return void (await fuehreAus('/usr/bin/open', ['-R', notiz]))
  const ordner = await findeOrdner(code)
  if (!ordner) throw new Error('Ordner nicht gefunden')
  if (programm === 'finder') await fuehreAus('/usr/bin/open', ['-a', 'Finder', ordner])
  else if (programm === 'vscode') await fuehreAus('/usr/bin/open', ['-a', VSCODE, ordner])
  else if (programm === 'claude') {
    await oeffneTerminal(ordner, ablage)
  } else throw new Error('Unbekanntes Programm')
}
