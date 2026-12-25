import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Jede Stelle hier schützt Notizen oder den Mac. Nimmt jemand den Schutz heraus, muss ein Test rot werden.

const kanaele = new Map<string, (e: unknown, ...werte: unknown[]) => unknown>()
const sitzung = {
  setPermissionRequestHandler: vi.fn(),
  setPermissionCheckHandler: vi.fn(),
  setDevicePermissionHandler: vi.fn(),
  on: vi.fn(),
  webRequest: { onBeforeRequest: vi.fn() },
  setProxy: vi.fn(() => Promise.resolve()),
  protocol: { handle: vi.fn() }
}
vi.mock('electron', () => ({
  ipcMain: { handle: (k: string, tu: (e: unknown) => unknown) => void kanaele.set(k, tu), on: (k: string, tu: (e: unknown) => unknown) => void kanaele.set(`on ${k}`, tu) },
  session: { fromPartition: () => sitzung },
  webContents: { fromId: () => undefined }
}))

import { Einrichtung } from '../src/main/einrichtung'
import { Pluginraum, sperreFuerPlugins, type Pluginumfeld } from '../src/main/pluginraum'
import { Ablagefach } from '../src/main/einstellungen'
import { beschreibeOrdner, herkunftAus, Vertrauen } from '../src/main/vertrauen'
import { sichererPfad } from '../src/main/vault/sperre'
import { alsPlugin, type Manifest, type Recht } from '../src/shared/fremdplugins'
import { ausfuehrung } from '../src/shared/claudelauf'
import { registriere, setzePluginstaende } from '../src/shared/plugins'
import type { Eintrag } from '../src/shared/schnittstelle'

let o = ''
beforeEach(() => (o = realpathSync(mkdtempSync(join(tmpdir(), 'schutz-')))))
afterEach(() => rmSync(o, { recursive: true }))

it('lässt keine Verknüpfung aus dem Vault hinaus, egal wie die Datei dort heißt', async () => {
  mkdirSync(join(o, 'v'))
  mkdirSync(join(o, 'daneben mit langem Namen'))
  writeFileSync(join(o, 'daneben mit langem Namen/Ganz normale Notiz.md'), 'geheim')
  symlinkSync(join(o, 'daneben mit langem Namen/Ganz normale Notiz.md'), join(o, 'v/Notiz.md'))
  symlinkSync(join(o, 'daneben mit langem Namen'), join(o, 'v/Ordner'))
  for (const p of ['Notiz.md', 'Ordner/Ganz normale Notiz.md', '../daneben mit langem Namen/Ganz normale Notiz.md']) await expect(sichererPfad(join(o, 'v'), p), p).rejects.toThrow('nicht erlaubt')
})

it('erlaubt Claude genau diese Befehle. Kommt einer dazu, soll das hier auffallen', () => {
  const a = ausfuehrung()
  const wert = (name: string): string[] => a[a.indexOf(name) + 1]!.split(',')
  expect(wert('--allowedTools').sort()).toEqual(
    [
      ...['test', 'typecheck', 'lint', 'build', 'check'].flatMap((s) => [`Bash(npm run ${s})`, `Bash(npm run -s ${s})`]),
      'Bash(npm test)', 'Bash(npm test *)', 'Bash(npm run test *)', 'Bash(node --test)', 'Bash(node --test *)', 'Bash(npx tsc --noEmit)', 'Bash(npx tsc --noEmit *)', 'Bash(npx vitest run)', 'Bash(npx vitest run *)'
    ].sort()
  )
  expect(wert('--disallowedTools')).toEqual(expect.arrayContaining(['Bash(git commit *)', 'Bash(git push *)', 'Bash(git reset *)', 'Bash(rm *)']))
})

