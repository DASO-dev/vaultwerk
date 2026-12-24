import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Ablagefach } from '../src/main/einstellungen'
import { Neuheit } from '../src/main/neuheit'

let o = ''
beforeEach(() => (o = mkdtempSync(join(tmpdir(), 'neuheit-test-'))))
afterEach(() => rmSync(o, { recursive: true }))

it('fragt einmal am Tag, meldet nur Neueres und achtet auf „Später“ und „Aus“', async () => {
  let tag: unknown = 'v1.27.0'
  let fragen = 0
  let jetzt = 1e12
  const n = new Neuheit(new Ablagefach(join(o, 'e.json')), '1.26.0', () => (fragen++, tag instanceof Error ? Promise.reject(tag) : Promise.resolve(tag)), () => jetzt)
  expect([await n.schaue(), await n.schaue(), fragen]).toEqual(['1.27.0', '1.27.0', 1])
  await n.spaeter('1.27.0')
  expect(await n.schaue()).toBe('')
  jetzt += 25 * 60 * 60_000
  tag = 'v1.28.0'
  expect([await n.schaue(), fragen]).toEqual(['1.28.0', 2])
  await n.setze(false)
  jetzt += 25 * 60 * 60_000
  expect([await n.schaue(), await n.istAn(), fragen]).toEqual(['', false, 2])
  await n.setze(true)
  // Ohne Internet gilt weiter, was zuletzt bekannt war, und es wird nicht ständig gefragt.
  tag = new Error('kein Netz')
  expect([await n.schaue(), await n.schaue(), fragen]).toEqual(['1.28.0', '1.28.0', 3])
})

it('übergeht Gleiches, Älteres und Unsinn', async () => {
  for (const [i, tag] of ['v1.26.0', '1.9.0', 'javascript:alert(1)', null, 5, 'v2.0.0-beta'].entries()) {
    expect(await new Neuheit(new Ablagefach(join(o, `${i}.json`)), '1.26.0', () => Promise.resolve(tag)).schaue(), String(tag)).toBe('')
  }
})
