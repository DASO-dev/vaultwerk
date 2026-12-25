import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '../src/plugins'
import { buildIndex, buildReadme } from '../library/build.mts'
import { BIBLIOTHEK, Bibliotheksdienst } from '../src/main/bibliothek'
import { Fremdplugins, liesPluginordner, pruefePaket } from '../src/main/fremdplugins'
import { liesBibliothek } from '../src/shared/bibliothek'
import { alsPlugin, istNeuer, istPluginpfad, liesManifest, neueRechte, type Plugindatei } from '../src/shared/fremdplugins'
import { findePlugin, istAn, istVergeben, meldeAb, setzePluginstaende } from '../src/shared/plugins'
import { gehtAlsSkillname } from '../src/shared/skills'
import { alleTexte, setzeSprache } from '../src/shared/sprache'

const M = { id: 'probe', name: { de: 'Probe', en: 'Sample' }, description: 'Text', version: '1.0.0', permissions: ['notes.read'], settings: [] }
const datei = (pfad: string, inhalt: string): Plugindatei => ({ pfad, inhalt: Buffer.from(inhalt).toString('base64') })
const paket = (m: object = {}, mehr: Plugindatei[] = []) => pruefePaket([datei('plugin.json', JSON.stringify({ ...M, ...m })), datei('main.js', '1'), ...mehr], '1.26.0')
const BIB = join(__dirname, '../library')

let o = ''
beforeEach(() => (o = mkdtempSync(join(tmpdir(), 'fremd-test-'))))
afterEach(() => {
  rmSync(o, { recursive: true })
  meldeAb('probe')
  setzePluginstaende({})
  setzeSprache('de')
})

describe('Manifest', () => {
  it('nimmt nur Vollständiges mit bekannten Rechten', () => {
    expect(liesManifest(M)).toMatchObject({ id: 'probe', permissions: ['notes.read'], minApp: '1.0.0', icon: 'plugin' })
    for (const falsch of [null, [], {}, { ...M, id: '../x' }, { ...M, version: '1' }, { ...M, name: '' }, { ...M, permissions: ['notes.read', 'network'] }, { ...M, permissions: 'x' }, { ...M, settings: [{ id: 'a b', type: 'text', name: 'x' }] }]) {
      expect(liesManifest(falsch)).toBeNull()
    }
  })

  it('übersetzt sich und beginnt ausgeschaltet', () => {
    const p = alsPlugin(liesManifest(M)!)
    expect([p.name(), istAn(p), p.fremd]).toEqual(['Probe', false, true])
    setzeSprache('en')
    expect(p.name()).toBe('Sample')
  })

  it('vergleicht Versionen und Rechte', () => {
    expect([istNeuer('1.10.0', '1.9.9'), istNeuer('1.0.0', '1.0.0'), istNeuer('1.0.0', '2.0.0')]).toEqual([true, false, false])
    expect(neueRechte(['notes.read'], ['notes.read', 'notes.write'])).toEqual(['notes.write'])
    expect(['main.js', 'bilder/a.svg', '../x.js', '/x.js', 'a/../x.js', '.x.js', 'x.html', 'x.sh', 'x', 'a//b.js', 'a\\b.js'].map(istPluginpfad)).toEqual([true, true, false, false, false, false, false, false, false, false, false])
  })
})