it('gibt Claude beim Sortieren kein einziges Werkzeug', () => {
  const quelle = readFileSync('src/main/claude.ts', 'utf8')
  expect([...quelle.matchAll(/'--tools',\s*('[^']*')/g)].map((t) => t[1])).toEqual(["''"])
  expect(quelle).not.toMatch(/allowedTools|bypass|dangerously/)
})

it('öffnet jedes Fenster abgeschottet und mit strenger Inhaltsregel', () => {
  const haupt = readFileSync('src/main/index.ts', 'utf8') + readFileSync('src/main/extras.ts', 'utf8')
  const fenster = haupt.split('new BrowserWindow(').slice(1)
  expect(fenster.length).toBeGreaterThan(0)
  for (const f of fenster) expect(f.slice(0, 1600)).toMatch(/contextIsolation: true[^]*sandbox: true|sandbox: true[^]*contextIsolation: true/)
  expect(haupt).not.toMatch(/nodeIntegration: true|webSecurity: false|sandbox: false/)
  const regel = /const csp = "([^"]*)"/.exec(readFileSync('electron.vite.config.ts', 'utf8'))?.[1] ?? ''
  expect(regel).toMatch(/default-src '(?:self|none)'/)
  expect(regel).not.toMatch(/script-src[^;]*(?:unsafe|\*|https?:)|default-src[^;]*(?:\*|https?:)/)
})

describe('Plugins', () => {
  const manifest = (permissions: Recht[]): Manifest => ({ id: 'probe', name: { en: 'Probe' }, description: { en: 'x' }, version: '1.0.0', author: 'x', icon: 'haken', category: 'planning', minApp: '1.0.0', permissions, settings: [] }) as unknown as Manifest
  const gespeichert: string[] = []
  const rahmen = {}
  const absender = { id: 7, mainFrame: rahmen, getType: () => 'webview' }
  let rechte: Recht[] = []

  const starte = (): void => {
    kanaele.clear()
    gespeichert.length = 0
    registriere(alsPlugin(manifest(['notes.read', 'notes.write'])))
    setzePluginstaende({ probe: { an: true } } as never)
    const raum = new Pluginraum(
      {
        plugins: { finde: (id: string) => (id === 'probe' ? manifest(rechte) : null) },
        fach: { lies: () => Promise.resolve(undefined), setze: () => Promise.resolve() },
        eintraege: () => [],
        lies: () => Promise.resolve({ text: 'geheim', version: '1', schreibbar: true }),
        speichere: (pfad: string) => (gespeichert.push(pfad), Promise.resolve({ art: 'gespeichert', version: '2' })),
        oeffne: () => undefined,
        hinweis: () => undefined
      } as unknown as Pluginumfeld,
      '/preload.js'
    )
    raum.starte()
    ;(raum as unknown as { raeume: Map<number, string> }).raeume.set(7, 'probe')
    ;(raum as unknown as { bereiteVor: (id: string, s: unknown) => void }).bereiteVor('probe', sitzung)
  }
  const rufe = async (kanal: string, ...werte: unknown[]): Promise<unknown> => kanaele.get(`plugin-api:${kanal}`)!({ sender: absender, senderFrame: rahmen }, ...werte)
  afterEach(() => setzePluginstaende({}))

  it('lesen und schreiben nur mit dem Recht dazu', async () => {
    rechte = []
    starte()
    await expect(rufe('notes.read', 'a.md')).rejects.toThrow('Missing permission')
    await expect(rufe('notes.write', 'a.md', 'x', '1')).rejects.toThrow('Missing permission')
    await expect(rufe('notes.create', 'a.md', 'x')).rejects.toThrow('Missing permission')
    rechte = ['notes.read']
    expect(await rufe('notes.read', 'a.md')).toMatchObject({ text: 'geheim' })
    await expect(rufe('notes.write', 'a.md', 'x', '1')).rejects.toThrow('Missing permission')
    expect(gespeichert).toEqual([])
    // Ein eingebetteter Rahmen und eine fremde Ansicht dürfen gar nichts.
    await expect(async () => kanaele.get('plugin-api:notes.read')!({ sender: absender, senderFrame: {} }, 'a.md')).rejects.toThrow('Not allowed')
    await expect(async () => kanaele.get('plugin-api:notes.read')!({ sender: { ...absender, id: 8 }, senderFrame: rahmen }, 'a.md')).rejects.toThrow('Not allowed')
  })

  it('kommen nicht ins Internet und bekommen keine Freigaben', () => {
    starte()
    const filter = sitzung.webRequest.onBeforeRequest.mock.lastCall![0] as (a: { url: string }, antwort: (r: { cancel: boolean }) => void) => void
    const gesperrt = (url: string): boolean => {
      let r = false
      filter({ url }, (x) => (r = x.cancel))
      return r
    }
    expect(['https://example.com', 'http://127.0.0.1:80', 'ws://example.com', 'file:///etc/hosts', 'vault://datei/a.md', 'plugin://anderes/main.js'].map(gesperrt)).toEqual(Array(6).fill(true))
    expect(gesperrt('plugin://probe/main.js')).toBe(false)
    expect(sitzung.setProxy).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'fixed_servers', proxyBypassRules: '<-loopback>' }))
    const antwort = vi.fn()
    ;(sitzung.setPermissionRequestHandler.mock.lastCall![0] as (a: unknown, b: unknown, c: unknown) => void)(null, 'media', antwort)
    expect([antwort.mock.lastCall, (sitzung.setPermissionCheckHandler.mock.lastCall![0] as () => boolean)()]).toEqual([[false], false])
    const raum = readFileSync('src/main/pluginraum.ts', 'utf8')
    for (const regel of ["default-src 'none'", "connect-src 'self'", "webrtc 'block'", "form-action 'none'"]) expect(raum).toContain(regel)
    expect(readFileSync('src/main/index.ts', 'utf8')).toContain("'MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'")
  })

  it('erreichen keinen Befehl der App', async () => {
    const { ipcMain } = await import('electron')
    sperreFuerPlugins()
    const tu = vi.fn(() => 'geheim')
    ipcMain.handle('vault:lesen', tu)
    expect(() => kanaele.get('vault:lesen')!({ sender: absender })).toThrow('Not allowed')
    expect(kanaele.get('vault:lesen')!({ sender: { getType: () => 'window' } })).toBe('geheim')
    expect(tu).toHaveBeenCalledOnce()
  })
})

