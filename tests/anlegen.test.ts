import { execFileSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { legeProjektAn, pruefePlatz } from '../src/main/anlegen'
import { findeGit } from '../src/main/git'
import { liesGit } from '../src/main/projekt'
import type { Projektplan } from '../src/shared/vorlagen'

let basis = ''
let vault = ''
let code = ''

beforeEach(async () => {
  basis = await realpath(await mkdtemp(join(tmpdir(), 'anlegen-test-')))
  vault = join(basis, 'vault')
  code = join(basis, 'code')
  await mkdir(join(vault, '02 Projekte'), { recursive: true })
  await mkdir(code)
})
afterEach(async () => {
  await chmod(join(vault, '02 Projekte'), 0o755)
  await rm(basis, { recursive: true })
})

const plan = (name = 'Büro App', kennung = 'buero-app'): Projektplan => ({
  name,
  kennung,
  notiz: `02 Projekte/${name}/${name}.md`,
  vault: [{ pfad: `02 Projekte/${name}/${name}.md`, text: 'Notiz\n' }],
  code: kennung
    ? [
        { pfad: 'CLAUDE.md', text: 'Regeln\n' },
        { pfad: '.claude/settings.json', text: '{}\n' },
        { pfad: '.gitignore', text: '.env.local\n' }
      ]
    : []
})
const alles = async (): Promise<string[]> =>
  (await readdir(basis, { recursive: true })).filter((p) => !p.includes('.git/')).map((p) => p.normalize('NFC')).sort()

describe('Projekt anlegen', () => {
  it('legt Notiz, Tagebuch und Code-Ordner mit leerem Git an', async () => {
    expect(await legeProjektAn(vault, code, plan())).toEqual({ art: 'angelegt', notiz: '02 Projekte/Büro App/Büro App.md' })
    expect(await readFile(join(vault, '02 Projekte/Büro App/Büro App.md'), 'utf8')).toBe('Notiz\n')
    expect(await readdir(join(vault, '02 Projekte/Büro App/Tagebuch'))).toEqual([])
    expect((await readdir(join(code, 'buero-app'))).sort()).toEqual(['.claude', '.git', '.gitignore', 'CLAUDE.md'])
    const git = (...b: string[]): string => execFileSync('/usr/bin/git', b, { cwd: join(code, 'buero-app'), encoding: 'utf8' }).trim()
    expect(git('branch', '--show-current')).toBe('main')
    expect(git('rev-list', '--all')).toBe('')
  })

  it('legt ohne Code nur im Vault an', async () => {
    expect((await legeProjektAn(vault, code, plan('Umbau', ''))).art).toBe('angelegt')
    expect(await readdir(code)).toEqual([])
  })

  it('verändert nichts, wenn Projekt oder Code-Ordner schon da sind', async () => {
    await writeFile(join(vault, '02 Projekte/Alt.md'), 'alt')
    await mkdir(join(vault, '02 Projekte/Ordner'))
    await mkdir(join(code, 'belegt'))
    await symlink(join(basis, 'nirgends'), join(code, 'verweis'))
    const vorher = await alles()
    for (const [name, kennung] of [['ALT', 'alt'], ['ordner', ''], ['Belegt', 'belegt'], ['Verweis', 'verweis']]) {
      const e = await legeProjektAn(vault, code, plan(name, kennung))
      expect(e, name).toMatchObject({ art: 'fehler', entstanden: [] })
      expect((e as { text: string }).text).toContain('gibt es schon')
    }
    expect(await alles()).toEqual(vorher)
  })

  it('lehnt fremde Pfade ab, bevor etwas entsteht', async () => {
    const vorher = await alles()
    const falsch: Projektplan[] = [
      { ...plan(), code: [{ pfad: '../x', text: '' }] },
      { ...plan(), code: [{ pfad: '.git/hooks/x', text: '' }] },
      { ...plan(), vault: [{ pfad: '../x.md', text: '' }] },
      { ...plan(), code: [] }
    ]
    for (const p of falsch) await expect(legeProjektAn(vault, code, p)).rejects.toThrow('nicht erlaubt')
    for (const p of [plan('../x', 'x'), plan('Büro App', '../x'), plan('Büro App', 'anders')]) {
      expect((await legeProjektAn(vault, code, p)).art).toBe('fehler')
    }
    expect(await alles()).toEqual(vorher)
  })

  it('nennt nach einem Fehler, was schon entstanden ist, und löscht nichts', async () => {
    await chmod(join(vault, '02 Projekte'), 0o555)
    const e = await legeProjektAn(vault, code, plan())
    expect(e.art).toBe('fehler')
    expect((e as { entstanden: string[] }).entstanden).toContain(join(code, 'buero-app/CLAUDE.md'))
    expect(await readFile(join(code, 'buero-app/CLAUDE.md'), 'utf8')).toBe('Regeln\n')
  })

  it('meldet fehlende Ordner', async () => {
    expect(await pruefePlatz(join(basis, 'fehlt'), code, 'Neu', 'neu')).toContain('02 Projekte')
    expect(await pruefePlatz(vault, code, 'Neu', 'neu')).toBe('')
  })
})

describe('Neuer Mac', () => {
  it('legt den Ordner für Code mit an, wenn es ihn noch nicht gibt', async () => {
    const neu = join(basis, 'Developer')
    expect(await pruefePlatz(vault, neu, 'Büro App', 'buero-app')).toBe('')
    expect(await readdir(basis)).not.toContain('Developer')
    expect((await legeProjektAn(vault, neu, plan())).art).toBe('angelegt')
    expect(await readdir(neu)).toEqual(['buero-app'])
    // Auch das zweite Projekt findet dort Platz.
    expect((await legeProjektAn(vault, neu, plan('Zweites', 'zweites'))).art).toBe('angelegt')
  })

  it('ersetzt keine Datei und keinen toten Verweis, die so heißen wie der Ordner', async () => {
    await writeFile(join(basis, 'datei'), 'x')
    await symlink(join(basis, 'nirgends'), join(basis, 'verweis'))
    for (const n of ['datei', 'verweis']) expect(await legeProjektAn(vault, join(basis, n), plan())).toMatchObject({ art: 'fehler', entstanden: [] })
    expect(await readFile(join(basis, 'datei'), 'utf8')).toBe('x')
  })

  it('legt das Projekt auch ohne Git oder mit kaputtem Git vollständig an', async () => {
    expect((await legeProjektAn(vault, code, plan(), () => Promise.resolve(null))).art).toBe('angelegt')
    expect((await legeProjektAn(vault, code, plan('Zweites', 'zweites'), () => Promise.resolve('/usr/bin/false'))).art).toBe('angelegt')
    for (const k of ['buero-app', 'zweites']) expect((await readdir(join(code, k))).sort()).toEqual(['.claude', '.gitignore', 'CLAUDE.md'])
    expect(await readFile(join(vault, '02 Projekte/Zweites/Zweites.md'), 'utf8')).toBe('Notiz\n')
    expect(await liesGit(join(code, 'zweites'))).toBeNull()
  })

  it('startet nie den Platzhalter von Apple, der ein Fenster zum Installieren öffnet', async () => {
    expect(await findeGit(() => Promise.resolve(''), [])).toBeNull()
    expect(await findeGit(() => Promise.resolve(join(basis, 'leer')), [])).toBeNull()
    expect(await findeGit()).not.toBe('/usr/bin/git')
    const quellen = (await readdir('src', { recursive: true })).filter((p) => /\.tsx?$/.test(p) && !p.endsWith('git.ts'))
    for (const p of quellen) expect(await readFile(join('src', p), 'utf8'), p).not.toContain('/usr/bin/git')
  })
})
