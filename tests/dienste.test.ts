import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { beiBeschaedigtem, liesJsonDatei } from '../src/main/beschaedigt'
import { Ablagefach } from '../src/main/einstellungen'
import { beispielkalender, Kalender, rufeHelfer } from '../src/main/kalender'
import { Wetterdienst } from '../src/main/wetter'
import { beschreibe, liesOrte, liesWetter } from '../src/shared/wetter'

let ordner = ''
let datei = ''
beforeEach(() => {
  ordner = mkdtempSync(join(tmpdir(), 'dienste-test-'))
  datei = join(ordner, 'neu', 'einstellungen.json')
})
afterEach(() => rmSync(ordner, { recursive: true }))

const ORT = { name: 'Berlin', region: 'Land Berlin, Deutschland', breite: 52.52, laenge: 13.41 }
const ORTE = { results: [{ name: 'Berlin', latitude: 52.52437, longitude: 13.41053, admin1: 'Land Berlin', country: 'Deutschland' }, { name: 'Kaputt' }] }
const WETTER = {
  current: { temperature_2m: 4, weather_code: 53, is_day: 0 },
  daily: {
    time: ['2026-12-23', '2026-12-24'],
    weather_code: [61, 80],
    temperature_2m_max: [5.4, 8.9],
    temperature_2m_min: [-0.1, 5.4],
    precipitation_probability_max: [95, null]
  }
}

describe('Einstellungen', () => {
  it('übersteht Neustart, gleichzeitige Änderungen und eine kaputte Datei', async () => {
    const f = new Ablagefach(datei)
    await Promise.all([f.setze('a', 1), f.setze('b', [2])])
    expect(JSON.parse(readFileSync(datei, 'utf8'))).toEqual({ a: 1, b: [2] })
    expect(await new Ablagefach(datei).lies('b')).toEqual([2])
    writeFileSync(datei, '{kaputt')
    expect(await new Ablagefach(datei).lies('a')).toBeUndefined()
  })
})

describe('Beschädigte Einstellungen', () => {
  beforeEach(() => mkdirSync(join(ordner, 'neu')))
  const beiseite = (): string[] => readdirSync(join(ordner, 'neu')).filter((n) => n.includes('.beschaedigt-'))

  it('legt sie beiseite und sagt Bescheid, statt sie zu überschreiben', async () => {
    const kaputt = '{"chats":[1,2,3],"ort":'
    writeFileSync(datei, kaputt)
    const gemeldet = new Promise<string[]>((r) => beiBeschaedigtem(r))
    const f = new Ablagefach(datei)
    expect(await f.lies('chats')).toBeUndefined()
    await f.setze('theme', 'dock')
    expect(JSON.parse(readFileSync(datei, 'utf8'))).toEqual({ theme: 'dock' })
    expect(beiseite().map((n) => readFileSync(join(ordner, 'neu', n), 'utf8'))).toEqual([kaputt])
    expect((await gemeldet).some((d) => d.startsWith(datei))).toBe(true)
  })

  it('gilt auch für leere Dateien und für die ohne Warten gelesenen', () => {
    writeFileSync(datei, '')
    expect(liesJsonDatei(datei)).toBeUndefined()
    expect(beiseite()).toHaveLength(1)
    expect(liesJsonDatei(datei)).toBeUndefined()
    expect(beiseite()).toHaveLength(1)
  })

  it('ersetzt nichts, was sich gerade nicht lesen lässt', async () => {
    writeFileSync(datei, '{"a":1}')
    chmodSync(datei, 0o000)
    const f = new Ablagefach(datei)
    expect(await f.lies('a')).toBeUndefined()
    await expect(f.setze('b', 2)).rejects.toThrow()
    chmodSync(datei, 0o600)
    await f.setze('b', 2)
    expect(JSON.parse(readFileSync(datei, 'utf8'))).toEqual({ a: 1, b: 2 })
  })
})

