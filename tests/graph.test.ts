import { describe, expect, it } from 'vitest'
import { baueEbene, baueNetz, ordneAn, pruefeVorschlaege } from '../src/shared/graph'
import { baueAufloeser } from '../src/shared/links'

const A = '03 Bereiche/Ausbildung'
const texte = new Map([
  ['00 Kontext/Über mich.md', '[[App]] [[Ausbildung]]'],
  ['05 Daily Notes/2026-12-23.md', '[[App]] und [[Ausbildung]]'],
  ['02 Projekte/App/App.md', '## Ziel\nNutzt [[Woche 01]] und [[Über mich]]\nläuft mit TIA Portal\n## Verknüpfungen\n- Bereich: [[Ausbildung]]\n'],
  ['02 Projekte/App/Tagebuch/2026-12-23 App.md', ''],
  ['02 Projekte/Alt.md', '---\nstatus: abgeschlossen\n---\n[[App]]'],
  ['02 Projekte/Azubi.md', 'Ausbildung ohne Link\n```\n[[App]]\n```\n'],
  ['04 Ressourcen/TIA Portal & Industrielle Automatisierung/Notiz.md', ''],
  ['04 Ressourcen/Einzelne.md', ''],
  [`${A}/Ausbildung.md`, '[[Blätter]]'],
  [`${A}/Blätter/Blätter.md`, '[[AB 1]] [[AB 2]] [[Woche 01]]'],
  [`${A}/Blätter/Wochen/Woche 01/Woche 01.md`, 'Montag: [[AB 1|Blatt 1]] üben\n[[Blätter]]'],
  [`${A}/Blätter/Wochen/Woche 01/TA 1.md`, 'Dienstag: [[AB 1 Lösung]]'],
  [`${A}/Blätter/Wochen/Woche 02/Woche 02.md`, '## Verknüpfungen\n- [[AB 2]]\n'],
  [`${A}/Blätter/Elektro/AR 1/AB 1.md`, '[[Blätter]]'],
  [`${A}/Blätter/Elektro/AR 2/AB 2.md`, ''],
  [`${A}/Blätter/Lösungen/AB 1 Lösung.md`, '[[AB 1]]'],
  [`${A}/Blätter/Lösungen/AB 2 Lösung.md`, '']
])
const aufloesen = baueAufloeser([...texte.keys()].map((pfad) => ({ pfad, art: 'notiz', geaendert: 0, groesse: 0 })))
const netz = baueNetz(texte, (p) => (p.includes('TA 1') ? 7 : 1), aufloesen)
const kurz = (id: string): string => id.split('/').pop()!.replace('.md', '')

describe('Übersicht', () => {
  const e = baueEbene(netz, '')
  it('zeigt Themen, keine Kontext- und Tagesnotizen, nichts Abgeschlossenes', () => {
    expect(e.knoten.map((k) => [k.name, k.gruppe, k.notizen.length, k.hatTeile])).toEqual([
      ['App', 'Projekte', 2, false],
      ['Ausbildung', 'Bereiche', 9, true],
      ['Azubi', 'Projekte', 1, false],
      ['TIA Portal & Industrielle Automatisierung', 'Wissen', 1, false]
    ])
    expect(e.knoten[1]).toMatchObject({ haupt: `${A}/Ausbildung.md`, geaendert: 7 })
    expect(e.knoten[3]!.haupt).toContain('Notiz.md')
  })

  it('nennt zu jeder Verbindung die Stelle, unverlinkte Erwähnungen nur bei eindeutigen Namen', () => {
    expect(e.kanten.map((k) => [kurz(k.von), kurz(k.nach), k.staerke, k.gruende.map((g) => `${g.art}: ${g.zeile}`)])).toEqual([
      ['App', 'Ausbildung', 3, ['text: Nutzt Woche 01 und Über mich', 'liste: Bereich: Ausbildung']],
      ['App', 'TIA Portal & Industrielle Automatisierung', 1, ['erwaehnt: läuft mit TIA Portal']]
    ])
  })
})