describe('Installieren', () => {
  const ort = (): string => join(o, 'plugins')

  it('legt an, übersteht den Neustart, aktualisiert und entfernt', () => {
    const f = new Fremdplugins(ort(), '1.26.0')
    f.installiere(paket({}, [datei('alt.js', 'x')]), 'bibliothek', ['notes.read'])
    expect([findePlugin('probe')?.name(), f.datei('probe', 'main.js'), f.datei('probe', '../x.js'), f.datei('fremd', 'main.js')]).toEqual(['Probe', join(ort(), 'probe/main.js'), null, null])
    meldeAb('probe')
    const g = new Fremdplugins(ort(), '1.26.0')
    expect(g.liste()).toMatchObject([{ manifest: { id: 'probe' }, quelle: 'bibliothek' }])
    g.installiere(paket({ version: '1.1.0' }), 'bibliothek', ['notes.read'])
    expect([g.finde('probe')?.version, readdirSync(join(ort(), 'probe')).sort(), readdirSync(ort()).sort()]).toEqual(['1.1.0', ['main.js', 'plugin.json'], ['probe', 'quellen.json']])
    g.entferne('probe')
    expect([g.liste(), existsSync(join(ort(), 'probe')), istVergeben('probe')]).toEqual([[], false, false])
  })

  it('installiert nur mit genau den gezeigten Rechten und nie über Mitgeliefertes', () => {
    const f = new Fremdplugins(ort(), '1.26.0')
    expect(() => f.installiere(paket({ permissions: ['notes.read', 'notes.write'] }), 'ordner', ['notes.read'])).toThrow(/Rechte/)
    expect(() => f.installiere(paket({ id: 'ausbildung' }), 'ordner', ['notes.read'])).toThrow(/ausbildung/)
    // Auch wenn es das mitgelieferte in dieser Sprache nicht gibt.
    setzeSprache('en')
    expect(() => f.installiere(paket({ id: 'ausbildung' }), 'ordner', ['notes.read'])).toThrow(/ausbildung/)
    expect(existsSync(ort())).toBe(false)
  })

  it('lehnt Pakete ab, die nicht stimmen', () => {
    expect(() => pruefePaket([datei('plugin.json', JSON.stringify(M))], '1.26.0')).toThrow()
    expect(() => pruefePaket([datei('plugin.json', '{'), datei('main.js', '')], '1.26.0')).toThrow()
    expect(() => paket({}, [datei('../x.js', '')])).toThrow(/nicht erlaubt/)
    expect(() => paket({}, [datei('MAIN.js', '')])).toThrow()
    expect(() => paket({ minApp: '9.0.0' })).toThrow(/9\.0\.0/)
    expect(() => paket({}, [datei('x.txt', 'x'.repeat(6_000_000))])).toThrow(/groß/)
  })

  it('liest einen Ordner, aber keine Verknüpfungen, und übergeht Beschädigtes beim Start', async () => {
    mkdirSync(join(o, 'neu'))
    writeFileSync(join(o, 'neu/plugin.json'), JSON.stringify(M))
    writeFileSync(join(o, 'neu/main.js'), '1')
    expect((await liesPluginordner(join(o, 'neu'), '1.26.0')).dateien.map((d) => d.pfad).sort()).toEqual(['main.js', 'plugin.json'])
    symlinkSync('/etc/hosts', join(o, 'neu/hosts.txt'))
    await expect(liesPluginordner(join(o, 'neu'), '1.26.0')).rejects.toThrow()
    for (const [id, inhalt] of [['probe', '{'], ['anders', JSON.stringify(M)], ['ausbildung', JSON.stringify({ ...M, id: 'ausbildung' })]] as const) {
      mkdirSync(join(ort(), id), { recursive: true })
      writeFileSync(join(ort(), id, 'plugin.json'), inhalt)
    }
    expect(new Fremdplugins(ort(), '1.26.0').liste()).toEqual([])
  })
})

