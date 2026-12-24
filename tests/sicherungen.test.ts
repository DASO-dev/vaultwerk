import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Ablage } from '../src/main/vault/ablage'
import { listeSicherungen, liesSicherung } from '../src/main/vault/sicherungen'
import { nachNotiz, staendeVon, zerlegeSicherung } from '../src/shared/sicherungen'

let basis = ''
let ordner = ''
let jetzt = new Date(2026, 11, 22, 9, 0, 0)
let ablage: Ablage

beforeEach(async () => {
  basis = await realpath(await mkdtemp(join(tmpdir(), 'sicherungen-test-')))
  ordner = join(basis, 'backups')
  await mkdir(join(basis, 'vault/Übungen'), { recursive: true })
  await writeFile(join(basis, 'vault/Übungen/A.md'), 'eins')
  jetzt = new Date(2026, 11, 22, 9, 0, 0)
  ablage = new Ablage(join(basis, 'vault'), ordner, () => jetzt)
})
afterEach(() => rm(basis, { recursive: true }))

const speichere = async (text: string, immer = false): Promise<void> => {
  const { version } = (await ablage.lies('Übungen/A.md'))!
  expect((await ablage.speichere('Übungen/A.md', text, version, immer)).art).toBe('gespeichert')
}

describe('Sicherungen', () => {
  it('findet die Stände, die die Ablage aufhebt, neueste zuerst', async () => {
    await speichere('zwei')
    jetzt = new Date(2026, 11, 23, 8, 0, 0)
    await speichere('drei')
    jetzt = new Date(2026, 11, 23, 14, 5, 9)
    await speichere('vier', true)
    const staende = staendeVon(await listeSicherungen(ordner), 'Übungen/A.md'.normalize('NFD'))
    expect(staende.map((s) => [s.tag, s.uhrzeit])).toEqual([['2026-12-23', '14:05:09'], ['2026-12-23', ''], ['2026-12-22', '']])
    expect(await Promise.all(staende.map(async (s) => (await liesSicherung(ordner, s.id))?.text))).toEqual(['drei', 'zwei', 'eins'])
    expect(nachNotiz(staende)).toEqual([{ pfad: staende[0]!.pfad, tag: '2026-12-23', anzahl: 3 }])
    expect(await readFile(join(basis, 'vault/Übungen/A.md'), 'utf8')).toBe('vier')
  })

  it('legt beim Zurückholen als erster Änderung des Tages nur den normalen Stand ab', async () => {
    await speichere('zurückgeholt', true)
    await speichere('danach', true)
    const staende = staendeVon(await listeSicherungen(ordner), 'Übungen/A.md')
    expect(staende.map((s) => s.uhrzeit)).toEqual(['09:00:00', ''])
    expect((await liesSicherung(ordner, staende[1]!.id))?.text).toBe('eins')
  })

  it('ist ohne Sicherungen leer', async () => {
    expect(await listeSicherungen(ordner)).toEqual([])
  })

  it('liest nichts außerhalb des Ordners und folgt keinen Verknüpfungen', async () => {
    await speichere('zwei')
    await writeFile(join(basis, 'geheim.md'), 'geheim')
    await symlink(join(basis, 'geheim.md'), join(ordner, '2026-12-22/Trick.md'))
    await symlink(basis, join(ordner, '2026-12-22/Tricks'))
    expect((await listeSicherungen(ordner)).map((s) => s.pfad.normalize('NFC'))).toEqual(['Übungen/A.md'])
    for (const id of ['../geheim.md', '2026-12-22/../../geheim.md', '2026-12-22/Trick.md', '2026-12-22/Tricks/geheim.md', join(basis, 'geheim.md'), '', null, 1]) {
      expect(await liesSicherung(ordner, id), String(id)).toBeNull()
    }
  })

  it('erkennt nur eigene Namen', () => {
    expect(zerlegeSicherung('2026-12-23/A (Konflikt 14-05-09 ab12).md')).toMatchObject({ pfad: 'A.md', uhrzeit: '14:05:09' })
    expect(zerlegeSicherung('2026-12-23/B/A (Konflikt mit Jule).md')).toMatchObject({ pfad: 'B/A (Konflikt mit Jule).md', uhrzeit: '' })
    expect([zerlegeSicherung('alt/A.md'), zerlegeSicherung('2026-12-23/A.txt'), zerlegeSicherung('A.md')]).toEqual([null, null, null])
  })
})
