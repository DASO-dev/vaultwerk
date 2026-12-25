import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Claudelaeufe } from '../src/main/claudelauf'
import { Ablagefach } from '../src/main/einstellungen'
import { claudeSkript } from '../src/main/projekt'
import { baueAuftrag, dauer, findeAufgabe, geradeDran, laufArgumente, liesPlan, mitteilung, verarbeite, type Lauf } from '../src/shared/claudelauf'

const SITZUNG = '62c338bb-87e6-41ff-b726-0f6a0391cd3c'
const PROJEKT = '02 Projekte/Probe/Probe.md'
const leer = (): Lauf => ({
  id: 'a', projekt: PROJEKT, quelle: PROJEKT, zeile: 0, kern: '', aufgabe: 'x', zusatz: '', ordner: '~/x', stand: 'laeuft', beginn: 0, ende: null,
  sitzung: '', schritte: [], plan: [], dateien: [], abgelehnt: [], ergebnis: '', hinweis: '', gemeldet: false
})
const sagt = (text: string) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
const nutzt = (id: string, name: string, input: object) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
const bekam = (id: string, is_error = false) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] } })
const endet = (result: string, mehr = {}) => ({ type: 'result', subtype: 'success', is_error: false, result, ...mehr })
const init = { type: 'system', subtype: 'init', session_id: SITZUNG }

// Nachgebaut nach einem echten Lauf von Claude Code 2.1.347
const STROM = [
  init,
  { type: 'system', subtype: 'thinking_tokens', estimated_tokens: 50 },
  sagt('Ich sehe nach.\n- [ ] Fehler finden\n- [ ] Beheben'),
  nutzt('1', 'Read', { file_path: '/w/summe.js' }),
  bekam('1'),
  nutzt('2', 'Edit', { file_path: '/w/src/summe.js' }),
  bekam('2'),
  nutzt('3', 'Write', { file_path: '/w/kaputt.js' }),
  bekam('3', true),
  nutzt('4', 'Bash', { command: 'git commit -m "x"' }),
  { type: 'system', subtype: 'permission_denied', tool_name: 'Bash', tool_use_id: '4' },
  bekam('4', true),
  sagt('Fertig.\n- [x] Fehler finden\n- [x] Beheben'),
  endet('Fertig.\n- [x] Fehler finden\n- [x] Beheben')
]

describe('Ausgabe von Claude Code lesen', () => {
  it('macht aus dem Strom Schritte, Plan, Dateien und Ergebnis', () => {
    const l = STROM.reduce((a, e) => verarbeite(a, e, '/w'), leer())
    expect(l.sitzung).toBe(SITZUNG)
    expect(l.schritte.map((s) => s.text)).toEqual([
      'Ich sehe nach.', 'Liest summe.js', 'Ändert src/summe.js', 'Schreibt kaputt.js', 'Führt aus: git commit -m "x"'
    ])
    expect(l.plan).toEqual([{ text: 'Fehler finden', fertig: true }, { text: 'Beheben', fertig: true }])
    expect(l.dateien).toEqual(['src/summe.js'])
    expect(l.abgelehnt).toEqual(['git commit -m "x"'])
    expect(l).toMatchObject({ stand: 'fertig', ergebnis: 'Fertig.', gemeldet: true })
  })

  it('erkennt Rückfragen und Fehler und übergeht Unbekanntes', () => {
    expect(verarbeite(leer(), endet('**Rückfrage:** Welche Farbe?'), '/w')).toMatchObject({ stand: 'frage', ergebnis: 'Welche Farbe?' })
    expect(verarbeite(leer(), endet('Not logged in', { is_error: true }), '/w')).toMatchObject({ stand: 'fehler', hinweis: 'Not logged in' })
    expect(verarbeite(leer(), { type: 'result', subtype: 'error_during_execution' }, '/w').stand).toBe('fehler')
    const l = leer()
    for (const e of [null, 5, 'x', {}, { type: 'neu' }, { type: 'system', subtype: 'init', session_id: '; rm' }]) expect(verarbeite(l, e, '/w')).toEqual(l)
    expect(liesPlan('- [ ] nur einer')).toEqual([])
    expect(geradeDran(l)).toBe('Fängt an')
    expect([dauer(4200), dauer(133_000)]).toEqual(['4 s', '2:13 min'])
  })
})

const NOTIZ = `---\ncode: ~/x\n---\n# Probe\n## Etappe 1: Rechnen\n- [ ] Summe reparieren\n  - nur ganze Zahlen\n- [x] schon da\n- [ ] doppelt\n- [ ] doppelt\n- [ ] zweite\n- [ ] dritte\n`

