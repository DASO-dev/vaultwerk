import { execFileSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Ablage } from '../src/main/vault/ablage'

let basis = ''
let vault = ''
let sicherungen = ''
let jetzt = new Date(2026, 11, 23, 14, 5, 9)
let ablage: Ablage

const PFAD = 'Übungen/Prüfung.md'
const ORIGINAL =
  '---\ntags: [a,   "b"]\nz: 1\na:    2\n---\n# Größe\n| Zeit | ☐ |\n| 07:00\u201107:30 | 30\u00a0min |\n[[TA\\|Text]]  \n\n\nEnde ohne Umbruch'

beforeEach(async () => {
  basis = await realpath(await mkdtemp(join(tmpdir(), 'ablage-test-')))
  vault = join(basis, 'vault')
  sicherungen = join(basis, 'backups')
  jetzt = new Date(2026, 11, 23, 14, 5, 9)
  await mkdir(join(vault, 'Übungen'), { recursive: true })
  await writeFile(join(vault, PFAD), ORIGINAL)
  ablage = new Ablage(vault, sicherungen, () => jetzt)
})
afterEach(() => rm(basis, { recursive: true }))

const platte = (pfad = PFAD): Promise<string> => readFile(join(vault, pfad), 'utf8')
const lies = async (pfad = PFAD) => (await ablage.lies(pfad))!
const gesichert = async (): Promise<string[]> =>
  (await readdir(sicherungen, { recursive: true }).catch(() => [])).filter((p) => p.endsWith('.md')).map((p) => p.normalize('NFC')).sort()