describe('Wetter', () => {
  it('liest Orte und Wetter, Unvollständiges fällt weg', () => {
    expect(liesOrte(ORTE)).toEqual([ORT])
    expect(liesOrte({})).toEqual([])
    expect(liesWetter(WETTER)).toMatchObject({ grad: 4, code: 53, tag: false, tage: [{ hoch: 5.4, regen: 95 }, { regen: null }] })
    for (const k of [null, {}, { current: {} }, { ...WETTER, daily: { time: ['x'] } }]) expect(liesWetter(k)).toBeNull()
    expect([0, 3, 45, 66, 75, 81, 95].map((c) => beschreibe(c).bild)).toEqual(['sonne', 'wolke', 'nebel', 'regen', 'schnee', 'regen', 'gewitter'])
    expect(beschreibe(0, false).bild).toBe('mond')
  })

  it('fragt ohne Ort nie und sonst höchstens stündlich', async () => {
    const urls: string[] = []
    let jetzt = 10_000_000
    let netz = true
    const d = new Wetterdienst(new Ablagefach(datei), async (url) => {
      urls.push(url)
      if (!netz) throw new Error('offline')
      return url.includes('/search') ? ORTE : WETTER
    }, () => jetzt)
    expect(await d.lies()).toEqual({ ort: null, wetter: null, stand: 0, veraltet: false })
    expect(await d.suche(' x ')).toEqual([])
    expect(urls).toEqual([])

    expect(await d.suche('Berlin & Co')).toEqual([ORT])
    expect(urls[0]).toContain('name=Berlin+%26+Co&')
    expect(await d.waehle(ORT)).toMatchObject({ ort: ORT, stand: jetzt, veraltet: false, wetter: { grad: 4 } })
    expect(urls[1]).toContain('latitude=52.52&longitude=13.41&')
    jetzt += 59 * 60_000
    await Promise.all([d.lies(), d.lies()])
    expect(urls.length).toBe(2)

    // Ohne Internet: letzter Stand, und erst nach fünf Minuten der nächste Versuch
    netz = false
    jetzt += 2 * 60_000
    expect(await d.lies()).toMatchObject({ stand: 10_000_000, veraltet: true, wetter: { grad: 4 } })
    await d.lies()
    expect(urls.length).toBe(3)
    netz = true
    jetzt += 5 * 60_000
    expect(await d.lies()).toMatchObject({ stand: jetzt, veraltet: false })
    expect(urls.length).toBe(4)

    expect(await d.waehle(null)).toMatchObject({ ort: null, wetter: null })
    jetzt += 999 * 60_000
    await d.lies()
    expect(urls.length).toBe(4)
    expect(readFileSync(datei, 'utf8')).not.toContain('Berlin')
  })

  it('zeigt nach einem Ortswechsel nie das Wetter vom alten Ort', async () => {
    let netz = true
    const d = new Wetterdienst(new Ablagefach(datei), async () => {
      if (!netz) throw new Error('offline')
      return WETTER
    })
    await d.waehle(ORT)
    netz = false
    expect(await d.waehle({ ...ORT, name: 'Ulm', breite: 48.4 })).toMatchObject({ ort: { name: 'Ulm' }, wetter: null, veraltet: true })
    await expect(d.waehle({ name: 'x', breite: 999, laenge: 0 })).rejects.toThrow('gültig')
  })
})

describe('Kalender', () => {
  it('zeigt erst nach dem Verbinden etwas und merkt sich ausgeblendete Kalender', async () => {
    const k = new Kalender(beispielkalender(false), new Ablagefach(datei))
    expect(await k.lies(0, 86_400)).toEqual({ status: 'offen', kalender: [], termine: [] })
    expect(await k.verbinde()).toBe('erlaubt')
    expect((await k.lies(0, 86_400)).termine.map((t) => t.kalender)).toEqual(['Arbeit', 'Privat', 'Privat'])
    await k.zeige('privat', false)
    const stand = await k.lies(0, 86_400)
    expect(stand.termine.map((t) => t.titel)).toEqual(['Teambesprechung'])
    expect(stand.kalender.map((x) => x.an)).toEqual([false, true])
    // Gespeichert wird nur die Kennung, kein Termin.
    expect(JSON.parse(readFileSync(datei, 'utf8'))).toEqual({ kalenderAus: ['privat'] })
    await k.zeige('privat', true)
    expect((await k.lies(0, 86_400)).termine.length).toBe(3)
  })

  it('kommt ohne Erlaubnis und ohne Helfer zurecht', async () => {
    const nein = new Kalender(beispielkalender(true), new Ablagefach(datei))
    expect(await nein.verbinde()).toBe('verweigert')
    expect(await new Kalender(rufeHelfer(join(ordner, 'fehlt')), new Ablagefach(datei)).lies(0, 1)).toMatchObject({ status: 'fehlt' })
    await expect(nein.lies(0, 1e9)).rejects.toThrow('Zeitraum')
  })
})
