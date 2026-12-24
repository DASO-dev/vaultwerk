import { execFileSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { legeProjektAn, pruefePlatz } from '../src/main/anlegen'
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
    expect(await pruefePlatz(vault, join(basis, 'fehlt'), 'Neu', 'neu')).toContain('fehlt')
    expect(await pruefePlatz(join(basis, 'fehlt'), code, 'Neu', 'neu')).toContain('02 Projekte')
    expect(await pruefePlatz(vault, code, 'Neu', 'neu')).toBe('')
  })
})
