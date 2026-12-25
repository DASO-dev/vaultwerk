import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { claudeSkript, codeAus, findeOrdner, liesGit } from '../src/main/projekt'
import { baueAufloeser } from '../src/shared/links'
import { baueProjekte, brauchtProjekte, neuerTagebucheintrag, tagebuchPfad } from '../src/shared/projekte'

const kopf = (zusatz = ''): string => `---\ntags: [projekt]\nstatus: aktiv\n${zusatz}---\n`
const texte = new Map([
  ['02 Projekte/App.md', `${kopf('code: ~/x\n')}## Nächste Schritte\n- [x] fertig\n- [ ] offen\n`],
  ['02 Projekte/Bau.md', `${kopf()}### Etappe 1: A\n- [x] a\n- **Fertig, wenn:** a läuft\n### Etappe 2: B\n- [ ] b\n### Etappe 3: C\n- [ ] [später]\n`],
  ['02 Projekte/Azubi/Azubi.md', `${kopf()}## Nächste Schritte\n- [ ] [Wird vom Nutzer gefüllt]\n`],
  [
    '02 Projekte/Neu/Neu.md',
    `${kopf('typ: app\n')}## Ziel\nErste Zeile\nzweite Zeile\n## Eckdaten\n- Geräte: iOS\n## Entscheidungen\n- A (2026-12-01)\n- B (2026-12-20)\n  - Unterpunkt\n- ohne Datum\n- C (2026-12-20)\n-\n`
  ],
  ['02 Projekte/Neu/Tagebuch/2026-12-21 Neu.md', '## Was passiert ist\n- geplant\n- \n'],
  ['02 Projekte/Neu/Tagebuch/2026-12-22 Neu.md', '## Was passiert ist\n- gebaut\n## Offen\n- [ ] testen\n- [ ] \n'],
  ['02 Projekte/Alt.md', '---\nstatus: abgeschlossen\n---\n'],
  [
    '05 Daily Notes/2026-12-17.md',
    '## Was passiert ist\n- [[App]]:\n  - eins\n    - tiefer [[App]]\n  - zwei\n- anderes\n## Offen\n- [ ] Test für [[02 Projekte/App.md|die App]]\n## Verknüpfungen\n- [[App]]\n'
  ],
  ['05 Daily Notes/2026-12-23.md', '- Neues Projekt [[Bau]]: läuft\n- [[App]]: weiter\n']
])
const aufloesen = baueAufloeser([...texte.keys()].map((pfad) => ({ pfad, art: 'notiz', geaendert: 0, groesse: 0 })))

describe('Projekte lesen', () => {
  const projekte = baueProjekte(texte, aufloesen)
  const p = (name: string) => projekte.find((x) => x.name === name)!

  it('sortiert nach Status und letzter Erwähnung', () => {
    expect(projekte.map((x) => x.name)).toEqual(['App', 'Bau', 'Neu', 'Azubi', 'Alt'])
    expect(projekte.map((x) => x.hatCode)).toEqual([true, false, false, false, false])
  })

  it('liest Schritte und Etappen, ohne Platzhalter', () => {
    expect(p('App').schritte.map((s) => [s.text, s.erledigt])).toEqual([['fertig', true], ['offen', false]])
    expect(p('App').kaestchen).toEqual({ erledigt: 1, offen: 1 })
    expect(p('Bau').etappen.map((e) => [e.titel, e.fertig, e.aufgaben.length, e.fertigWenn])).toEqual([
      ['Etappe 1: A', true, 1, 'a läuft'],
      ['Etappe 2: B', false, 1, ''],
      ['Etappe 3: C', false, 0, '']
    ])
    expect(p('Azubi').schritte).toEqual([])
  })

  it('liest Ideen und Aufgaben für später, ohne Schritte doppelt zu zählen', () => {
    const pfad = '02 Projekte/Idee.md'
    const text = `${kopf()}## Nächste Schritte\n- [ ] jetzt\n### Später\n- [ ] schon dabei\n## Ideen\n- Einfall\n  - Unterpunkt\n- [ ] doch zu tun\n- [x] erledigt\n- [ ] \n### Später\n- irgendwann\n## Notizen\n- egal\n`
    const [projekt] = baueProjekte(new Map([[pfad, text]]), aufloesen)
    expect(projekt!.ideen).toEqual(['Einfall', 'irgendwann'])
    expect(projekt!.spaeter.map((a) => [a.text, a.erledigt, text.split('\n')[a.zeile]])).toEqual([
      ['doch zu tun', false, '- [ ] doch zu tun'],
      ['erledigt', true, '- [x] erledigt']
    ])
    expect(projekt!.schritte.map((a) => a.text)).toEqual(['jetzt', 'schon dabei'])
  })

  it('liest Ziel, Eckdaten, Typ und Entscheidungen mit den neuesten zuerst', () => {
    expect(p('Neu')).toMatchObject({
      typ: 'App',
      ziel: 'Erste Zeile\nzweite Zeile',
      eckdaten: ['Geräte: iOS'],
      entscheidungen: ['C (2026-12-20)', 'B (2026-12-20)', 'A (2026-12-01)', 'ohne Datum']
    })
    expect([p('App').typ, p('Bau').typ]).toEqual(['Projekt', 'Projekt'])
  })

  it('führt Tagebuch und Tagesnotizen zusammen', () => {
    expect(p('Neu').verlauf.map((v) => [v.pfad.split('/').pop(), v.zeilen])).toEqual([
      ['2026-12-22 Neu.md', ['gebaut']],
      ['2026-12-21 Neu.md', ['geplant']]
    ])
    expect(p('Neu').offen.map((a) => [a.pfad, a.text])).toEqual([['02 Projekte/Neu/Tagebuch/2026-12-22 Neu.md', 'testen']])
    expect(p('App').tagebuch).toBe('')
    expect(tagebuchPfad(p('Neu'), '2026-12-23')).toBe('02 Projekte/Neu/Tagebuch/2026-12-23 Neu.md')
    expect(neuerTagebucheintrag(p('Neu'), '2026-12-23')).toContain('[[02 Projekte/Neu/Neu.md|Neu]]')
  })

  it('baut den Verlauf mit Unterpunkten, nichts doppelt', () => {
    expect(p('App').verlauf).toEqual([
      { datum: '2026-12-23', pfad: '05 Daily Notes/2026-12-23.md', zeilen: ['weiter'] },
      {
        datum: '2026-12-17',
        pfad: '05 Daily Notes/2026-12-17.md',
        zeilen: ['eins', 'tiefer [[App]]', 'zwei', 'Test für [[02 Projekte/App.md|die App]]']
      }
    ])
    expect(p('Bau').verlauf[0]!.zeilen).toEqual(['Neues Projekt [[Bau]]: läuft'])
  })

  it('braucht nur Projekte und Tagesnotizen', () => {
    expect(['02 Projekte/App.md', '02 Projekte/Azubi/Anderes.md', '01 Inbox/x.md', '02 Projekte/Neu/Tagebuch/2026-12-21 Neu.md'].map(brauchtProjekte)).toEqual([
      true,
      false,
      false,
      true
    ])
  })
})

