import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { join } from 'node:path'

const WEITERE = ['/opt/homebrew/bin/git', '/usr/local/bin/git']

const entwicklerordner = (): Promise<string> =>
  new Promise((fertig) => execFile('/usr/bin/xcode-select', ['-p'], { timeout: 4000 }, (e, aus) => fertig(e ? '' : aus.trim())))

/**
 * Echtes Git auf diesem Mac, null ohne.
 * /usr/bin/git ist nur ein Platzhalter von Apple: Ohne Entwicklerwerkzeuge öffnet jeder Aufruf ein Fenster, das sie
 * installieren will. Deshalb wird er nie gestartet.
 */
export async function findeGit(ordner: () => Promise<string> = entwicklerordner, weitere: readonly string[] = WEITERE): Promise<string | null> {
  const werkzeuge = await ordner()
  for (const pfad of [...(werkzeuge ? [join(werkzeuge, 'usr/bin/git')] : []), ...weitere]) {
    if (await access(pfad, constants.X_OK).then(() => true, () => false)) return pfad
  }
  return null
}