describe('Bibliothek', () => {
  it('ist auf dem neuesten Stand. Sonst: npm run library', () => {
    expect(readFileSync(join(BIB, 'index.json'), 'utf8')).toBe(buildIndex())
    expect(readFileSync(join(BIB, 'README.md'), 'utf8')).toBe(buildReadme())
  })

  it('liest alle eigenen Einträge ohne Verlust', () => {
    const roh = JSON.parse(readFileSync(join(BIB, 'index.json'), 'utf8')) as Record<string, unknown[]>
    const b = liesBibliothek(roh)!
    expect([b.plugins.length, b.themes.length, b.skills.length]).toEqual([roh['plugins']!.length, roh['themes']!.length, roh['skills']!.length])
    expect(b.skills.every((s) => s.beschreibung && s.autor)).toBe(true)
  })

  it('ist vollständig: Gruppe, zwei Sprachen, sparsame Rechte und gültige Namen', () => {
    const b = liesBibliothek(JSON.parse(readFileSync(join(BIB, 'index.json'), 'utf8')))!
    const gruppen = new Set(alleTexte().filter((x) => x.startsWith('gruppe.')).map((x) => x.slice(7)))
    for (const p of b.plugins) {
      const { id, name, description, category, permissions } = p.manifest
      expect([gruppen.has(category), ...['en', 'de'].flatMap((s) => [!!(name as Record<string, string>)[s], !!(description as Record<string, string>)[s]])], id).toEqual([true, true, true, true, true])
      const code = readFileSync(join(BIB, 'plugins', id, 'main.js'), 'utf8')
      // Was ein Plugin verlangt, benutzt es auch, und umgekehrt.
      expect([/notes\.(?:list|read|open|onChange)/.test(code), /notes\.(?:write|create)/.test(code)], id).toEqual([permissions.includes('notes.read'), permissions.includes('notes.write')])
      expect(code, id).not.toMatch(/innerHTML|\beval\b|new Function|https?:\/\//)
    }
    for (const s of b.skills) {
      const kopf = /^---\n([^]*?)\n---\n/.exec(readFileSync(join(BIB, 'skills', s.name, 'SKILL.md'), 'utf8'))![1]!
      expect([/^name: (.+)$/m.exec(kopf)?.[1], gruppen.has(s.gruppe), gehtAlsSkillname(s.name), !!(s.kurz as Record<string, string>)['de'], s.beschreibung.length < 1024 && !s.beschreibung.includes(': ')], s.name).toEqual([s.name, true, true, true, true])
    }
  })

  it('übergeht Einträge mit falschen Pfaden oder Prüfsummen', () => {
    const summe = 'a'.repeat(64)
    const plugin = (files: object) => ({ manifest: M, files })
    const zahl = (files: object): number => liesBibliothek({ format: 1, plugins: [plugin(files)] })!.plugins.length
    expect([zahl({ 'plugin.json': summe }), zahl({ 'plugin.json': 'x' }), zahl({ 'plugin.json': summe, '../x.js': summe }), zahl({})]).toEqual([1, 0, 0, 0])
    for (const x of [null, {}, { format: 2 }, 'x']) expect(liesBibliothek(x)).toBeNull()
  })

  it('kommt aus dem Internet, sonst aus der App, und prüft jede Datei', async () => {
    const offline = new Bibliotheksdienst(BIB, () => Promise.reject(new Error('kein Netz')))
    expect((await offline.lies()).quelle).toBe('mitgeliefert')
    expect(pruefePaket(await offline.lade('plugins', 'flashcards'), '1.26.0').manifest.id).toBe('flashcards')
    await expect(offline.lade('plugins', '../x')).rejects.toThrow()

    const gerufen: string[] = []
    let faelschen = false
    const online = new Bibliotheksdienst(BIB, async (url) => {
      gerufen.push(url)
      const daten = await readFile(join(BIB, url.slice(BIBLIOTHEK.length + 1)))
      return faelschen && url.endsWith('main.js') ? Buffer.concat([daten, Buffer.from('//')]) : daten
    })
    expect((await online.lies()).quelle).toBe('netz')
    const main = (await online.lade('plugins', 'vault-stats')).find((d) => d.pfad === 'main.js')!
    expect(createHash('sha256').update(Buffer.from(main.inhalt, 'base64')).digest('hex')).toBe((await online.lies()).plugins.find((p) => p.manifest.id === 'vault-stats')!.dateien['main.js'])
    faelschen = true
    await expect(online.lade('plugins', 'vault-stats')).rejects.toThrow(/nicht die geprüfte/)
    expect(gerufen.every((u) => u.startsWith(`${BIBLIOTHEK}/`))).toBe(true)
    expect(await new Bibliotheksdienst(join(o, 'leer'), null).lies()).toEqual({ plugins: [], themes: [], skills: [], quelle: 'mitgeliefert' })
  })
})
