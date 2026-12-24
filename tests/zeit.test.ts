import { describe, expect, it } from 'vitest'
import { kurzerTag, laufenderBlock, tageBis, vorTagen } from '../src/shared/zeit'

const pruefung = new Date(2027, 2, 17)

describe('tageBis', () => {
  it('zählt Kalendertage bis zur Prüfung', () => {
    expect(tageBis(new Date(2026, 11, 23, 13, 55), pruefung)).toBe(84)
    expect(tageBis(new Date(2027, 0, 4, 0, 0), pruefung)).toBe(72)
  })
  it('ist unabhängig von der Uhrzeit', () => {
    expect(tageBis(new Date(2027, 2, 16, 23, 59), pruefung)).toBe(1)
    expect(tageBis(new Date(2027, 2, 17, 23, 59), pruefung)).toBe(0)
  })
  it('stimmt über die Zeitumstellung hinweg', () => {
    expect(tageBis(new Date(2027, 2, 27), new Date(2027, 2, 29))).toBe(2)
  })
})

describe('laufenderBlock', () => {
  const bloecke = [
    { von: '07:00', bis: '07:30' },
    { von: '07:30', bis: '08:30' }
  ]
  const um = (h: number, m: number): Date => new Date(2027, 0, 4, h, m)

  it('findet den Block und trennt an der Grenze', () => {
    expect(laufenderBlock(bloecke, um(7, 0))).toBe(0)
    expect(laufenderBlock(bloecke, um(7, 30))).toBe(1)
  })
  it('liefert -1 vor und nach dem Arbeitstag', () => {
    expect(laufenderBlock(bloecke, um(6, 59))).toBe(-1)
    expect(laufenderBlock(bloecke, um(8, 30))).toBe(-1)
  })
})

describe('Tage in der App', () => {
  const jetzt = new Date(2026, 11, 24, 12)

  it('schreibt ältere Tage überall gleich, das Jahr nur, wenn es ein anderes ist', () => {
    expect([kurzerTag(new Date(2026, 11, 7), jetzt), kurzerTag(new Date(2025, 11, 7), jetzt)]).toEqual(['Mo., 07.12.', '07.12.2025'])
    expect([vorTagen(new Date(2026, 11, 23), jetzt), vorTagen(new Date(2026, 11, 14), jetzt), vorTagen(new Date(2026, 11, 7), jetzt)]).toEqual(['gestern', 'vor 10 Tagen', 'Mo., 07.12.'])
  })
})