it('überschreibt beim Einrichten nichts, was in der Zwischenzeit entstanden ist', async () => {
  mkdirSync(join(o, 'v/Projekte/Haus'), { recursive: true })
  writeFileSync(join(o, 'v/Projekte/Haus/Plan.md'), 'x')
  writeFileSync(join(o, 'v/Projekte/Haus/Skizze.md'), 'x')
  const e = (pfad: string, art = 'notiz'): Eintrag => ({ pfad, art, geaendert: 1, groesse: 1 }) as Eintrag
  // Die Liste kennt die Hauptnotiz noch nicht, auf der Platte ist sie schon da.
  writeFileSync(join(o, 'v/Projekte/Haus/Haus.md'), 'Meine Notiz')
  const ergebnis = await new Einrichtung(join(o, 'aufbau.json')).richteEin(join(o, 'v'), [e('Projekte', 'ordner'), e('Projekte/Haus', 'ordner'), e('Projekte/Haus/Plan.md'), e('Projekte/Haus/Skizze.md')], {
    sprache: 'de', ordner: { inbox: 'Inbox', projekte: 'Projekte', tagesnotizen: 'Daily', bereiche: '', ressourcen: '' }, projekte: ['Projekte/Haus'], nurNotizen: false
  })
  expect(ergebnis).toEqual({ art: 'fertig', angelegt: expect.arrayContaining(['Inbox/', 'Daily/']) })
  expect(readFileSync(join(o, 'v/Projekte/Haus/Haus.md'), 'utf8')).toBe('Meine Notiz')
})

