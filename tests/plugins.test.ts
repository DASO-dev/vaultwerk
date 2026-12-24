import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import '../src/plugins'
import { pruefung } from '../src/plugins/ausbildung/auftrag'
import { Pluginablage } from '../src/main/pluginstaende'
import { aktivePlugins, liesPluginstaende, passendePlugins, passtZuFeld, PLUGIN_ID, plugins, pluginwert, registriere, setzePluginstaende } from '../src/shared/plugins'
import { setzeAufbau, STANDARD } from '../src/shared/aufbau'
import { eintragName, moeglicheReiter } from '../src/shared/seitenleiste'
import { setzeSprache } from '../src/shared/sprache'

afterEach(() => {
  setzePluginstaende({})
  setzeAufbau(STANDARD)
  setzeSprache('de')
})

describe('Plugins', () => {
  it('melden sich über ihren Ordner an und heißen genauso', () => {
    const ordner = readdirSync(join(__dirname, '../src/plugins'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    expect(plugins().map((p) => p.id).sort()).toEqual(ordner.sort())
    // Ohne diese Datei hätte der Reiter keine Ansicht.
    for (const o of ordner) expect(existsSync(join(__dirname, '../src/plugins', o, 'ansicht.tsx')), o).toBe(true)
  })

  it('lassen sich ausschalten, dann fehlt der Reiter', () => {
    const da = (): boolean => moeglicheReiter(() => true).includes('plugin:ausbildung')
    expect([da(), eintragName('plugin:ausbildung')]).toEqual([true, 'Ausbildung'])
    setzePluginstaende({ ausbildung: { an: false } })
    expect([da(), aktivePlugins()]).toEqual([false, []])
  })

  it('erscheinen nur, wenn der Vault ihren Ordner hat', () => {
    const da = (hat: (o: string) => boolean): string[] => passendePlugins(hat).map((p) => p.id)
    expect(da(() => true)).toContain('ausbildung')
    expect(da(() => false)).toEqual([])
    // Beim Einrichten ohne Ordner für Bereiche. Auch von Hand eingeschaltet bleibt es weg.
    setzeAufbau({ ...STANDARD, bereiche: '' })
    setzePluginstaende({ ausbildung: { an: true } })
    expect(da(() => true)).toEqual([])
  })

  it('kommen ohne Prüfungstermin aus', () => {
    expect(pruefung()).toBeNull()
    expect(pluginwert('ausbildung', 'name')).toBe('Prüfung Teil 1')
    setzePluginstaende({ ausbildung: { werte: { pruefung: '2027-03-17' } } })
    expect(pruefung()).toEqual(new Date(2027, 2, 17))
  })

  it('prüfen Kennung und Werte', () => {
    expect(['a', 'A1', '../x', 'a_b', 'ab'].map((x) => PLUGIN_ID.test(x))).toEqual([false, false, false, false, true])
    expect(() => registriere({ id: '../x', name: () => '', beschreibung: () => '', symbol: '' })).toThrow()
    const datum = { id: 'd', art: 'datum', name: 'D' } as const
    expect(['2027-02-28', '2027-02-31', '', 'morgen', 7].map((w) => passtZuFeld(datum, w))).toEqual([true, false, true, false, false])
    expect(['7288-02-27', '0026-02-27', '1999-12-31'].map((w) => passtZuFeld(datum, w))).toEqual([false, false, true])
    expect(['ja', '', 'nein'].map((w) => passtZuFeld({ ...datum, art: 'schalter' }, w))).toEqual([true, true, false])
  })

  it('lesen nur brauchbare Zustände', () => {
    expect(liesPluginstaende({ gut: { an: true, werte: { a: 'x', b: 5 } }, '../x': { an: true }, leer: null, text: 'x' })).toEqual({ gut: { an: true, werte: { a: 'x' } } })
    for (const roh of [null, [], 'x']) expect(liesPluginstaende(roh)).toEqual({})
  })
})

it('merkt sich Schalter und Werte in einer Datei', () => {
  const o = mkdtempSync(join(tmpdir(), 'plugins-test-'))
  const datei = join(o, 'daten/plugins.json')
  try {
    const a = new Pluginablage(datei)
    a.schalte('ausbildung', false)
    expect([a.setzeWert('ausbildung', 'pruefung', '2027-03-17'), a.setzeWert('ausbildung', 'pruefung', 'x'), a.setzeWert('ausbildung', 'fremd', 'x')]).toEqual([true, false, false])
    expect(() => a.schalte('gibtsnicht', true)).toThrow()
    setzePluginstaende({})
    new Pluginablage(datei)
    expect([aktivePlugins().length, pluginwert('ausbildung', 'pruefung')]).toEqual([0, '2027-03-17'])
    expect(JSON.parse(readFileSync(datei, 'utf8'))).toEqual({ ausbildung: { an: false, werte: { pruefung: '2027-03-17' } } })
    writeFileSync(datei, '{kaputt')
    new Pluginablage(datei)
    expect(aktivePlugins()).toHaveLength(1)
  } finally {
    rmSync(o, { recursive: true })
  }
})
