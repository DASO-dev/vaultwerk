import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import '../src/plugins'
import { HAUPT, Vaultliste } from '../src/main/vaults'
import { liesOrdnung, mitVersteckten, moeglicheReiter, nurSichtbare, ruecke, standardOrdnung } from '../src/shared/seitenleiste'

let o = ''
beforeEach(() => {
  o = realpathSync(mkdtempSync(join(tmpdir(), 'vaults-test-')))
  for (const v of ['brain', 'arbeit', 'brain/innen']) mkdirSync(join(o, v, '.obsidian'), { recursive: true })
  mkdirSync(join(o, 'keiner'))
})
afterEach(() => rmSync(o, { recursive: true }))
const liste = () => new Vaultliste(join(o, 'daten/vaults.json'), join(o, 'brain'))

it('beginnt mit dem ersten Vault, auch bei fehlender oder kaputter Datei', () => {
  expect(liste().aktiv).toEqual({ id: HAUPT, pfad: join(o, 'brain') })
  mkdirSync(join(o, 'daten'))
  for (const inhalt of ['{', '{"aktiv":"x","weitere":[null,{"id":"../x","pfad":"/"},{"id":7}]}', '[]', 'null']) {
    writeFileSync(join(o, 'daten/vaults.json'), inhalt)
    expect(liste().liste().map((v) => [v.id, v.aktiv])).toEqual([[HAUPT, true]])
  }
})

it('kommt beim allerersten Start ohne Vault aus und macht den gewählten zum ersten', () => {
  const datei = join(o, 'obsidian.json')
  writeFileSync(datei, JSON.stringify({ vaults: { a: { path: join(o, 'arbeit') } } }))
  const ohne = () => new Vaultliste(join(o, 'daten/vaults.json'), '', datei)
  const l = ohne()
  expect([l.aktiv, l.liste().map((v) => [v.name, v.neu])]).toEqual([null, [['arbeit', true]]])
  const id = l.uebernimm(l.liste()[0]!.id)
  l.waehle(id)
  expect([id, ohne().aktiv, ohne().liste().length]).toEqual([HAUPT, { id: HAUPT, pfad: join(o, 'arbeit') }, 1])
  // Der zweite bekommt seinen eigenen Speicher.
  expect(l.fuegeHinzu(join(o, 'brain'))).toEqual({ id: expect.stringMatching(/^[0-9a-f]{12}$/) })
  for (const haupt of ['relativ', 7, '']) {
    writeFileSync(join(o, 'daten/vaults.json'), JSON.stringify({ haupt }))
    expect(ohne().aktiv).toBeNull()
  }
})

it('nimmt nur echte Vaults auf, jeden einmal und nicht ineinander', () => {
  const l = liste()
  symlinkSync(join(o, 'brain'), join(o, 'verknuepft'))
  for (const falsch of ['keiner', 'fehlt', 'brain', 'verknuepft', 'brain/innen']) expect(l.fuegeHinzu(join(o, falsch))).toHaveProperty('fehler')
  mkdirSync(join(o, '.obsidian'))
  expect(l.fuegeHinzu(o)).toHaveProperty('fehler')
  const neu = l.fuegeHinzu(join(o, 'arbeit')) as { id: string }
  expect(neu.id).toMatch(/^[0-9a-f]{12}$/)
  expect(l.fuegeHinzu(join(o, 'arbeit'))).toHaveProperty('fehler')
  // Offen ist er erst nach dem Wechsel.
  expect(l.aktiv!.id).toBe(HAUPT)
  l.waehle(neu.id)
  expect(liste().aktiv).toEqual({ id: neu.id, pfad: join(o, 'arbeit') })
  expect(liste().liste().map((v) => [v.name, v.aktiv, v.gefunden])).toEqual([['brain', false, true], ['arbeit', true, true]])
})

it('nimmt Vaults nur aus der Liste und nie den offenen', () => {
  const l = liste()
  const { id } = l.fuegeHinzu(join(o, 'arbeit')) as { id: string }
  l.waehle(id)
  expect([l.entferne(id), l.entferne('quatsch')]).toEqual([false, false])
  l.waehle('quatsch')
  expect(l.aktiv!.id).toBe(id)
  l.waehle(HAUPT)
  expect(l.entferne(id)).toBe(true)
  expect(JSON.parse(readFileSync(join(o, 'daten/vaults.json'), 'utf8'))).toEqual({ haupt: join(o, 'brain'), aktiv: HAUPT, weitere: [] })
  expect(l.fuegeHinzu(join(o, 'arbeit'))).toEqual({ id })
  rmSync(join(o, 'arbeit'), { recursive: true })
  expect([l.kennt(id), l.kennt(HAUPT)]).toEqual([false, true])
  expect(l.liste()[1]!.gefunden).toBe(false)
})

