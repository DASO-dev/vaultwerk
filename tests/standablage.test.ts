import { createDecipheriv } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Ablagefach } from '../src/main/einstellungen'
import { Standablage, type Rufe } from '../src/main/standablage'
import { kontoAus, meldungenSeite } from '../src/shared/github'
import { baueProjekte } from '../src/shared/projekte'
import { baueStaende, type Stand } from '../src/shared/projektstand'

let ordner = ''
beforeEach(() => {
  ordner = mkdtempSync(join(tmpdir(), 'stand-test-'))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  rmSync(ordner, { recursive: true })
})

const ZUGANG = `github_pat_${'a'.repeat(40)}`
const APP: Stand = { name: 'Geheimprojekt', status: 'aktiv', etappen: 3, fertig: 1, offen: 2, naechstes: 'Testen' }

const baue = () => {
  const rufe: Parameters<Rufe>[] = []
  const lage = { konto: 'Beispiel', staende: [APP], put: 201, get: 200 }
  const abgelaufen = vi.fn()
  const datei = join(ordner, 's.json')
  const a = new Standablage({
    fach: new Ablagefach(datei, true),
    lies: () => Promise.resolve(lage.staende),
    konto: () => Promise.resolve(lage.konto),
    rufe: (...r) => (rufe.push(r), Promise.resolve(r[1] === 'GET' ? { status: lage.get, daten: { sha: 'abc' } } : { status: lage.put, daten: null })),
    abgelaufen,
    ruhe: 1000,
    spaetestens: 5000
  })
  const puts = () => rufe.filter((r) => r[1] === 'PUT').map((r) => JSON.parse(r[3]!) as { content: string; sha: string; committer: { email: string } })
  return { a, rufe, lage, abgelaufen, datei, puts }
}

const oeffne = (content: string, schluessel: string): unknown => {
  const { iv, daten } = JSON.parse(Buffer.from(content, 'base64').toString()) as { iv: string; daten: string }
  const d = Buffer.from(daten, 'base64url')
  const c = createDecipheriv('aes-256-gcm', Buffer.from(schluessel, 'base64url'), Buffer.from(iv, 'base64url'))
  c.setAuthTag(d.subarray(-16))
  return JSON.parse(Buffer.concat([c.update(d.subarray(0, -16)), c.final()]).toString())
}

it('legt den Stand nur verschlüsselt ab, ohne echte Mailadresse und ohne seine Länge zu verraten', async () => {
  const { a, lage, datei, puts } = baue()
  expect(await a.schluessel()).toBeNull()
  expect(await a.verbinde(` ${ZUGANG}\n`)).toBe('an')
  const schluessel = (await a.schluessel())!
  const [erster] = puts()
  const offen = Buffer.from(erster!.content, 'base64').toString()
  for (const geheim of ['Geheimprojekt', 'Testen', schluessel, ZUGANG]) expect(offen).not.toContain(geheim)
  expect(oeffne(erster!.content, schluessel)).toEqual({ zeit: expect.any(Number), staende: [APP] })
  expect([erster!.sha, erster!.committer.email]).toEqual(['abc', 'Beispiel@users.noreply.github.com'])
  expect(statSync(datei).mode & 0o777).toBe(0o600)
  lage.staende = [APP, { ...APP, name: 'Noch eins' }]
  await a.gleicheAb()
  expect(puts()[1]!.content.length).toBe(erster!.content.length)
  // Nichts Neues heißt: kein weiterer Eintrag im öffentlichen Verlauf.
  await a.gleicheAb()
  expect(puts()).toHaveLength(2)
})

it('nutzt das eingetragene GitHub-Konto und tut ohne nichts', async () => {
  const { a, rufe, lage } = baue()
  lage.konto = ''
  expect(await a.verbinde(ZUGANG)).toBe('konto')
  expect(rufe).toHaveLength(0)
  lage.konto = 'Wer'
  expect(await a.verbinde(ZUGANG)).toBe('an')
  expect(new Set(rufe.map((r) => r[0]))).toEqual(new Set(['https://api.github.com/repos/Wer/stand/contents/stand.json']))
  // Nach einem Wechsel des Kontos muss der Stand dort neu hin, auch wenn er gleich ist.
  lage.konto = 'Anders'
  await a.gleicheAb()
  expect(rufe.at(-1)![0]).toContain('/Anders/')
})

