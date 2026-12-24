import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Ablagefach } from '../src/main/einstellungen'
import { Push, type Sende } from '../src/main/push'
import { ausweis, erzeugeSchluessel, liesAbo, verschluessele } from '../src/main/webpush'
import type { Lauf } from '../src/shared/claudelauf'

let ordner = ''
beforeEach(() => {
  ordner = mkdtempSync(join(tmpdir(), 'push-test-'))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(ordner, { recursive: true })
})

const roh = (t: string): Buffer => Buffer.from(t, 'base64url')
const SEITE = 'https://beispiel.github.io/push/'
const ZIEL = 'https://web.push.apple.com/abc'

/** Ein nachgestelltes iPhone, das Mitteilungen auch wieder entschlüsselt */
const iphone = (endpoint = ZIEL) => {
  const paar = createECDH('prime256v1')
  paar.generateKeys()
  const abo = { endpoint, p256dh: paar.getPublicKey('base64url'), auth: Buffer.alloc(16, 7).toString('base64url') }
  const leite = (ikm: Uint8Array, salz: Uint8Array, info: Uint8Array | string, n: number): Buffer => Buffer.from(hkdfSync('sha256', ikm, salz, info, n))
  return {
    abo,
    code: `push1.${Buffer.from(JSON.stringify(abo)).toString('base64url')}`,
    entschluessele: (daten: Uint8Array): unknown => {
      const d = Buffer.from(daten)
      const [salz, absender, rest] = [d.subarray(0, 16), d.subarray(21, 86), d.subarray(86)]
      const ikm = leite(paar.computeSecret(absender), roh(abo.auth), Buffer.concat([Buffer.from('WebPush: info\0'), paar.getPublicKey(), absender]), 32)
      const chiffre = createDecipheriv('aes-128-gcm', leite(ikm, salz, 'Content-Encoding: aes128gcm\0', 16), leite(ikm, salz, 'Content-Encoding: nonce\0', 12))
      chiffre.setAuthTag(rest.subarray(-16))
      const klar = Buffer.concat([chiffre.update(rest.subarray(0, -16)), chiffre.final()])
      expect(klar.at(-1)).toBe(2)
      return JSON.parse(klar.subarray(0, -1).toString('utf8'))
    }
  }
}

const lauf = (stand: Lauf['stand']): Lauf => ({
  id: 'a', projekt: 'p', quelle: 'p', zeile: 0, kern: '', aufgabe: 'Den **Test** prüfen', zusatz: '', ordner: '', stand, beginn: 0, ende: 1,
  sitzung: '', schritte: [], plan: [], dateien: [], abgelehnt: [], ergebnis: 'Läuft.\nMehr dazu', hinweis: '', gemeldet: true
})

const baue = (antworten: (number | 'weg')[] = []) => {
  const rufe: Parameters<Sende>[] = []
  const verloren = vi.fn()
  const sende: Sende = (...a) => {
    rufe.push(a)
    const status = antworten.shift() ?? 201
    return status === 'weg' ? Promise.reject(new Error('kein Netz')) : Promise.resolve({ status, grund: '' })
  }
  const datei = join(ordner, 'push.json')
  return { p: new Push({ fach: new Ablagefach(datei, true), seite: () => Promise.resolve(SEITE), sende, verloren, pausen: [0, 0] }), rufe, verloren, datei, sende }
}

it('verschlüsselt wie das Beispiel in RFC 8291', () => {
  const abo = {
    endpoint: ZIEL,
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg'
  }
  const zufall = { salz: roh('DGv6ra1nlYgDCS1FRnbzlw'), privat: roh('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw') }
  expect(verschluessele('When I grow up, I want to be a watermelon', abo, zufall).toString('base64url')).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
  )
})

it('weist sich mit einer gültigen Unterschrift aus', () => {
  const s = erzeugeSchluessel()
  const [kopf, inhalt, unterschrift] = ausweis('https://web.push.apple.com', SEITE, s, 1_800_000_000_000).split('.') as [string, string, string]
  const punkt = roh(s.oeffentlich)
  const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: punkt.subarray(1, 33).toString('base64url'), y: punkt.subarray(33).toString('base64url') } })
  expect(verify('sha256', Buffer.from(`${kopf}.${inhalt}`), { key, dsaEncoding: 'ieee-p1363' }, roh(unterschrift))).toBe(true)
  expect(JSON.parse(roh(inhalt).toString())).toEqual({ aud: 'https://web.push.apple.com', exp: 1_800_000_000, sub: SEITE })
})

it('nimmt nur vollständige Codes, die zu Apple zeigen', () => {
  const gut = iphone()
  expect(liesAbo(`  ${gut.code}\n`)).toEqual(gut.abo)
  for (const ziel of ['https://boese.example/x', 'http://web.push.apple.com/x', 'https://push.apple.com.boese.example/x', 'https://web.push.apple.com:8443/x', 'https://a@web.push.apple.com/x']) {
    expect(liesAbo(iphone(ziel).code)).toBeNull()
  }
  const kaputt = (teil: object): string => Buffer.from(JSON.stringify({ ...gut.abo, ...teil })).toString('base64url')
  for (const code of ['', 'push1.', gut.code.slice(0, -20), kaputt({ auth: 'AAAA' }), kaputt({ p256dh: gut.abo.p256dh.slice(0, -4) })]) expect(liesAbo(code)).toBeNull()
})

