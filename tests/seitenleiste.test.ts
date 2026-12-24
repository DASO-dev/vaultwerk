import { describe, expect, it } from 'vitest'
import '../src/plugins'
import {
  eintragListe,
  liesOrdnung,
  neueLagen,
  reiterFolge,
  ruecke,
  standardOrdnung,
  verschiebe,
  zielBei,
  type Kasten
} from '../src/shared/seitenleiste'

const voll = standardOrdnung()
// „Alle Vaults“ fehlt, solange es nur einen gibt.
const standard = { oben: voll.oben.filter((e) => e !== 'alle'), unten: voll.unten }
// Wie in der App: oben ab 100, unten bis 700, jede Zeile 34 hoch mit 2 Abstand
const kaesten: Kasten[] = [
  ...standard.oben.map((id, i) => ({ id, zone: 'oben' as const, y: 100 + i * 36, h: 34 })),
  ...standard.unten.map((id, i) => ({ id, zone: 'unten' as const, y: 594 + i * 36, h: 34 }))
]

describe('Reihenfolge der Seitenleiste', () => {
  it('kommt mit fehlenden, doppelten und unbekannten Einträgen zurecht', () => {
    for (const roh of [null, 'x', {}, { oben: 5 }]) expect(liesOrdnung(roh)).toEqual(voll)
    const o = liesOrdnung({ oben: ['graph', 'graph', 'gibtsnicht', 'suche'], unten: ['heute', 'suche'] })
    expect(o).toEqual({ oben: ['graph', 'suche', 'alle', 'plugin:ausbildung', 'projekte', 'dump'], unten: ['heute', 'erweiterungen', 'einstellungen', 'notizen'] })
    expect([...o.oben, ...o.unten].sort()).toEqual([...eintragListe()].sort())
  })

  it('übernimmt den alten Namen von Ausbildung und hält Plugins den Platz frei', () => {
    const o = liesOrdnung({ oben: ['heute', 'ausbildung', 'plugin:weg', 'plugin:../x', 'plugin:'], unten: [] })
    expect(o.oben).toEqual(['heute', 'plugin:ausbildung', 'plugin:weg', 'alle', 'projekte', 'dump', 'graph'])
  })

  it('verschiebt innerhalb und zwischen den Blöcken, ohne etwas zu verlieren', () => {
    expect(verschiebe(standard, 'graph', 'oben', 0).oben).toEqual(['graph', 'heute', 'plugin:ausbildung', 'projekte', 'dump'])
    const o = verschiebe(standard, 'heute', 'unten', 99)
    expect(o.unten).toEqual(['suche', 'erweiterungen', 'einstellungen', 'notizen', 'heute'])
    expect(o.oben).toHaveLength(4)
    expect(voll).toEqual(standardOrdnung())
    expect(reiterFolge(o)).toEqual(['plugin:ausbildung', 'projekte', 'dump', 'graph', 'erweiterungen', 'notizen', 'heute'])
  })

  it('rückt mit der Tastatur auch über die Grenze', () => {
    expect(ruecke(standard, 'plugin:ausbildung', -1).oben[0]).toBe('plugin:ausbildung')
    expect(ruecke(standard, 'graph', 1).unten[0]).toBe('graph')
    expect(ruecke(standard, 'suche', -1).oben.at(-1)).toBe('suche')
    expect(ruecke(standard, 'heute', -1)).toEqual(standard)
    expect(ruecke(standard, 'notizen', 1)).toEqual(standard)
  })

  it('findet beim Ziehen die Stelle', () => {
    expect(zielBei(kaesten, 'heute', 117)).toEqual({ zone: 'oben', stelle: 0 })
    expect(zielBei(kaesten, 'heute', 160)).toEqual({ zone: 'oben', stelle: 1 })
    expect(zielBei(kaesten, 'heute', 400)).toEqual({ zone: 'oben', stelle: 4 })
    expect(zielBei(kaesten, 'heute', 500)).toEqual({ zone: 'unten', stelle: 0 })
    expect(zielBei(kaesten, 'notizen', 90)).toEqual({ zone: 'oben', stelle: 0 })
    const nurOben = kaesten.map((k) => ({ ...k, zone: 'oben' as const }))
    expect(zielBei(nurOben, 'heute', 9999).zone).toBe('unten')
  })

  it('berechnet die neuen Plätze, der untere Block bleibt am Rand', () => {
    const gleich = neueLagen(kaesten, standard, 2)
    for (const k of kaesten) expect(gleich.get(k.id)).toBe(k.y)
    const neu = neueLagen(kaesten, verschiebe(standard, 'heute', 'unten', 0), 2)
    expect(neu.get('plugin:ausbildung')).toBe(100)
    expect(neu.get('suche')).toBe(594)
    expect(neu.get('heute')).toBe(558)
  })
})
