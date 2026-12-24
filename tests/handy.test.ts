import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Ablagefach } from '../src/main/einstellungen'
import { Handy } from '../src/main/handy'
import type { Lauf } from '../src/shared/claudelauf'

let ordner = ''
beforeEach(() => void (ordner = mkdtempSync(join(tmpdir(), 'handy-test-'))))
afterEach(() => rmSync(ordner, { recursive: true }))

const lauf = (stand: Lauf['stand']): Lauf => ({
  id: 'a', projekt: 'p', quelle: 'p', zeile: 0, kern: '', aufgabe: 'Den **Test** prüfen', zusatz: '', ordner: '', stand, beginn: 0, ende: 1,
  sitzung: '', schritte: [], plan: [], dateien: [], abgelehnt: [], ergebnis: 'Läuft.\nMehr dazu', hinweis: '', gemeldet: true
})
const baue = (antwort: (befehl: string) => string) => {
  const rufe: string[][] = []
  const h = new Handy((...a) => (rufe.push(a), Promise.resolve(antwort(a[0]!))), new Ablagefach(join(ordner, 'e.json')))
  return { h, rufe }
}

it('schreibt nichts in die Erinnerungen, solange es nicht eingeschaltet ist', async () => {
  const { h, rufe } = baue(() => 'erlaubt')
  await h.melde(lauf('fertig'))
  expect(rufe).toEqual([])
  expect(await h.setze(true)).toBe('an')
  expect(rufe.map((r) => r[0])).toEqual(['verbinden', 'zeige'])
  await h.melde(lauf('fertig'))
  expect(rufe.at(-1)).toEqual(['zeige', 'Claude ist fertig: Den Test prüfen', 'Läuft.'])
  const n = rufe.length
  await h.melde(lauf('angehalten'))
  expect(await h.setze(false)).toBe('aus')
  await h.melde(lauf('frage'))
  expect(rufe).toHaveLength(n)
})

it('bleibt aus und nennt den Grund, wenn es nicht geht', async () => {
  for (const [antwort, stand] of [['verweigert', 'gesperrt'], ['fehlt', 'fehler']] as const) {
    const { h } = baue(() => antwort)
    expect(await h.setze(true)).toBe(stand)
    expect(await h.istAn()).toBe(false)
  }
  const { h } = baue((b) => (b === 'verbinden' ? 'erlaubt' : 'ohneICloud'))
  expect(await h.setze(true)).toBe('ohneICloud')
  const k = new Handy(() => Promise.reject(new Error('kaputt')), new Ablagefach(join(ordner, 'k.json')))
  expect(await k.setze(true)).toBe('fehler')
})