it('hält den privaten Schlüssel auf dem Mac und nur für den eigenen Benutzer lesbar', async () => {
  const { p, rufe, datei } = baue()
  const [link, nochmal] = await Promise.all([p.link(), p.link()])
  expect(nochmal).toBe(link)
  const { schluessel } = JSON.parse(readFileSync(datei, 'utf8')) as { schluessel: { oeffentlich: string; privat: string } }
  expect(link).toBe(`${SEITE}#${schluessel.oeffentlich}`)
  expect(statSync(datei).mode & 0o777).toBe(0o600)
  await p.verbinde(iphone().code)
  expect(statSync(datei).mode & 0o777).toBe(0o600)
  expect(JSON.stringify(rufe[0]!.slice(0, 2))).not.toContain(schluessel.privat)
})

it('verbindet nach der Probe und meldet danach jeden fertigen Lauf', async () => {
  const { p, rufe } = baue()
  const handy = iphone()
  expect(await p.stand()).toBe('neu')
  await p.melde(lauf('fertig'))
  expect(rufe).toHaveLength(0)
  expect(await p.verbinde(handy.code)).toBe('an')
  expect(await p.stand()).toBe('an')
  await p.melde(lauf('fertig'))
  const [url, kopf, inhalt] = rufe[1]!
  expect(url).toBe(ZIEL)
  expect(kopf).toMatchObject({ TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm' })
  // Derselbe Ausweis, Apple möchte nicht jedes Mal einen neuen.
  expect(kopf['Authorization']).toBe(rufe[0]![1]['Authorization'])
  expect(handy.entschluessele(inhalt)).toEqual({
    web_push: 8030,
    mutable: true,
    notification: { title: 'Claude ist fertig', body: 'Den Test prüfen\nLäuft.', lang: 'de', navigate: SEITE, silent: false, data: { zeit: expect.any(Number), projekt: 'p', info: '0 s', lang: 'Läuft.\nMehr dazu' } }
  })
  expect(await p.setze(false)).toBe('aus')
  await p.melde(lauf('frage'))
  expect(rufe).toHaveLength(2)
})

it('schickt Details und den Schlüssel für den Stand mit und bleibt unter 4 KB', async () => {
  const { rufe, sende } = baue()
  const p = new Push({ fach: new Ablagefach(join(ordner, 'p2.json'), true), seite: () => Promise.resolve(SEITE), sende, verloren: () => undefined, standschluessel: () => Promise.resolve('k'.repeat(43)) })
  const handy = iphone()
  await p.verbinde(handy.code)
  await p.melde({ ...lauf('fertig'), projekt: '02 Projekte/App/App.md', dateien: ['a', 'b'], ende: 130_000, ergebnis: 'ä€😀 '.repeat(2000) })
  expect(rufe[1]![2].byteLength).toBeLessThan(4096)
  const { data } = (handy.entschluessele(rufe[1]![2]) as { notification: { data: Record<string, string> } }).notification
  expect(data).toMatchObject({ projekt: 'App', info: '2:10 min, 2 Dateien geändert', schluessel: 'k'.repeat(43) })
  expect(data['lang']!.length).toBeGreaterThan(300)
})

it('bleibt aus, wenn die Probe nicht ankommt', async () => {
  for (const [antwort, ergebnis] of [['weg', 'netz'], [503, 'netz'], [403, 'abgelehnt'], [410, 'verloren']] as const) {
    const { p } = baue([antwort])
    expect(await p.verbinde(iphone().code)).toBe(ergebnis)
    expect(await p.stand()).toBe('neu')
  }
})

it('versucht es bei Netzfehlern noch zweimal', async () => {
  const { p, rufe } = baue([201, 'weg', 503, 201])
  await p.verbinde(iphone().code)
  await p.melde(lauf('fertig'))
  expect(rufe).toHaveLength(4)
})

it('merkt, wenn das iPhone nichts mehr annimmt, und lässt sich neu verbinden', async () => {
  const { p, rufe, verloren } = baue([201, 410])
  await p.verbinde(iphone().code)
  await p.melde(lauf('fertig'))
  expect(verloren).toHaveBeenCalledOnce()
  expect(await p.stand()).toBe('verloren')
  await p.melde(lauf('fertig'))
  expect(rufe).toHaveLength(2)
  expect(await p.verbinde(iphone().code)).toBe('an')
  expect(await p.stand()).toBe('an')
})

it('behält das alte iPhone, wenn ein neues nicht klappt', async () => {
  const { p, verloren } = baue([201, 410])
  await p.verbinde(iphone().code)
  expect(await p.verbinde(iphone('https://web.push.apple.com/neu').code)).toBe('verloren')
  expect(await p.stand()).toBe('an')
  expect(verloren).not.toHaveBeenCalled()
})