it('nimmt auch den ersten Vault aus der Liste, seine Speicherorte bleiben für ihn frei', () => {
  const l = liste()
  const { id } = l.fuegeHinzu(join(o, 'arbeit')) as { id: string }
  l.waehle(id)
  expect(l.entferne(HAUPT)).toBe(true)
  expect(liste().liste().map((v) => v.name)).toEqual(['arbeit'])
  expect(liste().aktiv!.id).toBe(id)
  // Ein neuer bekommt eigene Speicherorte, der alte wieder seine.
  mkdirSync(join(o, 'dritter/.obsidian'), { recursive: true })
  const neu = liste()
  expect(neu.fuegeHinzu(join(o, 'dritter'))).not.toEqual({ id: HAUPT })
  expect(neu.fuegeHinzu(join(o, 'brain'))).toEqual({ id: HAUPT })
  expect(liste().liste().map((v) => v.name)).toEqual(['brain', 'arbeit', 'dritter'])
})

it('bietet Vaults aus Obsidian an, ohne sie von selbst aufzunehmen', () => {
  const datei = join(o, 'obsidian.json')
  const mit = () => new Vaultliste(join(o, 'daten/vaults.json'), join(o, 'brain'), datei)
  const neue = (l: Vaultliste) => l.liste().filter((v) => v.neu).map((v) => v.name)
  mkdirSync(join(o, 'Test/.obsidian'), { recursive: true })
  const pfade = ['Test', 'arbeit', 'brain', 'brain/innen', 'keiner', 'geloescht', 'Test'].map((p) => join(o, p))
  const inhalt = JSON.stringify({ vaults: { ...Object.fromEntries(pfade.map((path, i) => [i, { path, ts: 1, open: true }])), x: null, y: { path: 7 } } })
  writeFileSync(datei, inhalt)
  const l = mit()
  expect(neue(l)).toEqual(['arbeit', 'Test'])
  expect(existsSync(join(o, 'daten/vaults.json'))).toBe(false)
  const id = l.liste().find((v) => v.name === 'Test')!.id
  expect(l.kennt(id)).toBe(false)
  l.uebernimm('quatsch')
  l.uebernimm(id)
  l.waehle(id)
  expect([mit().aktiv!.pfad, neue(mit())]).toEqual([join(o, 'Test'), ['arbeit']])
  // Wieder aus der Liste genommen, steht er als Fund aus Obsidian da.
  l.waehle(HAUPT)
  l.entferne(id)
  expect(neue(l)).toEqual(['arbeit', 'Test'])
  expect(readFileSync(datei, 'utf8')).toBe(inhalt)
  for (const kaputt of ['{', 'null', '{"vaults":5}', '{}']) {
    writeFileSync(datei, kaputt)
    expect(neue(l)).toEqual([])
  }
})

it('zeigt nur Reiter, für die es Ordner gibt', () => {
  expect(moeglicheReiter(() => false)).toEqual(['notizen', 'erweiterungen'])
  expect(moeglicheReiter((p) => p === '02 Projekte')).toEqual(['heute', 'projekte', 'graph', 'notizen', 'erweiterungen'])
  expect(moeglicheReiter(() => true)).toHaveLength(7)
})

it('behält beim Umsortieren den Platz ausgeblendeter Reiter', () => {
  const alt = standardOrdnung()
  const sichtbar = nurSichtbare(alt, ['heute', 'projekte', 'graph', 'notizen'])
  expect(sichtbar.oben).toEqual(['heute', 'projekte', 'graph'])
  expect(mitVersteckten(alt, sichtbar)).toEqual(alt)
  const neu = mitVersteckten(alt, ruecke(sichtbar, 'graph', -1))
  expect(neu.oben).toEqual(['heute', 'alle', 'plugin:ausbildung', 'graph', 'projekte', 'dump'])
  expect(liesOrdnung(neu)).toEqual(neu)
  // Auch wenn der erste Eintrag fehlt oder der Nachbar den Block wechselt
  expect(mitVersteckten(alt, nurSichtbare(alt, ['notizen'])).oben).toHaveLength(6)
  const gewandert = mitVersteckten(alt, { oben: ['projekte', 'graph'], unten: ['heute', 'suche', 'einstellungen', 'notizen'] })
  expect([...gewandert.oben, ...gewandert.unten].sort()).toEqual([...alt.oben, ...alt.unten].sort())
})
