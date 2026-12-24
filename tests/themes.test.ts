import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { liesAussehen, liesThemetext, Themeablage } from '../src/main/themes'
import { alsVariablen, ausAkzent, ausgangstheme, bausteine, bausteinnamen, istStandardLayout, kontrast, liesLayout, liesTheme, STANDARD_LAYOUT, mitgelieferteThemes, neueKennung, schlechtLesbar, variablennamen } from '../src/shared/themes'

const gut = { ...ausgangstheme(), id: 'probe', name: 'Probe' }

describe('Themes', () => {
  it('nehmen nur Farben und Zahlen an', () => {
    expect(liesTheme({ ...gut, radius: 999, glass: -5, version: 'x', author: ' A\nB ' })).toMatchObject({ radius: 28, glass: 0, version: '1.0.0', author: 'A B' })
    const boese = 'red; background: url(https://x.y)'
    for (const falsch of [null, [], 'x', {}, { ...gut, id: '../x' }, { ...gut, id: 'vaultwerk' }, { ...gut, name: ' ' }, { ...gut, light: { ...gut.light, text: boese } }, { ...gut, dark: undefined }]) {
      expect(liesTheme(falsch)).toBeNull()
    }
    // Zusätzliches fällt weg und landet nirgends.
    expect(liesTheme({ ...gut, css: boese, light: { ...gut.light, mehr: boese } })).toEqual(gut)
    expect(JSON.stringify(alsVariablen(gut))).not.toMatch(/url|;/)
  })

  it('sind mitgeliefert, heißen wie ihre Datei und sind gut lesbar', () => {
    const dateien = readdirSync(join(__dirname, '../bibliothek/themes')).map((n) => n.replace('.json', '')).sort()
    expect(mitgelieferteThemes().map((x) => x.id).sort()).toEqual(dateien)
    for (const x of mitgelieferteThemes()) expect(schlechtLesbar(x), x.id).toEqual([])
    expect(schlechtLesbar(gut)).toEqual([])
  })

  it('kennen nur feste Bausteine, Unbekanntes wird zum Standard', () => {
    for (const roh of [undefined, null, 'x', [], { menu: 'rechts', page: 5, font: 'Comic Sans; }' }]) expect(liesLayout(roh)).toEqual(STANDARD_LAYOUT)
    expect(liesLayout({ menu: 'dock', symbols: 'letters', mehr: 'x' })).toEqual({ ...STANDARD_LAYOUT, menu: 'dock', symbols: 'letters' })
    // Ein Menü ohne Namen und ohne Symbole wäre leer.
    expect([liesLayout({ menu: 'dock', symbols: 'none' }).symbols, liesLayout({ menu: 'top', symbols: 'none' }).symbols]).toEqual(['line', 'none'])
    // Themes von früher haben noch keine Bausteine.
    const { layout: _, ...alt } = gut
    expect(liesTheme(alt)).toEqual(gut)
    expect(ausAkzent('#ff0000', { ...gut, layout: liesLayout({ page: 'list' }) }).layout.page).toBe('list')
  })

  it('haben für jeden Baustein Regeln und einen Namen', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync(join(__dirname, '../src/renderer/src/gestalt.css'), 'utf8')
    const de = JSON.parse(readFileSync(join(__dirname, '../sprachen/de.json'), 'utf8')) as Record<string, string>
    const angabe = { menu: 'menue', page: 'seite', cards: 'karten', font: 'schrift', symbols: 'symbole' }
    // Buchstaben, Dinge und „keine“ zeichnet Symbol.tsx.
    const ohneCss = ['objects', 'letters', 'none']
    for (const b of bausteinnamen) {
      for (const wert of bausteine[b]) {
        expect(de[`themes.${b}_${wert}`], `${b}_${wert}`).toBeTruthy()
        if (wert !== STANDARD_LAYOUT[b] && !ohneCss.includes(wert)) expect(css, wert).toContain(`[data-${angabe[b]}='${wert}']`)
      }
    }
    expect(mitgelieferteThemes().filter((x) => !istStandardLayout(x.layout)).map((x) => x.id)).toEqual(['control-room', 'dock', 'newspaper', 'terminal'])
  })

  it('leiten aus jeder Farbe etwas Lesbares ab', () => {
    for (const farbe of ['#ff0000', '#ffff00', '#00ff88', '#0000ff', '#808080', '#000000', '#ffffff', '#5a2d82', '#ffb43c']) {
      const x = ausAkzent(farbe, gut)
      expect(schlechtLesbar(x), farbe).toEqual([])
      expect(liesTheme(x), farbe).not.toBeNull()
    }
  })

  it('warnen vor schlechtem Kontrast', () => {
    expect(kontrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(schlechtLesbar({ ...gut, light: { ...gut.light, text: '#cccccc' } })).toEqual([{ erscheinung: 'light', was: 'text' }])
  })

  it('setzen nur Variablen, die es in design.css gibt', async () => {
    const css = (await import('node:fs')).readFileSync(join(__dirname, '../src/renderer/src/design.css'), 'utf8')
    expect(variablennamen.filter((n) => !css.includes(`${n}:`))).toEqual([])
  })

  it('bekommen eine freie Kennung', () => {
    expect([neueKennung('Mein Grün!', new Set()), neueKennung('Mein Grün!', new Set(['eigen-mein-gruen'])), neueKennung('ß', new Set())]).toEqual(['eigen-mein-gruen', 'eigen-mein-gruen-2', 'eigen-ss'])
    expect(liesTheme({ ...gut, id: neueKennung('日本', new Set()) })).not.toBeNull()
  })
})

describe('Ablage', () => {
  let o = ''
  beforeEach(() => (o = mkdtempSync(join(tmpdir(), 'themes-test-'))))
  afterEach(() => rmSync(o, { recursive: true }))

  it('speichert, findet und löscht eigene, mitgelieferte bleiben', async () => {
    const a = new Themeablage(join(o, 'themes'))
    expect([await a.eigene(), a.finde('probe'), a.finde('vaultwerk'), a.finde('../x')]).toEqual([[], null, null, null])
    await a.sichere(gut)
    writeFileSync(join(o, 'themes/kaputt.json'), '{')
    expect([await a.eigene(), a.finde('probe')]).toEqual([[gut], gut])
    await expect(a.sichere({ ...gut, id: 'forest' })).rejects.toThrow()
    await expect(a.loesche('../../x')).rejects.toThrow()
    await a.loesche('probe')
    expect([await a.eigene(), a.finde('forest')?.name]).toEqual([[], 'Forest'])
    expect([liesThemetext('x'), liesThemetext('1'.repeat(30_000))]).toEqual([null, null])
  })

  it('kommt mit fehlenden und kaputten Einstellungen zurecht', () => {
    const datei = join(o, 'e.json')
    expect(liesAussehen(datei)).toEqual({ theme: 'vaultwerk', erscheinung: 'system' })
    writeFileSync(datei, '{"theme":"../x","erscheinung":"lila"}')
    expect(liesAussehen(datei)).toEqual({ theme: 'vaultwerk', erscheinung: 'system' })
    writeFileSync(datei, '{"theme":"forest","erscheinung":"dark"}')
    expect(liesAussehen(datei)).toEqual({ theme: 'forest', erscheinung: 'dark' })
  })
})
