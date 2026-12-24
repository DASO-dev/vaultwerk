import { expect, it } from 'vitest'
import { passendesMass } from '../src/main/fenstermass'

const mac = { x: 0, y: 25, width: 1512, height: 900 }
const extern = { x: 1512, y: 0, width: 2560, height: 1440 }

it('merkt sich Größe und Lage, solange das Fenster zu greifen ist', () => {
  const m = { x: 1600, y: 100, width: 1800, height: 1200 }
  expect(passendesMass(m, [mac, extern])).toEqual(m)
  // Der zweite Bildschirm ist weg: Größe an den ersten angepasst, Lage offen
  expect(passendesMass(m, [mac])).toEqual({ width: 1512, height: 900 })
  expect(passendesMass({ x: 10, y: 2000, width: 900, height: 700 }, [mac])).toEqual({ width: 900, height: 700 })
  expect(passendesMass({ x: 10, y: 30, width: 200, height: 100 }, [mac])).toEqual({ x: 10, y: 30, width: 820, height: 560 })
})

it('nimmt sonst die übliche Größe', () => {
  for (const kaputt of [undefined, null, {}, { x: 'a', y: 1, width: 2, height: 3 }, { x: NaN, y: 0, width: 900, height: 700 }]) {
    expect(passendesMass(kaputt, [mac])).toEqual({ width: 1240, height: 860 })
  }
})