it('liest den Namen des Kontos aus allem, was man einfügt', () => {
  for (const e of ['wer-1', ' @wer-1 ', 'https://github.com/wer-1', 'github.com/wer-1/meldungen?x', 'https://wer-1.github.io/meldungen/', 'wer-1.github.io']) expect(kontoAus(e), e).toBe('wer-1')
  for (const e of ['', '-a', 'a--b', 'a-', 'a b', 'a@b.de', 'ä', 'x'.repeat(40), 'https://example.com/x', '../x', 'a.b']) expect(kontoAus(e), e).toBe('')
  expect(meldungenSeite('Wer-1')).toBe('https://wer-1.github.io/meldungen/')
})

it('nimmt nur Zugänge, mit denen das Ablegen klappt', async () => {
  const { a, rufe, lage, datei } = baue()
  for (const falsch of ['', 'ghp_klassisch1234567890123456789', 'github_pat_kurz']) expect(await a.verbinde(falsch)).toBe('zugang')
  expect(rufe).toHaveLength(0)
  for (const [get, put, ergebnis] of [[401, 201, 'zugang'], [200, 403, 'rechte'], [404, 404, 'rechte'], [200, 503, 'netz']] as const) {
    Object.assign(lage, { get, put })
    expect(await a.verbinde(ZUGANG)).toBe(ergebnis)
  }
  expect(await a.stand()).toBe('neu')
  expect(readFileSync(datei, 'utf8')).not.toContain(ZUGANG)
  Object.assign(lage, { get: 404, put: 201, staende: [] })
  expect(await a.verbinde(ZUGANG)).toBe('leer')
})

it('merkt, wenn der Zugang abgelaufen ist, und wechselt beim neuen Verbinden den Schlüssel', async () => {
  const { a, lage, abgelaufen } = baue()
  await a.verbinde(ZUGANG)
  const schluessel = await a.schluessel()
  Object.assign(lage, { get: 401, staende: [{ ...APP, offen: 1 }] })
  await a.gleicheAb()
  expect(await a.stand()).toBe('abgelaufen')
  // Klappt es nicht, gilt der alte weiter.
  expect(await a.verbinde(ZUGANG)).toBe('zugang')
  expect(await a.schluessel()).toBe(schluessel)
  expect(abgelaufen).toHaveBeenCalledOnce()
  lage.get = 200
  expect(await a.verbinde(ZUGANG)).toBe('an')
  expect(await a.schluessel()).not.toBe(schluessel)
})

it('lässt den Stand stehen, wenn der Vault nicht lesbar ist oder die Ablage aus ist', async () => {
  const { a, lage, puts } = baue()
  await a.verbinde(ZUGANG)
  lage.staende = []
  await a.gleicheAb()
  await a.setze(false)
  lage.staende = [{ ...APP, offen: 9 }]
  await a.gleicheAb()
  expect(puts()).toHaveLength(1)
})

it('wartet auf Ruhe, aber nicht ewig', () => {
  const { a } = baue()
  vi.useFakeTimers()
  const ab = vi.spyOn(a, 'gleicheAb').mockResolvedValue()
  a.geaendert()
  vi.advanceTimersByTime(900)
  a.geaendert()
  vi.advanceTimersByTime(900)
  expect(ab).not.toHaveBeenCalled()
  vi.advanceTimersByTime(100)
  expect(ab).toHaveBeenCalledOnce()
  for (let i = 0; i < 12; i++) {
    a.geaendert()
    vi.advanceTimersByTime(500)
  }
  expect(ab).toHaveBeenCalledTimes(2)
  a.beende()
})

it('fasst laufende Projekte zusammen und lässt Ideen für später weg', () => {
  const texte = new Map([
    ['02 Projekte/App.md', '---\nstatus: aktiv\n---\n## Nächste Schritte\n- [ ] **Fett** und [[Notiz|Link]]\n## Roadmap\n### Etappe 1: X\n- [x] a\n## Ideen\n- [ ] irgendwann\n'],
    ['02 Projekte/Alt.md', '---\nstatus: abgeschlossen\n---\n']
  ])
  expect(baueStaende(baueProjekte(texte, () => ({ art: 'fehlt' })))).toEqual([{ name: 'App', status: 'aktiv', etappen: 1, fertig: 1, offen: 1, naechstes: 'Fett und Link' }])
})