describe('Speichern', () => {
  it('legt beim ersten Eintrag nur den Tagebuch-Ordner eines vorhandenen Projekts an', async () => {
    await mkdir(join(vault, '02 Projekte/App'), { recursive: true })
    const eintrag = '02 Projekte/App/Tagebuch/2026-12-23 App.md'
    expect((await ablage.speichere(eintrag, 'x', null)).art).toBe('gespeichert')
    expect(await platte(eintrag)).toBe('x')
    expect((await ablage.speichere(eintrag, 'y', null)).art).toBe('konflikt')
    expect(await platte(eintrag)).toBe('x')
    for (const falsch of ['02 Projekte/Fehlt/Tagebuch/a.md', '02 Projekte/App/Anderes/a.md', 'Übungen/Tagebuch/a.md', '02 Projekte/../Tagebuch/a.md']) {
      await expect(ablage.speichere(falsch, 'x', null), falsch).rejects.toThrow()
    }
    expect((await readdir(join(vault, '02 Projekte'))).sort()).toEqual(['App'])
    expect(await readdir(join(vault, '02 Projekte/App'))).toEqual(['Tagebuch'])
  })

  it('ändert nur, was geändert wurde: Frontmatter, Sonderzeichen und Leerraum bleiben Byte für Byte', async () => {
    const { text, version } = await lies()
    expect(text).toBe(ORIGINAL)
    const neu = text.replace('Ende', 'Schluss')
    expect((await ablage.speichere(PFAD, neu, version)).art).toBe('gespeichert')
    expect(await platte()).toBe(ORIGINAL.replace('Ende', 'Schluss'))
  })

  it('liefert die Version für das nächste Speichern', async () => {
    let { version } = await lies()
    for (const text of ['eins', 'zwei', '']) {
      const r = await ablage.speichere(PFAD, text, version)
      expect(r.art).toBe('gespeichert')
      if (r.art === 'gespeichert') version = r.version
      expect(version).toBe((await lies()).version)
      expect(await platte()).toBe(text)
    }
  })

  it('schreibt in leere Dateien', async () => {
    await writeFile(join(vault, 'Leer.md'), '')
    const { version } = await lies('Leer.md')
    await ablage.speichere('Leer.md', 'Text', version)
    expect(await platte('Leer.md')).toBe('Text')
  })

  it('behält Rechte, Erstelldatum und Etiketten und hinterlässt keine Zwischendatei', async () => {
    const datei = join(vault, PFAD)
    await chmod(datei, 0o640)
    execFileSync('xattr', ['-w', 'test.etikett', 'rot', datei])
    // Vor Jahren angelegt, gerade erst geändert
    await utimes(datei, new Date(2020, 0, 1), new Date(2020, 0, 1))
    await writeFile(datei, ORIGINAL)
    const vorher = await stat(datei)
    expect(vorher.birthtime.getFullYear()).toBe(2020)
    await ablage.speichere(PFAD, 'neu', (await lies()).version)
    const nachher = await stat(datei)
    expect(nachher.mode).toBe(vorher.mode)
    expect(nachher.birthtimeMs).toBeCloseTo(vorher.birthtimeMs, 0)
    expect(nachher.mtimeMs).toBeGreaterThanOrEqual(vorher.mtimeMs)
    expect(execFileSync('xattr', ['-p', 'test.etikett', datei]).toString().trim()).toBe('rot')
    expect(await readdir(join(vault, 'Übungen'))).toHaveLength(1)
  })

  it('erhält Windows-Zeilenenden und BOM', async () => {
    await writeFile(join(vault, 'Win.md'), '\ufeffeins\r\nzwei\r\n')
    const { text, version, schreibbar } = await lies('Win.md')
    expect([text, schreibbar]).toEqual(['\ufeffeins\nzwei\n', true])
    await ablage.speichere('Win.md', text + 'drei', version)
    expect(await platte('Win.md')).toBe('\ufeffeins\r\nzwei\r\ndrei')
  })

  it.each([
    ['gemischte Zeilenenden', Buffer.from('a\r\nb\nc')],
    ['kein UTF-8', Buffer.from([0x47, 0x72, 0xf6, 0xdf, 0x65])]
  ])('lässt sich nur lesen: %s', async (_, daten) => {
    await writeFile(join(vault, 'Alt.md'), daten)
    const { version, schreibbar } = await lies('Alt.md')
    expect(schreibbar).toBe(false)
    await expect(ablage.speichere('Alt.md', 'neu', version)).rejects.toThrow('nur lesen')
    expect(await readFile(join(vault, 'Alt.md'))).toEqual(daten)
  })

  it('schreibgeschützte Dateien bleiben unberührt', async () => {
    await chmod(join(vault, PFAD), 0o444)
    await expect(ablage.speichere(PFAD, 'neu', (await lies()).version)).rejects.toThrow('EACCES')
    expect(await platte()).toBe(ORIGINAL)
    expect(await readdir(join(vault, 'Übungen'))).toHaveLength(1)
  })

  it.each(['../fremd.md', '.obsidian/x.md', 'Übungen/Plan.pdf', '/tmp/x.md'])('schreibt nie nach %s', async (pfad) => {
    await expect(ablage.speichere(pfad, 'x', null)).rejects.toThrow('nicht erlaubt')
    const art = await ablage.speichere(pfad, 'x', 'abc').then((r) => r.art, () => 'abgelehnt')
    expect(art).not.toBe('gespeichert')
    expect(await readdir(basis)).toEqual(['vault'])
    expect(await platte()).toBe(ORIGINAL)
  })
})

