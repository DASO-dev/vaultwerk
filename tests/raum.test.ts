import { describe, expect, it } from 'vitest'
import { baueGehirn, rinde, type Vektor } from '../src/shared/gehirn'
import type { Knoten } from '../src/shared/graph'
import { ordneImRaum } from '../src/shared/raum'

const knoten = (id: string, gruppe: string, name = id, notizen = 1): Knoten => ({
  id, name, gruppe, art: 'projekt', notizen: Array(notizen).fill('x') as string[], haupt: '', geaendert: 0, hatTeile: false
})

describe('Anordnung im Raum', () => {
  it('gibt jeder Gruppe eine Ebene und lässt nichts überlappen', () => {
    for (const anzahl of [1, 5, 13, 26]) {
      const alle = Array.from({ length: anzahl }, (_, i) => knoten(`k${i}`, `g${i % 3}`, `N${i}`, 1 + ((i * 11) % 144)))
      const kanten = alle.slice(3).map((k, i) => ({ von: `k${i % 3}`, nach: k.id, staerke: 1 + (i % 3), gruende: [] }))
      const raum = ordneImRaum({ knoten: alle, kanten })
      expect([...ordneImRaum({ knoten: alle, kanten }).orte]).toEqual([...raum.orte])
      const p = [...raum.orte.values()]
      expect(new Set(p.map((x) => x.y)).size).toBe(Math.min(3, anzahl))
      expect(raum.schichten).toHaveLength(Math.min(3, anzahl))
      for (const [i, a] of p.entries()) {
        expect(Math.hypot(a.x, a.y, a.z) + a.r).toBeLessThan(raum.umfang + 1)
        for (const b of p.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(a.r + b.r)
      }
    }
    expect(ordneImRaum({ knoten: [], kanten: [] }).orte.size).toBe(0)
  })

  it('stellt Verbundenes übereinander und hält Wochen in Reihenfolge', () => {
    const wochen = [1, 2, 3, 4, 5].map((n) => knoten(`w${n}`, 'Wochen', `Woche 0${n}`))
    const themen = [3, 1, 5, 2, 4].map((n) => knoten(`t${n}`, 'Themen', `T${n}`))
    const kanten = [1, 2, 3, 4, 5].map((n) => ({ von: `t${n}`, nach: `w${n}`, staerke: 1, gruende: [] }))
    const { orte } = ordneImRaum({ knoten: [...wochen, ...themen], kanten })
    for (const n of [1, 2, 3, 4, 5]) {
      const [a, b] = [orte.get(`w${n}`)!, orte.get(`t${n}`)!]
      expect(Math.hypot(a.x - b.x, a.z - b.z), `Paar ${n}`).toBeLessThan(0.5)
    }
  })
})

describe('Gehirn', () => {
  it('ist ein sauberes Netz in menschlichen Maßen', () => {
    const { orte, furchen, dreiecke } = baueGehirn(0.3)
    expect(orte.every(Number.isFinite)).toBe(true)
    expect(furchen.every((f) => f >= 0 && f <= 1)).toBe(true)
    expect(dreiecke.every((d) => d < orte.length / 3)).toBe(true)
    const spanne = (achse: number): number => {
      const w = orte.filter((_, i) => i % 3 === achse)
      return w.reduce((a, b) => Math.max(a, b), -9) - w.reduce((a, b) => Math.min(a, b), 9)
    }
    // Länger als breit, wie beim Menschen etwa 17 zu 14
    expect(spanne(2) / spanne(0)).toBeGreaterThan(1.1)
    expect(spanne(2) / spanne(0)).toBeLessThan(1.6)
  })

  it('hat Windungen und Furchen und eine Lücke zwischen den Hälften', () => {
    const tiefen: number[] = []
    for (let i = 0; i < 400; i++) {
      const y = 1 - (2 * (i + 0.5)) / 400
      const r = Math.sqrt(1 - y * y)
      const d: Vektor = [Math.abs(Math.cos(i * 2.4) * r), y, Math.sin(i * 2.4) * r]
      const { ort, furche } = rinde(d, 1)
      tiefen.push(furche)
      expect(ort[0]).toBeGreaterThan(-0.02)
    }
    const anteil = tiefen.filter((t) => t > 0.5).length / tiefen.length
    expect(anteil).toBeGreaterThan(0.1)
    expect(anteil).toBeLessThan(0.6)
  })
})