describe('Auftrag', () => {
  it('findet nur offene, eindeutige Aufgaben und nennt Abschnitt und Unterpunkte', () => {
    const a = findeAufgabe(PROJEKT, NOTIZ, 99, '- [ ] Summe reparieren')!
    expect(a.zeile).toBe(5)
    expect(findeAufgabe(PROJEKT, NOTIZ, 7, '- [ ] schon da')).toBeNull()
    expect(findeAufgabe(PROJEKT, NOTIZ, 99, '- [ ] doppelt')).toBeNull()
    expect(findeAufgabe(PROJEKT, NOTIZ, 9, '- [ ] doppelt')?.zeile).toBe(9)
    const text = baueAuftrag('Probe', a, NOTIZ, NOTIZ, 'Bitte mit Test')
    expect(text).toContain('Abschnitt: Probe > Etappe 1: Rechnen\nAufgabe: Summe reparieren\n  - nur ganze Zahlen')
    expect(text).toContain('Dazu von mir:\nBitte mit Test')
  })

  it('sperrt Commit und Push, lässt verbundene Dienste weg und umgeht nie die Rechte', () => {
    const a = laufArgumente('')
    expect(a[a.indexOf('--disallowedTools') + 1]).toMatch(/git commit.*git push/)
    expect(a).toContain('--strict-mcp-config')
    expect(a[a.indexOf('--permission-mode') + 1]).toBe('acceptEdits')
    expect(a.join(' ')).not.toMatch(/bypass|dangerously/)
    expect(a).not.toContain('--resume')
    expect(laufArgumente(SITZUNG).slice(-2)).toEqual(['--resume', SITZUNG])
    expect(claudeSkript('/x', SITZUNG)).toContain(`claude --resume ${SITZUNG}\n`)
    expect(() => claudeSkript('/x', '$(boese)')).toThrow()
  })
})

let wurzel = ''
let notiz = NOTIZ
let vertraut = true
const gemeldet: Lauf[][] = []
const beendet: Lauf[] = []
beforeEach(() => {
  // Code-Ordner müssen im Benutzerordner liegen, deshalb nicht im allgemeinen Zwischenordner.
  wurzel = realpathSync(mkdtempSync(join(homedir(), '.vault-dashboard-test-')))
  for (const o of ['vault', 'code/probe', 'fremd']) mkdirSync(join(wurzel, o), { recursive: true })
  notiz = NOTIZ.replace('~/x', join(wurzel, 'code/probe'))
  gemeldet.length = 0
  beendet.length = 0
  vertraut = true
})
afterEach(() => rmSync(wurzel, { recursive: true }))

/** Ein Skript, das sich wie Claude Code verhält */
function ersatz(zeilen: object[], danach = ''): string {
  const pfad = join(wurzel, 'claude')
  writeFileSync(join(wurzel, 'strom'), zeilen.map((z) => JSON.stringify(z)).join('\n') + '\n')
  writeFileSync(pfad, `#!/bin/sh\ncat > '${wurzel}/eingabe'\npwd > '${wurzel}/wo'\nprintf '%s\\n' "$@" > '${wurzel}/argumente'\ncat '${wurzel}/strom'\n${danach}\n`)
  chmodSync(pfad, 0o755)
  return pfad
}
const baue = (claude: string | null): Claudelaeufe =>
  new Claudelaeufe({
    fach: new Ablagefach(join(wurzel, 'laeufe.json')),
    vault: join(wurzel, 'vault'),
    lies: (p) => Promise.resolve(p === PROJEKT ? notiz : null),
    melde: (l) => gemeldet.push(l),
    beendet: (l) => beendet.push(l),
    nurIn: join(wurzel, 'code'),
    vertraut: () => Promise.resolve(vertraut),
    finde: () => Promise.resolve(claude)
  })
const sende = (l: Claudelaeufe) => l.sende(PROJEKT, PROJEKT, 5, '- [ ] Summe reparieren', ' mit Test ')
const warteAuf = (l: Claudelaeufe, stand: Lauf['stand']) => vi.waitFor(async () => expect((await l.liste())[0]?.stand).toBe(stand), { timeout: 5000, interval: 15 })