describe('Innenansicht', () => {
  const e = baueEbene(netz, A)
  it('klappt gliedernde Ordner auf und legt Lösungen zu ihrem Blatt', () => {
    expect(e.name).toBe('Ausbildung')
    expect(e.knoten.map((k) => [kurz(k.id), k.gruppe, k.notizen.length])).toEqual([
      ['AR 1', 'Elektro', 1],
      ['AR 2', 'Elektro', 1],
      ['Woche 01', 'Wochen', 2],
      ['Woche 02', 'Wochen', 1]
    ])
    expect(e.knoten.some((k) => k.id.includes('Lösung') || k.id.endsWith('Blätter.md'))).toBe(false)
  })

  it('verbindet Wochen mit Blättern, auch über die Lösung, ohne Übersichtsnotizen', () => {
    const paare = e.kanten.map((k) => k.gruende.map((g) => g.zeile)).flat()
    expect(paare).toContain('Montag: Blatt 1 üben')
    expect(paare).toContain('Dienstag: AB 1 Lösung')
    expect(paare).not.toContain('AB 1 AB 2 Woche 01')
  })

  it('zeigt ganz unten auch verbundene Notizen von außerhalb', () => {
    const w = baueEbene(netz, `${A}/Blätter/Wochen/Woche 01`)
    expect(w.knoten.map((k) => [k.name, k.gruppe, !!k.aussen])).toEqual([
      ['TA 1', 'Darin', false],
      ['AB 1', 'Verbunden mit', true]
    ])
    expect(w.kanten).toHaveLength(1)
  })

  it('kommt mit unbekannten Pfaden zurecht', () => {
    expect(baueEbene(netz, '03 Bereiche/Gibt es nicht').name).toBe('Alle Themen')
    expect(baueEbene(baueNetz(new Map(), () => 0, aufloesen), '')).toMatchObject({ knoten: [], kanten: [] })
  })
})

describe('Anordnung', () => {
  const macheKnoten = (anzahl: number, gruppen: number, name = (i: number) => `N${i}`) =>
    Array.from({ length: anzahl }, (_, i) => ({
      id: `k${i}`, name: name(i), art: 'projekt' as const, gruppe: `g${i % gruppen}`, notizen: Array(1 + ((i * 7) % 19)).fill('x') as string[], haupt: '', geaendert: 0, hatTeile: false
    }))

  it('ist immer gleich, bleibt im Rahmen und lässt keine zwei Knoten überlappen', () => {
    for (const [anzahl, gruppen] of [[5, 3], [13, 3], [18, 3], [26, 2], [26, 1], [1, 1]] as const) {
      const knoten = macheKnoten(anzahl, gruppen)
      const kanten = knoten.slice(3).map((k, i) => ({ von: `k${i % 3}`, nach: k.id, staerke: 1 + (i % 4), gruende: [] }))
      const { orte, hoehe } = ordneAn({ knoten, kanten }, 700, 640)
      expect([...ordneAn({ knoten, kanten }, 700, 640).orte]).toEqual([...orte])
      const p = [...orte.values()]
      expect(p).toHaveLength(anzahl)
      for (const [i, a] of p.entries()) {
        expect(a.x - a.r >= 0 && a.x + a.r <= 700 && a.y - a.r > 30 && a.y + a.r <= hoehe).toBe(true)
        for (const b of p.slice(i + 1)) {
          const name = a.name === 'unten' ? 34 : 0
          expect(Math.abs(a.x - b.x) > 100 || Math.abs(a.y - b.y) >= a.r + b.r + name - 1, `${anzahl}: ${JSON.stringify([a, b])}`).toBe(true)
        }
      }
    }
    expect(ordneAn({ knoten: [], kanten: [] }, 900, 800).orte.size).toBe(0)
  })

  it('stellt Verbundenes gegenüber, lässt Wochen aber in ihrer Reihenfolge', () => {
    const wochen = macheKnoten(4, 1, (i) => `Woche 0${i + 1}`).map((k) => ({ ...k, gruppe: 'Wochen' }))
    const themen = macheKnoten(4, 1).map((k, i) => ({ ...k, id: `t${i}`, gruppe: 'Themen' }))
    const kanten = [0, 1, 2, 3].map((i) => ({ von: `k${i}`, nach: `t${3 - i}`, staerke: 1, gruende: [] }))
    const { orte } = ordneAn({ knoten: [...themen, ...wochen], kanten }, 700, 640)
    const y = (id: string): number => orte.get(id)!.y
    expect(y('k0') < y('k1') && y('k1') < y('k2') && y('k2') < y('k3')).toBe(true)
    expect(y('t3') < y('t2') && y('t2') < y('t1') && y('t1') < y('t0')).toBe(true)
    expect(orte.get('k0')!.x).toBeLessThan(orte.get('t0')!.x)
  })
})

describe('Vorschläge', () => {
  it('nimmt nur neue Paare aus bekannten Themen', () => {
    const roh = {
      paare: [
        { a: 'T2', b: 'T1', grund: ' Passt\n[[gut]] ' },
        { a: 'T1', b: 'T2', grund: 'doppelt' },
        { a: 'T1', b: 'T3', grund: 'schon da' },
        { a: 'T1', b: 'T9', grund: 'unbekannt' },
        { a: 'T2', b: 'T2', grund: 'selbst' },
        { a: 'T2', b: 'T3', grund: '' },
        null
      ]
    }
    expect(pruefeVorschlaege(roh, ['a', 'b', 'c'], new Set(['a\nc']))).toEqual([{ von: 'a', nach: 'b', grund: 'Passt gut' }])
    expect(pruefeVorschlaege(null, [], new Set())).toEqual([])
  })
})
