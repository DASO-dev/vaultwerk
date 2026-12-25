import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Claudechats } from '../src/main/claudechat'
import { Ablagefach } from '../src/main/einstellungen'
import { zerlegeAntwort } from '../src/shared/antworttext'
import { aufgabenIn, baueChateingabe, chatArgumente, liesChats, titelAus, verarbeiteChat, type Chat, type Chatart, type Chatmeldung, type Chatstand } from '../src/shared/chat'
import { verarbeite, type Lauf } from '../src/shared/claudelauf'
import { setzeSprache } from '../src/shared/sprache'

const SITZUNG = '62c338bb-87e6-41ff-b726-0f6a0391cd3c'
const PROJEKT = '02 Projekte/Probe/Probe.md'
const init = { type: 'system', subtype: 'init', session_id: SITZUNG }
const stueck = (text: string) => ({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } })
const sagt = (text: string) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
const nutzt = (id: string, name: string, input: object) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
const bekam = (id: string) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id }] } })
const endet = (result: string, mehr = {}) => ({ type: 'result', subtype: 'success', is_error: false, result, ...mehr })
const leer = (): Chatstand => ({ sitzung: '', nachricht: { von: 'claude', text: '', zeit: 0 }, entsteht: '', gemeldet: false })

afterEach(() => setzeSprache('de'))

