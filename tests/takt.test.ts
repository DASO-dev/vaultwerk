import { expect, it } from 'vitest'
import { Takt, type Umstand } from '../src/renderer/src/raum/takt'

const vorn: Umstand = { vorn: true, vollbild: false, gleitet: false }
/** Läuft in Schritten von 33 ms und nennt, wann sich etwas ändert. */
function verlauf(takt: Takt, von: number, bis: number, u: Umstand): [number, string][] {
  const liste: [number, string][] = []
  for (let t = von; t <= bis; t += 33) {
    const art = takt.schritt(t, 0.033, u)
    if (liste.at(-1)?.[1] !== art) liste.push([Math.round(t / 1000), art])
  }
  return liste
}

it('zeichnet erst jedes Bild, dann weniger und nach einer Weile gar nichts mehr', () => {
  const takt = new Takt(0)
  expect(verlauf(takt, 0, 30_000, vorn)).toEqual([[0, 'fluessig'], [2, 'sparsam'], [16, 'steht']])
  expect(takt.tempo).toBe(0)
  takt.wecke(40_000)
  expect(verlauf(takt, 40_000, 41_500, vorn)).toEqual([[40, 'fluessig']])
  expect(takt.tempo).toBeGreaterThan(0.9)
})

it('bleibt im Hintergrund schnell stehen, im Vollbild nie und nicht mitten im Kameraflug', () => {
  expect(verlauf(new Takt(0), 0, 30_000, { ...vorn, vorn: false })).toEqual([[0, 'fluessig'], [2, 'sparsam'], [3, 'steht']])
  expect(verlauf(new Takt(0), 0, 60_000, { ...vorn, vollbild: true }).at(-1)).toEqual([2, 'sparsam'])
  expect(verlauf(new Takt(0), 0, 30_000, { ...vorn, gleitet: true }).at(-1)).toEqual([2, 'sparsam'])
})