describe('Läufe', () => {
  it('startet im Projektordner, meldet den Verlauf und übersteht den Neustart', async () => {
    const l = baue(ersatz(STROM))
    expect((await sende(l)).art).toBe('gesendet')
    await warteAuf(l, 'fertig')
    expect(readFileSync(join(wurzel, 'wo'), 'utf8').trim()).toBe(join(wurzel, 'code/probe'))
    expect(readFileSync(join(wurzel, 'eingabe'), 'utf8')).toContain('Aufgabe: Summe reparieren')
    await vi.waitFor(() => expect(gemeldet.at(-1)?.[0]?.stand).toBe('fertig'))
    expect(l.arbeitet()).toBe(0)
    await vi.waitFor(async () => expect((await baue(null).liste())[0]).toMatchObject({ stand: 'fertig', sitzung: SITZUNG, zusatz: 'mit Test' }))
  })

  it('startet in einem neuen Ordner erst nach einem Ja, auch beim Antworten und Wiederholen', async () => {
    const l = baue(ersatz(STROM))
    vertraut = false
    expect(await sende(l)).toMatchObject({ art: 'vertrauen', ordner: join(wurzel, 'code/probe'), herkunft: '' })
    expect([l.arbeitet(), await l.liste()]).toEqual([0, []])
    vertraut = true
    expect((await sende(l)).art).toBe('gesendet')
    await vi.waitFor(() => expect(l.arbeitet()).toBe(0), { timeout: 5000, interval: 15 })
    const [lauf] = await l.liste()
    vertraut = false
    expect([(await l.antworte(lauf!.id, 'weiter')).art, (await l.starteNochmal(lauf!.id)).art, l.arbeitet()]).toEqual(['vertrauen', 'vertrauen', 0])
  })

  it('führt nach einer Rückfrage dieselbe Sitzung weiter', async () => {
    const l = baue(ersatz([init, endet('Rückfrage: Welche Farbe?')]))
    await sende(l)
    await warteAuf(l, 'frage')
    const { id } = (await l.liste())[0]!
    ersatz([init, endet('Jetzt blau.')])
    expect((await l.antworte(id, 'Blau')).art).toBe('gesendet')
    await warteAuf(l, 'fertig')
    expect(readFileSync(join(wurzel, 'argumente'), 'utf8')).toContain(`--resume\n${SITZUNG}`)
    expect(readFileSync(join(wurzel, 'eingabe'), 'utf8')).toBe('Blau')
    expect((await l.liste())[0]!.schritte.map((s) => s.text)).toEqual(['Welche Farbe?', 'Blau'])
    expect(await l.fuersTerminal(id)).toEqual({ ordner: join(wurzel, 'code/probe'), sitzung: SITZUNG })
  })

  it('arbeitet mehrere Aufgaben der Reihe nach ab und liest jede erst dann aus der Notiz', async () => {
    const l = baue(ersatz([init, endet('ok')], `cat '${wurzel}/eingabe' >> '${wurzel}/alle'; sleep 0.1`))
    const schicke = (zeile: number, kern: string) => l.sende(PROJEKT, PROJEKT, zeile, kern, '')
    expect((await sende(l)).art).toBe('gesendet')
    expect((await schicke(10, '- [ ] zweite')).art).toBe('gesendet')
    expect((await schicke(11, '- [ ] dritte')).art).toBe('gesendet')
    expect((await schicke(10, '- [ ] zweite')).art).toBe('fehler')
    expect((await l.liste()).filter((x) => x.stand === 'wartet').length).toBeGreaterThanOrEqual(2)
    // Während sie wartet, wird die dritte von Hand abgehakt.
    notiz = notiz.replace('- [ ] dritte', '- [x] dritte')
    await vi.waitFor(async () => expect(l.arbeitet()).toBe(0), { timeout: 5000 })
    const nach = new Map((await l.liste()).map((x) => [x.aufgabe, x]))
    expect([nach.get('Summe reparieren')?.stand, nach.get('zweite')?.stand, nach.get('dritte')?.stand]).toEqual(['fertig', 'fertig', 'angehalten'])
    expect(nach.get('dritte')?.hinweis).toMatch(/schon erledigt/)
    expect([...readFileSync(join(wurzel, 'alle'), 'utf8').matchAll(/^Aufgabe: (.+)$/gm)].map((m) => m[1])).toEqual(['Summe reparieren', 'zweite'])
    expect(beendet.map((x) => x.aufgabe)).toEqual(['Summe reparieren', 'zweite'])
  })

  it('hält nach dem Anhalten die Schlange an und startet erst auf Wunsch weiter', async () => {
    const l = baue(ersatz([init], 'exec sleep 20'))
    await sende(l)
    await l.sende(PROJEKT, PROJEKT, 10, '- [ ] zweite', '')
    await l.sende(PROJEKT, PROJEKT, 11, '- [ ] dritte', '')
    const id = async (a: string) => (await l.liste()).find((x) => x.aufgabe === a)!.id
    await l.raeumeWeg(await id('dritte'))
    await vi.waitFor(async () => expect((await l.liste()).find((x) => x.aufgabe === 'Summe reparieren')?.stand).toBe('laeuft'))
    await l.halteAn(await id('Summe reparieren'))
    await vi.waitFor(() => expect(l.arbeitet()).toBe(0), { timeout: 5000 })
    expect((await l.liste()).map((x) => [x.aufgabe, x.stand])).toEqual([['zweite', 'angehalten'], ['Summe reparieren', 'angehalten']])
    ersatz([init, endet('ok')])
    expect((await l.starteNochmal(await id('zweite'))).art).toBe('gesendet')
    await warteAuf(l, 'fertig')
  })

  it('schreibt verständliche Mitteilungen, aber nicht fürs Anhalten', () => {
    const l = { ...leer(), aufgabe: 'Den **Test** in [[A/B.md|Blatt]] prüfen' }
    expect(mitteilung({ ...l, stand: 'fertig', ergebnis: '\n`npm test` läuft.\nMehr' })).toEqual({ titel: 'Claude ist fertig', text: 'Den Test in Blatt prüfen\nnpm test läuft.' })
    expect(mitteilung({ ...l, stand: 'frage', ergebnis: 'Welche Farbe?' })?.titel).toBe('Claude hat eine Frage')
    expect(mitteilung({ ...l, stand: 'fehler', hinweis: 'Kontingent' })?.text).toMatch(/Kontingent/)
    for (const stand of ['angehalten', 'laeuft', 'wartet'] as const) expect(mitteilung({ ...l, stand })).toBeNull()
  })

  it('arbeitet je Ordner nur an einer Aufgabe und lässt sich anhalten', async () => {
    const l = baue(ersatz([init], 'exec sleep 20'))
    const [a, b] = await Promise.all([sende(l), sende(l)])
    expect([a.art, b.art].sort()).toEqual(['fehler', 'gesendet'])
    expect(l.arbeitet()).toBe(1)
    const { id } = (await l.liste())[0]!
    // Wird die App jetzt beendet, steht der Lauf danach nicht mehr als laufend da.
    await vi.waitFor(async () => expect((await baue(null).liste())[0]?.stand).toBe('angehalten'))
    await l.raeumeWeg(id)
    expect(await l.liste()).toHaveLength(1)
    await l.halteAn(id)
    await warteAuf(l, 'angehalten')
    await l.raeumeWeg(id)
    expect(await l.liste()).toEqual([])
  })

  it('erklärt Fehler, statt hängen zu bleiben', async () => {
    const l = baue(ersatz([], "echo 'Not logged in. Please run /login' >&2; exit 1"))
    await sende(l)
    await warteAuf(l, 'fehler')
    expect((await l.liste())[0]!.hinweis).toMatch(/nicht angemeldet/)
    expect(await sende(baue(null))).toMatchObject({ art: 'fehler', text: expect.stringContaining('Claude Code ist auf diesem Mac nicht zu finden.') })
  })

  it('arbeitet nie im Vault, in fremden Ordnern oder an etwas anderem als Projektaufgaben', async () => {
    const l = baue(ersatz(STROM))
    for (const ordner of [join(wurzel, 'fremd'), join(wurzel, 'vault'), join(wurzel, 'gibtsnicht'), '/tmp']) {
      notiz = NOTIZ.replace('~/x', ordner)
      expect((await sende(l)).art).toBe('fehler')
    }
    const ohneGrenze = new Claudelaeufe({
      fach: new Ablagefach(join(wurzel, 'b.json')), vault: join(wurzel, 'vault'), lies: () => Promise.resolve(notiz), melde: () => undefined, vertraut: () => Promise.resolve(true),
      finde: () => Promise.reject(new Error('darf nicht starten'))
    })
    for (const ordner of [join(wurzel, 'vault'), wurzel]) {
      notiz = NOTIZ.replace('~/x', ordner)
      expect(await sende(ohneGrenze)).toMatchObject({ text: expect.stringMatching(/Vault/) })
    }
    expect((await l.sende('00 Kontext/Über mich.md', '00 Kontext/Über mich.md', 5, '- [ ] x', '')).art).toBe('fehler')
    expect(await l.liste()).toEqual([])
  })
})
