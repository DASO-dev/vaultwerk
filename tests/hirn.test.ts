import { describe, expect, it } from 'vitest'
import { baueHirn, breiteAus, verlauf } from '../src/shared/hirn'
import { baueAufloeser } from '../src/shared/links'

const texte = new Map([
  ['02 Projekte/App/App.md', 'Nutzt [[Wissen A]] und [[Wissen A]]\n[[Gibt es nicht]] [[App]]'],
  ['02 Projekte/App/Tagebuch/2026-12-23 App.md', '[[App]]'],
  ['03 Bereiche/Sport/Sport.md', 'mit [[App|der App]] messen'],
  ['04 Ressourcen/KI/Wissen A.md', '[[Wissen B]]'],
  ['04 Ressourcen/KI/Wissen B.md', '[[Wissen C]]'],
  ['04 Ressourcen/KI/Wissen C.md', ''],
  ['05 Daily Notes/2026-12-23.md', '[[App]] [[Wissen C]]'],
  ['CLAUDE.md', '[[App]]']
])
const aufloesen = baueAufloeser([...texte.keys()].map((pfad) => ({ pfad, art: 'notiz', geaendert: 0, groesse: 0 })))
const zeiten: Record<string, number> = { App: 5, Sport: 1, 'Wissen A': 3 }
const hirn = baueHirn(texte, (p) => zeiten[p.split('/').pop()!.replace('.md', '')] ?? 2, aufloesen)
const nr = (name: string): number => hirn.zellen.findIndex((z) => z.name === name)

describe('Gehirn aus Notizen', () => {
  it('ordnet Zellen nach Bedeutung: Projekte vorn, Wissen hinten, Alltag im Kleinhirn', () => {
    expect(hirn.zellen).toHaveLength(7)
    const z = (name: string): number => hirn.zellen[nr(name)]!.ort[2]
    expect(z('App')).toBeGreaterThan(z('Sport'))
    expect(z('Sport')).toBeGreaterThan(z('Wissen A'))
    const tag = hirn.zellen[nr('2026-12-23')]!
    expect([tag.art, tag.thema]).toEqual(['alltag', 'Tagesnotizen'])
    expect(tag.ort[1]).toBeLessThan(-0.05)
    expect(baueHirn(texte, () => 0, aufloesen).zellen.map((x) => x.ort)).toEqual(hirn.zellen.map((x) => x.ort))
    expect(hirn.themen.map((t) => [t.name, t.zellen.length])).toEqual([['App', 2], ['Sport', 1], ['KI', 3], ['Tagesnotizen', 1]])
  })

  it('macht aus jedem Link eine Bahn mit Richtung und Satz, ohne Doppelte', () => {
    expect(hirn.bahnen.map((b) => [hirn.zellen[b.von]!.name, hirn.zellen[b.nach]!.name])).toEqual([
      ['App', 'Wissen A'],
      ['2026-12-23 App', 'App'],
      ['Sport', 'App'],
      ['Wissen A', 'Wissen B'],
      ['Wissen B', 'Wissen C'],
      ['2026-12-23', 'App'],
      ['2026-12-23', 'Wissen C']
    ])
    expect(hirn.bahnen.find((b) => b.von === nr('Sport'))!.zeile).toBe('mit der App messen')
  })

  it('breitet das Signal Stufe für Stufe aus und kennt die Richtung', () => {
    const w = breiteAus(hirn, nr('App'))
    const stufe = (name: string): number => w.stufen[nr(name)]!
    expect([stufe('App'), stufe('Wissen A'), stufe('Sport'), stufe('2026-12-23'), stufe('Wissen B')]).toEqual([0, 1, 1, 1, 2])
    // Über die Tagesnotiz geht es nicht weiter, Wissen C kommt also erst über Wissen B.
    expect(stufe('Wissen C')).toBe(3)
    const weg = w.wege.map((x) => [hirn.bahnen[x.bahn]!.zeile, x.stufe, x.gegen])
    expect(weg).toContainEqual(['Nutzt Wissen A und Wissen A', 0, false])
    expect(weg).toContainEqual(['mit der App messen', 0, true])
    expect(new Set(w.wege.map((x) => x.bahn)).size).toBe(w.wege.length)
    expect(breiteAus(hirn, 99).wege).toEqual([])
  })

  it('kennt die Reihenfolge der Bearbeitung', () => {
    const v = verlauf(hirn)
    expect(v.rang[nr('Sport')]).toBe(0)
    expect(v.rang[nr('App')]).toBe(1)
    expect(v.zeiten).toEqual([1, 2, 2, 2, 2, 3, 5])
    expect(verlauf(baueHirn(new Map(), () => 0, aufloesen)).rang).toEqual([])
  })
})