describe('Brain Dump', () => {
  it('nimmt einen Eintrag erst weg, wenn er am neuen Ort steht', async () => {
    const platte = new Map([['Inbox/Brain Dump.md', '# Brain Dump\n\n- Bank bauen\n'], ['Projekte/Haus.md', '---\nstatus: aktiv\n---\n## Ideen\n']])
    let gesperrt = true
    const speicher = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, w: string) => void speicher.set(k, w) })
    vi.stubGlobal('window', {
      dashboard: {
        liesNotiz: (p: string) => Promise.resolve(platte.has(p) ? { text: platte.get(p)!, version: platte.get(p)!, schreibbar: true } : null),
        speichereNotiz: (p: string, text: string) => (gesperrt && p.startsWith('Projekte') ? Promise.reject(new Error('voll')) : (platte.set(p, text), Promise.resolve({ art: 'gespeichert', version: text }))),
        hebeAuf: () => Promise.resolve()
      }
    })
    const eintrag = { art: 'idee', text: 'Bank bauen', datum: '', uhrzeit: '', ziel: 'inbox', zielname: 'Inbox', pfad: 'Inbox/Brain Dump.md', stand: 'drin', einfuegung: { abschnitt: '', zeilen: ['- Bank bauen'], nr: 2, ersetzt: null } }
    speicher.set('braindump', JSON.stringify([{ id: 'n', text: 'x', zeit: 1, heute: '2026-12-25', stand: 'fertig', hinweis: '', ablage: [eintrag] }]))
    const { verschiebe } = await import('../src/renderer/src/zustand/dump')
    const ziele = [{ id: 'haus', art: 'projekt', name: 'Haus', pfad: 'Projekte/Haus.md', beschreibung: '' }, { id: 'inbox', art: 'inbox', name: 'Inbox', pfad: 'Inbox/Brain Dump.md', beschreibung: '' }] as never
    expect(await verschiebe('n', 0, 'haus', ziele)).toBe(false)
    expect(platte.get('Inbox/Brain Dump.md')).toContain('- Bank bauen')
    gesperrt = false
    expect(await verschiebe('n', 0, 'haus', ziele)).toBe(true)
    expect(platte.get('Inbox/Brain Dump.md')).not.toContain('Bank')
    expect(platte.get('Projekte/Haus.md')).toContain('- Bank bauen')
    vi.unstubAllGlobals()
  })
})

describe('Vertraute Ordner', () => {
  it('gelten nur genau so, nur im Benutzerordner, und lassen sich zurücknehmen', async () => {
    const heim = mkdtempSync(join(homedir(), '.vault-dashboard-test-'))
    try {
      mkdirSync(join(heim, 'app/unter'), { recursive: true })
      symlinkSync(join(heim, 'app'), join(heim, 'verweis'))
      const datei = join(o, 'vertraute-ordner.json')
      const v = new Vertrauen(new Ablagefach(datei))
      const app = realpathSync(join(heim, 'app'))
      expect([await v.gilt(app), await v.gib(join(heim, 'verweis')), await v.gib(join(heim, 'fehlt')), await v.gib('/etc'), await v.gib('')]).toEqual([false, true, false, false, false])
      // Weder der Ordner darüber noch einer darin gehört dazu.
      expect([await v.gilt(app), await v.gilt(join(app, 'unter')), await v.gilt(realpathSync(heim))]).toEqual([true, false, false])
      await v.gib(app)
      expect(await new Vertrauen(new Ablagefach(datei)).liste()).toEqual([app])
      await v.nimm(app)
      expect(await v.gilt(app)).toBe(false)
    } finally {
      rmSync(heim, { recursive: true })
    }
  })

  it('nennen, woher ein Projekt kommt, aber nie Zugangsdaten', async () => {
    const aus = (url: string): string => herkunftAus(`[core]\n\tbare = false\n[remote "origin"]\n\tfetch = x\n\turl = ${url}\n[branch "main"]\n`)
    expect(['https://github.com/name/projekt.git', 'git@github.com:name/projekt.git', 'https://nutzer:geheim@gitlab.example.com/a/b', 'https://github.com/a/b?token=geheim', 'ssh://git@example.com:22/a/b.git', '/lokal/ordner', 'ext::sh -c x'].map(aus)).toEqual([
      'github.com/name/projekt', 'github.com/name/projekt', 'gitlab.example.com/a/b', '', 'example.com/a/b', '', ''
    ])
    expect(herkunftAus('[branch "main"]\n\turl = https://github.com/a/b\n')).toBe('')
    mkdirSync(join(o, '.claude'))
    expect(await beschreibeOrdner(o)).toEqual({ art: 'vertrauen', ordner: o, herkunft: '', anweisungen: true })
  })
})
