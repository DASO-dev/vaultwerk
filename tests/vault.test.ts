import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Bestand, erfasse, warteAufZugriff } from '../src/main/vault/bestand'
import { sichererPfad } from '../src/main/vault/sperre'
import type { VaultAenderung } from '../src/shared/schnittstelle'

let basis = ''
let vault = ''

beforeEach(async () => {
  basis = await realpath(await mkdtemp(join(tmpdir(), 'vault-test-')))
  vault = join(basis, 'vault')
  await mkdir(join(vault, 'Übungen/Leer'), { recursive: true })
  await mkdir(join(vault, '.obsidian'))
  await mkdir(join(basis, 'vault-daneben'))
  await writeFile(join(vault, 'Übungen/Prüfung.md'), 'Text')
  await writeFile(join(vault, '.obsidian/app.json'), '{}')
  await writeFile(join(basis, 'geheim.md'), 'geheim')
  await writeFile(join(basis, 'vault-daneben/x.md'), 'x')
  await symlink(join(basis, 'geheim.md'), join(vault, 'Trick.md'))
  await symlink(join(vault, '.obsidian'), join(vault, 'Trickordner'))
})
afterEach(() => rm(basis, { recursive: true }))

describe('Sperre', () => {
  it('erlaubt Notizen im Vault, auch mit Umlauten', async () => {
    expect((await sichererPfad(vault, 'Übungen/Prüfung.md')).normalize('NFC')).toBe(join(vault, 'Übungen/Prüfung.md'))
  })
  it.each([
    '../geheim.md',
    'Übungen/../../geheim.md',
    '../vault-daneben/x.md',
    '/etc/hosts',
    '.obsidian/app.json',
    'Übungen/../.obsidian/app.json',
    'Trick.md',
    'Trickordner/app.json',
    '',
    '.',
    'a\0b',
    null,
    42
  ])('lehnt %j ab', async (pfad) => {
    await expect(sichererPfad(vault, pfad)).rejects.toThrow('nicht erlaubt')
  })
})

describe('Bestand', () => {
  it('wartet, solange macOS nach dem Zugriff fragt, und gibt andere Fehler weiter', async () => {
    let versuche = 0
    const fehler = (code: string): Error => Object.assign(new Error(code), { code })
    const lies = (): string => {
      if (++versuche < 4) throw fehler('EINTR')
      return 'da'
    }
    expect(await warteAufZugriff(lies, 1)).toBe('da')
    expect(versuche).toBe(4)
    await expect(warteAufZugriff(() => Promise.reject(fehler('EPERM')), 1)).rejects.toThrow('EPERM')
  })

  it('lässt sich nach einem Fehler noch einmal starten', async () => {
    const ordner = join(vault, 'kommt-noch')
    const bestand = new Bestand(ordner, () => undefined)
    await expect(bestand.starte()).rejects.toThrow('ENOENT')
    await mkdir(ordner)
    await bestand.starte()
    expect(bestand.eintraege).toEqual([])
    bestand.beende()
  })

  it('erfasst Ordner und Dateien ohne Verborgenes und Verknüpfungen', async () => {
    const pfade = (await erfasse(vault)).map((e) => e.pfad.normalize('NFC')).sort()
    expect(pfade).toEqual(['Übungen', 'Übungen/Leer', 'Übungen/Prüfung.md'])
  })
  it('meldet einen fehlenden Vault als Fehler', async () => {
    await expect(erfasse(join(basis, 'fehlt'))).rejects.toThrow('ENOENT')
  })
  it('meldet Ändern, Anlegen, atomares Ersetzen und Löschen von außen', async () => {
    const meldungen: VaultAenderung[] = []
    const bestand = new Bestand(vault, (a) => meldungen.push(a))
    await bestand.starte()
    const warteAuf = (pfad: string): Promise<void> =>
      vi.waitFor(() => expect(meldungen.flatMap((m) => m.betroffen.map((p) => p.normalize('NFC')))).toContain(pfad), 5000)
    try {
      await writeFile(join(vault, 'Übungen/Prüfung.md'), 'Neuer Text')
      await warteAuf('Übungen/Prüfung.md')
      await writeFile(join(vault, 'Neu.md'), 'neu')
      await warteAuf('Neu.md')
      meldungen.length = 0
      await writeFile(join(basis, 'tmp'), 'ersetzt!')
      await rename(join(basis, 'tmp'), join(vault, 'Neu.md'))
      await warteAuf('Neu.md')
      meldungen.length = 0
      await rm(join(vault, 'Neu.md'))
      await warteAuf('Neu.md')
      expect(bestand.eintraege.some((e) => e.pfad === 'Neu.md')).toBe(false)
    } finally {
      bestand.beende()
    }
  }, 20_000)
})