describe('Konflikt', () => {
  it('überschreibt keine fremde Änderung und liefert die andere Fassung', async () => {
    const { version } = await lies()
    await writeFile(join(vault, PFAD), 'von Obsidian')
    const r = await ablage.speichere(PFAD, 'meins', version)
    expect(r).toMatchObject({ art: 'konflikt', fremd: { text: 'von Obsidian' } })
    expect(await platte()).toBe('von Obsidian')
  })

  it('bemerkt eine Änderung auch noch direkt vor dem Ersetzen', async () => {
    class Knapp extends Ablage {
      protected override async vorErsetzen(): Promise<void> {
        await writeFile(join(vault, PFAD), 'im letzten Moment')
      }
    }
    const knapp = new Knapp(vault, sicherungen)
    const r = await knapp.speichere(PFAD, 'meins', (await lies()).version)
    expect(r).toMatchObject({ art: 'konflikt', fremd: { text: 'im letzten Moment' } })
    expect(await platte()).toBe('im letzten Moment')
    expect(await readdir(join(vault, 'Übungen'))).toHaveLength(1)
  })

  it('kein Konflikt, wenn beide dasselbe geschrieben haben', async () => {
    const { version } = await lies()
    await writeFile(join(vault, PFAD), 'gleich')
    expect((await ablage.speichere(PFAD, 'gleich', version)).art).toBe('gespeichert')
  })

  it('legt gelöschte Notizen nicht heimlich neu an', async () => {
    const { version } = await lies()
    await rm(join(vault, PFAD))
    expect(await ablage.speichere(PFAD, 'meins', version)).toEqual({ art: 'konflikt', fremd: null })
    expect(await ablage.lies(PFAD)).toBeNull()
    expect((await ablage.speichere(PFAD, 'meins', null)).art).toBe('gespeichert')
    expect(await platte()).toBe('meins')
    expect((await ablage.speichere(PFAD, 'nochmal', null)).art).toBe('konflikt')
    expect(await platte()).toBe('meins')
  })

  it('von zwei gleichzeitigen Aufträgen gewinnt nur einer', async () => {
    const { version } = await lies()
    const r = await Promise.all([ablage.speichere(PFAD, 'A', version), ablage.speichere(PFAD, 'B', version)])
    expect(r.map((e) => e.art)).toEqual(['gespeichert', 'konflikt'])
    expect(await platte()).toBe('A')
  })
})

describe('Sicherungen', () => {
  it('hebt den Stand vor der ersten Änderung des Tages auf', async () => {
    let { version } = await lies()
    for (const text of ['eins', 'zwei']) {
      const r = await ablage.speichere(PFAD, text, version)
      if (r.art === 'gespeichert') version = r.version
    }
    expect(await gesichert()).toEqual([`2026-12-23/${PFAD}`])
    expect(await readFile(join(sicherungen, '2026-12-23', PFAD), 'utf8')).toBe(ORIGINAL)
    jetzt = new Date(2026, 11, 24)
    await ablage.speichere(PFAD, 'drei', version)
    expect(await readFile(join(sicherungen, '2026-12-24', PFAD), 'utf8')).toBe('zwei')
  })

  it('speichert nicht, wenn die Sicherung scheitert', async () => {
    await writeFile(sicherungen, 'im Weg')
    await expect(ablage.speichere(PFAD, 'neu', (await lies()).version)).rejects.toThrow()
    expect(await platte()).toBe(ORIGINAL)
  })

  it('hebt bei Konflikten beide Fassungen auf', async () => {
    await ablage.speichere(PFAD, 'eins', (await lies()).version)
    await ablage.speichere(PFAD, 'zwei', (await lies()).version, true)
    await ablage.hebeAuf(PFAD, 'verworfen')
    const namen = await gesichert()
    expect(namen).toHaveLength(3)
    const inhalte = await Promise.all(namen.map((n) => readFile(join(sicherungen, n), 'utf8')))
    expect(inhalte.sort()).toEqual([ORIGINAL, 'eins', 'verworfen'].sort())
    await expect(ablage.hebeAuf('../../raus.md', 'x')).rejects.toThrow('nicht erlaubt')
  })

  it('entfernt nur Tagesordner, die älter als 14 Tage sind', async () => {
    for (const o of ['2026-12-08', '2026-12-09', '2026-12-23', 'Wichtig']) await mkdir(join(sicherungen, o), { recursive: true })
    await ablage.raeumeAuf()
    expect((await readdir(sicherungen)).sort()).toEqual(['2026-12-09', '2026-12-23', 'Wichtig'])
  })
})