describe('Antwort im Chat lesen', () => {
  it('zeigt den Text, während er entsteht, und am Ende die ganze Antwort', () => {
    const nach = (e: object[]) => e.reduce((s: Chatstand, x) => verarbeiteChat(s, x, '/w'), leer())
    expect(nach([init, stueck('Ich '), stueck('sehe')])).toMatchObject({ sitzung: SITZUNG, entsteht: 'Ich sehe', gemeldet: false })
    const s = nach([init, stueck('Ich sehe nach.'), sagt('Ich sehe nach.'), nutzt('1', 'Edit', { file_path: '/w/a.ts' }), bekam('1'), stueck('Fertig'), sagt('Fertig.\n- [ ] Eins'), endet('Fertig.\n- [ ] Eins')])
    expect(s.nachricht.text).toBe('Fertig.\n- [ ] Eins')
    expect(s.nachricht.schritte!.map((x) => x.text)).toEqual(['Ich sehe nach.', 'Ändert a.ts'])
    expect(s).toMatchObject({ entsteht: '', gemeldet: true, nachricht: { dateien: ['a.ts'] } })
    expect(nach([endet('limit reached', { is_error: true })]).nachricht).toMatchObject({ text: '', fehler: 'limit reached' })
    // Unteragenten reden nicht mit.
    expect(nach([{ ...stueck('x'), parent_tool_use_id: 'a' }]).entsteht).toBe('')
  })

  it('merkt sich geänderte Dateien auch, wenn die App auf Englisch steht', () => {
    setzeSprache('en')
    const lauf = { schritte: [], plan: [], dateien: [], abgelehnt: [], stand: 'laeuft' } as unknown as Lauf
    expect([nutzt('1', 'Write', { file_path: '/w/a.ts' }), bekam('1')].reduce((l, e) => verarbeite(l, e, '/w'), lauf).dateien).toEqual(['a.ts'])
  })

  it('erlaubt nur, was zur Art passt', () => {
    const wert = (art: Chatart, name: string): string | undefined => {
      const a = chatArgumente(art, '')
      return a[a.indexOf(name) + 1]
    }
    expect([wert('reden', '--tools'), wert('lesen', '--tools')]).toEqual(['WebSearch', 'Read,Glob,Grep,Skill'])
    expect(wert('aendern', '--disallowedTools')).toContain('git push')
    // Tests darf Claude selbst starten, beliebige Programme nicht.
    const erlaubt = wert('aendern', '--allowedTools')!.split(',')
    expect(erlaubt).toEqual(expect.arrayContaining(['Bash(node --test *)', 'Bash(npm test)']))
    expect(erlaubt.filter((x) => /^Bash\((?:node|npm|npx)(?: run)? ?\*/.test(x) || /install/.test(x))).toEqual([])
    for (const art of ['reden', 'lesen', 'aendern'] as const) {
      expect(chatArgumente(art, '')).toEqual(expect.arrayContaining(['--strict-mcp-config', '--permission-prompts', 'none']))
      expect(chatArgumente(art, SITZUNG).slice(-2)).toEqual(['--resume', SITZUNG])
    }
  })

  it('schickt die Notiz nur mit, wenn es nötig ist', () => {
    expect(baueChateingabe('Hallo', 'Probe', null, false)).toBe('Hallo')
    expect(baueChateingabe('Hallo', 'Probe', 'N', true)).toBe('Das ist die Notiz zum Projekt „Probe“:\n<projektnotiz>\nN\n</projektnotiz>\n\nHallo')
    expect(baueChateingabe('Hallo', 'Probe', 'N', false)).toContain('hat sich geändert')
    expect(baueChateingabe('Hallo', 'Probe', null, false, 'aendern')).toMatch(/^Die Person hat umgestellt[^]*lesen und ändern[^]*\n\nHallo$/)
  })

  it('findet vorgeschlagene Aufgaben, aber nicht in Code', () => {
    expect(aufgabenIn('Vorschlag:\n- [ ] Eins\n  * [ ] Zwei\n- [x] Fertig\n- Drei\n```\n- [ ] Code\n```\n- [ ] Vier')).toEqual(['Eins', 'Zwei', 'Vier'])
    expect(titelAus('\n  Wie   geht das?\nMehr')).toBe('Wie geht das?')
  })

  it('zerlegt Listen, Tabellen und Code, auch wenn der Text noch entsteht', () => {
    const arten = (text: string) => zerlegeAntwort(text).map((x) => x.art)
    expect(arten('# T\nText\n\n1. a\n   - b\n> z\n---\n| A | B |\n|---|---|\n| 1 | 2 |\nEnde')).toEqual(['titel', 'absatz', 'punkt', 'punkt', 'zitat', 'tabelle', 'absatz'])
    expect(zerlegeAntwort('```ts\nconst a = 1\n')).toEqual([{ art: 'code', sprache: 'ts', text: 'const a = 1\n' }])
    expect(zerlegeAntwort('  2. [x] ja')).toEqual([{ art: 'punkt', text: 'ja', tiefe: 1, nummer: '2', kasten: 'fertig' }])
    expect(arten('| A | B |')).toEqual(['absatz'])
  })

  it('liest gemerkte Gespräche und beendet abgebrochene', () => {
    const c = { id: 'a', projekt: PROJEKT, titel: 'x', art: 'lesen', laeuft: true, nachrichten: [{ von: 'du', text: 'x', zeit: 1 }, { von: 'claude', text: 'hal', zeit: 1 }] }
    expect(liesChats([c, null, { id: 5 }, { ...c, art: 'x' }], 'Abgebrochen')).toMatchObject([{ laeuft: false, nachrichten: [{}, { text: 'hal', fehler: 'Abgebrochen' }] }])
    expect(liesChats('x', '')).toEqual([])
  })
})

describe('Gespräche', () => {
  let wurzel = ''
  let notiz = ''
  let belegt = false
  let vertraut = true
  let frei = 0
  const gemeldet: Chatmeldung[] = []
  const beendet: Chat[] = []
  beforeEach(() => {
    vertraut = true
    wurzel = realpathSync(mkdtempSync(join(homedir(), '.vaultwerk-test-')))
    for (const o of ['vault', 'code/probe', 'fremd']) mkdirSync(join(wurzel, o), { recursive: true })
    notiz = `---\ncode: ${join(wurzel, 'code/probe')}\n---\n# Probe\n`
    belegt = false
    frei = 0
    gemeldet.length = beendet.length = 0
  })
  afterEach(() => rmSync(wurzel, { recursive: true }))

  function ersatz(zeilen: object[], danach = ''): string {
    const pfad = join(wurzel, 'claude')
    writeFileSync(join(wurzel, 'strom'), zeilen.map((z) => JSON.stringify(z)).join('\n') + '\n')
    writeFileSync(pfad, `#!/bin/sh\ncat > '${wurzel}/eingabe'\npwd > '${wurzel}/wo'\nprintf '%s\\n' "$@" > '${wurzel}/argumente'\ncat '${wurzel}/strom'\n${danach}\n`)
    chmodSync(pfad, 0o755)
    return pfad
  }
  const lies = (name: string): string => readFileSync(join(wurzel, name), 'utf8')
  const baue = (claude: string | null): Claudechats =>
    new Claudechats({
      fach: new Ablagefach(join(wurzel, 'chats.json')),
      vault: join(wurzel, 'vault'),
      ablage: join(wurzel, 'gespraeche'),
      lies: (p) => Promise.resolve(p === PROJEKT ? notiz : null),
      melde: (m) => gemeldet.push(m),
      beendet: (c) => beendet.push(c),
      belegt: () => belegt,
      vertraut: () => Promise.resolve(vertraut),
      frei: () => void frei++,
      nurIn: join(wurzel, 'code'),
      finde: () => Promise.resolve(claude)
    })
  const ruht = (c: Claudechats) => vi.waitFor(() => expect(c.arbeitet()).toBe(0), { timeout: 5000, interval: 15 })
  const id = (e: Awaited<ReturnType<Claudechats['sende']>>): string => (e.art === 'gesendet' ? e.id : e.art === 'fehler' ? e.text : e.art)

  it('antwortet, setzt dieselbe Sitzung fort und übersteht den Neustart', async () => {
    const c = baue(ersatz([init, sagt('Hallo!'), endet('Hallo!')]))
    const chat = id(await c.sende('', PROJEKT, ' Wer bist du? ', 'lesen'))
    await ruht(c)
    expect(lies('wo').trim()).toBe(join(wurzel, 'code/probe'))
    expect(lies('eingabe')).toContain('<projektnotiz>')
    expect((await c.liste())[0]).toMatchObject({ id: chat, titel: 'Wer bist du?', sitzung: SITZUNG, laeuft: false, nachrichten: [{ von: 'du', text: 'Wer bist du?' }, { von: 'claude', text: 'Hallo!' }] })

    expect(id(await c.sende(chat, PROJEKT, 'Und weiter?', 'lesen'))).toBe(chat)
    await ruht(c)
    expect([lies('eingabe'), lies('argumente').includes(`--resume\n${SITZUNG}`)]).toEqual(['Und weiter?', true])
    // Eine geänderte Notiz geht wieder mit.
    notiz += '- [ ] Neu\n'
    await c.sende(chat, PROJEKT, 'Jetzt?', 'lesen')
    await ruht(c)
    expect(lies('eingabe')).toMatch(/hat sich geändert[^]*Neu[^]*Jetzt\?$/)
    expect([beendet.length, frei]).toEqual([3, 3])
    await vi.waitFor(async () => expect((await baue(null).liste())[0]?.nachrichten).toHaveLength(6))
    expect(await c.fuersTerminal(chat)).toEqual({ ordner: join(wurzel, 'code/probe'), sitzung: SITZUNG })
    await c.loesche(chat)
    expect([await c.liste(), gemeldet.at(-1)]).toEqual([[], { weg: chat }])
  })

  it('fragt vor dem ersten Mal in einem Ordner, auch beim Lesen. Ohne Code gibt es nichts zu fragen', async () => {
    const c = baue(ersatz([init, sagt('Hallo!'), endet('Hallo!')]))
    vertraut = false
    for (const art of ['lesen', 'aendern'] as const) expect(await c.sende('', PROJEKT, 'Hallo', art)).toMatchObject({ art: 'vertrauen', ordner: join(wurzel, 'code/probe') })
    expect([c.arbeitet(), await c.liste()]).toEqual([0, []])
    expect((await c.sende('', PROJEKT, 'Hallo', 'reden')).art).toBe('gesendet')
    await ruht(c)
  })

  it('redet ohne Code-Ordner in einem leeren Ordner', async () => {
    notiz = '# Ohne Code\n'
    const c = baue(ersatz([init, endet('Ja')]))
    expect((await c.sende('', PROJEKT, 'x', 'lesen')).art).toBe('fehler')
    await c.sende('', PROJEKT, 'x', 'reden')
    await ruht(c)
    expect(lies('wo').trim()).toBe(join(wurzel, 'gespraeche'))
  })

  it('ändert nie gleichzeitig mit einer Aufgabe, lesen geht', async () => {
    const c = baue(ersatz([init, endet('ok')], 'sleep 0.3'))
    belegt = true
    expect(id(await c.sende('', PROJEKT, 'x', 'aendern'))).toMatch(/arbeitet Claude gerade/)
    expect((await c.sende('', PROJEKT, 'x', 'lesen')).art).toBe('gesendet')
    belegt = false
    expect((await c.sende('', PROJEKT, 'y', 'aendern')).art).toBe('gesendet')
    expect([c.aendertIn(join(wurzel, 'code/probe')), c.aendertIn(join(wurzel, 'fremd'))]).toEqual([true, false])
    expect((await c.sende('', PROJEKT, 'z', 'aendern')).art).toBe('fehler')
    await ruht(c)
  })

  it('lässt sich anhalten und behält, was schon da stand', async () => {
    const c = baue(ersatz([init, stueck('Der Anfang')], 'exec sleep 20'))
    const chat = id(await c.sende('', PROJEKT, 'x', 'lesen'))
    await vi.waitFor(async () => expect((await c.liste())[0]?.nachrichten[1]?.text).toBe('Der Anfang'), { timeout: 5000 })
    expect((await c.sende(chat, PROJEKT, 'nochmal', 'lesen')).art).toBe('fehler')
    c.halteAn(chat)
    await ruht(c)
    expect((await c.liste())[0]!.nachrichten[1]).toMatchObject({ text: 'Der Anfang', fehler: 'Von dir angehalten.' })
    expect(beendet).toEqual([])
  })

  it('lehnt Unpassendes ab', async () => {
    const c = baue(ersatz([endet('x')]))
    for (const [i, p, x] of [['', PROJEKT, '  '], ['', '01 Inbox/x.md', 'x'], ['weg', PROJEKT, 'x'], ['', PROJEKT, 'x'.repeat(20_001)]] as const) {
      expect((await c.sende(i, p, x, 'lesen')).art, x.slice(0, 5)).toBe('fehler')
    }
    notiz = `---\ncode: ${join(wurzel, 'fremd')}\n---\n`
    expect((await c.sende('', PROJEKT, 'x', 'lesen')).art).toBe('fehler')
    expect((await baue(null).sende('', PROJEKT, 'x', 'reden')).art).toBe('fehler')
  })
})