describe('Code-Ordner', () => {
  let heim = ''
  const g = (...a: string[]): string =>
    execFileSync('/usr/bin/git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], {
      cwd: join(heim, 'repo'),
      encoding: 'utf8',
      stdio: 'pipe'
    })
  beforeAll(() => {
    heim = realpathSync(mkdtempSync(join(tmpdir(), 'projekt-')))
    mkdirSync(join(heim, 'repo'))
    mkdirSync(join(heim, "it's $(hier)"))
    writeFileSync(join(heim, 'datei'), '')
    symlinkSync('/usr', join(heim, 'raus'))
  })
  afterAll(() => rmSync(heim, { recursive: true, force: true }))

  it('liest code: und löst nur Ordner im Benutzerordner auf', async () => {
    expect(codeAus('---\ncode: ~/repo\n---\n')).toBe('~/repo')
    expect(codeAus('code: ~/repo')).toBe('')
    expect(await findeOrdner('~/repo', heim)).toBe(join(heim, 'repo'))
    for (const falsch of ['', '~', 'repo', '/usr', '~/raus', '~/../..', '~/fehlt', '~/datei']) {
      expect(await findeOrdner(falsch, heim), falsch).toBeNull()
    }
  })

  it('liest Zweig, Änderungen und die letzten 5 Commits, ohne etwas zu ändern', async () => {
    const repo = join(heim, 'repo')
    expect(await liesGit(heim)).toBeNull()
    g('init', '-q', '-b', 'haupt')
    expect(await liesGit(repo)).toEqual({ zweig: 'haupt', geaendert: 0, commits: [] })
    for (let i = 1; i <= 6; i++) g('commit', '-q', '--allow-empty', '-m', `Nummer ${i} | ü`)
    writeFileSync(join(repo, 'neu'), '')
    // Ein fremdes Programm aus der Konfiguration darf nicht laufen.
    g('config', 'core.fsmonitor', `touch ${join(heim, 'gelaufen')}; false`)
    const index = (): number | null => {
      try {
        return statSync(join(repo, '.git/index')).mtimeMs
      } catch {
        return null
      }
    }
    const vorher = index()
    const stand = (await liesGit(repo))!
    expect([stand.zweig, stand.geaendert]).toEqual(['haupt', 1])
    expect(stand.commits.map((c) => c.text)).toEqual([6, 5, 4, 3, 2].map((i) => `Nummer ${i} | ü`))
    expect(Number.isNaN(Date.parse(stand.commits[0]!.datum))).toBe(false)
    expect(index()).toBe(vorher)
    expect(() => readFileSync(join(heim, 'gelaufen'))).toThrow()
  })

  it('schützt Sonderzeichen im Ordnernamen', () => {
    const ordner = join(heim, "it's $(hier)")
    const wechsel = claudeSkript(ordner).split('\n')[1]!
    expect(execFileSync('/bin/zsh', ['-fc', `${wechsel}; pwd`], { encoding: 'utf8' }).trim()).toBe(ordner)
  })

  it('findet Claude Code im Terminal auch, wenn die Shell seinen Ordner noch nicht kennt', () => {
    mkdirSync(join(heim, '.local/bin'), { recursive: true })
    writeFileSync(join(heim, '.local/bin/claude'), '#!/bin/sh\necho Claude läuft\n', { mode: 0o700 })
    // Ohne die letzte Zeile, die eine neue Shell offen hält
    const skript = claudeSkript(heim).split('\n').filter((z) => !z.startsWith('exec ') && z !== 'clear').join('\n')
    expect(execFileSync('/bin/zsh', ['-fc', skript], { encoding: 'utf8', env: { HOME: heim, PATH: '/usr/bin:/bin' } }).trim()).toBe('Claude läuft')
  })
})
