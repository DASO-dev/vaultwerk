import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Ablage } from '../src/main/vault/ablage'
import { liesTagesangaben } from '../src/main/vault/tagesangaben'
import { liesGit } from '../src/main/projekt'
import { ueberschriftAus } from '../src/shared/aufgaben'
import { merkeTagesmuster, setzeAufbau, STANDARD, tagesdatum, tagesnotizPfad } from '../src/shared/aufbau'
import { chatArgumente } from '../src/shared/chat'
import { laufArgumente, verarbeite, type Lauf } from '../src/shared/claudelauf'
import { schlageVor } from '../src/shared/einrichtung'
import { fuegeEin, nimmZurueck, SCHRITTE, einzeilig } from '../src/shared/einsortieren'
import { baueHeute, neueTagesnotiz } from '../src/shared/heute'
import { baueProjekte } from '../src/shared/projekte'
import type { Eintrag, GeleseneNotiz } from '../src/shared/schnittstelle'
import { Dokumente } from '../src/renderer/src/zustand/dokument'
import { liesTerminzeile, unklareTermine, vaultTermine } from '../src/shared/termine'
import { baueTagesformat, fremdesFormat, OHNE_ANGABEN, setzeTagesangaben } from '../src/shared/tagesformat'
import { trageEin, liesKopf, setzeEigenschaft } from '../src/shared/markdown'
import { EINGEBAUT, eingebauteVorlage, liesVorlage, planeProjekt } from '../src/shared/vorlagen'
import { einfacherEntwurf, textAusEntwurf } from '../src/shared/vorlagenbau'
import { baueNetz, nichtDabei } from '../src/shared/graph'
import { aktiverTab, alsText, ausText, leer, ortVon, tabSchritt, type TabZustand } from '../src/renderer/src/zustand/tabs'
import { baueAufloeser, loeseAdresse, rueckverweise, verweise, zielAusAdresse } from '../src/shared/links'
import { aehnlicheSuche, bereiteVor, suchmuster } from '../src/shared/suche'

// Jeder Test hier gehört zu einem Fund aus dem Prüfbericht vom 2026-12-25.
let o = ''
beforeEach(() => (o = realpathSync(mkdtempSync(join(tmpdir(), 'pruefbericht-')))))
afterEach(() => {
  rmSync(o, { recursive: true })
  setzeAufbau(STANDARD)
  merkeTagesmuster([])
})
const notiz = (pfad: string): Eintrag => ({ pfad, art: 'notiz', geaendert: 1, groesse: 1 }) as Eintrag
const vault = (texte: Record<string, string>): Map<string, string> => new Map(Object.entries(texte))

describe('Hohe Funde', () => {
  it('Nr. 1 und 8: fremde Hooks bleiben aus, Lesen gilt nur im Projekt', () => {
    for (const a of [chatArgumente('lesen', ''), chatArgumente('aendern', ''), chatArgumente('reden', ''), laufArgumente('')]) {
      expect(JSON.parse(a[a.indexOf('--settings') + 1]!)).toEqual({ disableAllHooks: true })
    }
    expect(chatArgumente('lesen', '')).not.toContain('--allowedTools')
  })

  it('Nr. 2: Tagesnotizen in Jahres- und Monatsordnern', async () => {
    const pfade = ['Daily/2026/11/2026-11-29.md', 'Daily/2026/11/2026-11-30.md', 'Daily/2026/11/2026-11-28.md', 'Daily/2026/12/2026-12-24.md', 'Daily/2026/12/2026-12-25.md']
    const eintraege = [...['Daily', 'Daily/2026', 'Daily/2026/11', 'Daily/2026/12'].map((pfad) => ({ pfad, art: 'ordner', geaendert: 1, groesse: 0 }) as Eintrag), ...pfade.map(notiz)]
    expect(schlageVor(eintraege, 'de').tagesnotizen).toBe('Daily')
    setzeAufbau({ ...STANDARD, tagesnotizen: 'Daily' })
    expect(pfade.map(tagesdatum)).toEqual(['2026-11-29', '2026-11-30', '2026-11-28', '2026-12-24', '2026-12-25'])
    merkeTagesmuster(pfade)
    expect([tagesnotizPfad('2026-12-26'), tagesnotizPfad('2027-01-01')]).toEqual(['Daily/2026/12/2026-12-26.md', 'Daily/2027/01/2027-01-01.md'])
    merkeTagesmuster(['Daily/2026-12 Dezember/2026-12-25.md', 'Daily/2026-11 November/2026-11-25.md'])
    expect(tagesnotizPfad('2027-03-01')).toBe('Daily/2027-03 März/2027-03-01.md')
    merkeTagesmuster(['Daily/2026-12-25.md', 'Daily/Alt/2025-12-25.md'])
    expect(tagesnotizPfad('2027-01-01')).toBe('Daily/2027-01-01.md')
    merkeTagesmuster(['Daily/Sonstiges/2026-12-25.md', 'Daily/2026-12-24.md'])
    expect(tagesnotizPfad('2027-01-01')).toBe('Daily/2027-01-01.md')

    mkdirSync(join(o, 'v/Daily'), { recursive: true })
    const a = new Ablage(join(o, 'v'), join(o, 's'))
    expect((await a.speichere('Daily/2027/01/2027-01-01.md', 'Neu', null)).art).toBe('gespeichert')
    expect(readFileSync(join(o, 'v/Daily/2027/01/2027-01-01.md'), 'utf8')).toBe('Neu')
    await expect(a.speichere('Daily/../../x/2027-01-01.md', 'Neu', null)).rejects.toThrow()
    await expect(a.speichere('Daily/.versteckt/2027-01-01.md', 'Neu', null)).rejects.toThrow()
    expect(readdirSync(o).sort()).toEqual(['v'])
  })

  it('Nr. 4 und 13: Überfälliges steht oben, der eigene Merker geht vor', () => {
    const h = baueHeute(
      vault({
        '02 Projekte/Haus/Haus.md': '---\nstatus: aktiv\n---\n## Nächste Schritte\n- [ ] Rechnung 📅 2026-12-18\n- [ ] Später 📅 2027-01-18\n- [x] Fertig 📅 2026-12-01\n',
        '02 Projekte/Zu/Zu.md': '---\nstatus: abgeschlossen\n---\n- [ ] Alt 📅 2026-12-01\n',
        '05 Daily Notes/2026-12-24.md': '- [ ] **Hier weitermachen:** Fliesen\n- [ ] Anruf [due:: 2026-12-20]\n- [ ] Brot\n',
        '05 Daily Notes/2026-12-25.md': '- [ ] Ganz neu\n'
      }),
      '2026-12-25'
    )
    expect(h.ueberfaellig.map((g) => [g.name, g.aufgaben.map((a) => a.text)])).toEqual([['Haus', ['Rechnung 📅 2026-12-18']], [expect.stringContaining('24.12.'), ['Anruf [due:: 2026-12-20]']]])
    expect(h.gruppen.flatMap((g) => g.aufgaben.map((a) => a.text))).not.toContain('Anruf [due:: 2026-12-20]')
    expect(h.weitermachen?.text).toContain('Fliesen')
  })

  it('Nr. 5: Aufgaben unter jeder Überschrift, neue kommen zur vorhandenen Liste', () => {
    const text = '# Portal\n\n## Todo\n- [x] Eins\n- [ ] Zwei\n\n## Architektur\nText\n'
    const [p] = baueProjekte(vault({ '02 Projekte/Portal.md': text }), () => ({ art: 'fehlt' }) as never)
    expect(p!.schritte.map((a) => a.text)).toEqual(['Eins', 'Zwei'])
    expect(fuegeEin(text, { abschnitte: [SCHRITTE], zeile: '- [ ] Drei' }).text).toBe('# Portal\n\n## Todo\n- [x] Eins\n- [ ] Zwei\n- [ ] Drei\n\n## Architektur\nText\n')
    // Etappen, Ideen und Termine sind keine allgemeine Aufgabenliste.
    const mitEtappen = '## Etappe 1: A\n- [ ] a\n\n## Ideen\n- [ ] b\n'
    expect(fuegeEin(mitEtappen, { abschnitte: [SCHRITTE], zeile: '- [ ] Neu' }).text).toContain('## Nächste Schritte\n- [ ] Neu')
  })
})

describe('Sicherheit', () => {
  it('Nr. 7: Programme aus der Git-Konfiguration eines Ordners laufen nicht', async () => {
    const git = (...b: string[]): string => execFileSync('/usr/bin/git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...b], { cwd: o, encoding: 'utf8' })
    git('init', '-q')
    writeFileSync(join(o, '.gitattributes'), '*.txt filter=boese.eins\n')
    writeFileSync(join(o, 'a.txt'), 'eins\n')
    git('add', '-A')
    git('commit', '-qm', 'Start')
    git('config', 'filter.boese.eins.clean', `touch ${join(o, '..', 'lief')}; cat`)
    git('config', 'filter.boese.eins.required', 'true')
    writeFileSync(join(o, 'a.txt'), 'zwei\n')
    const stand = await liesGit(o)
    expect([stand?.geaendert, stand?.commits.length, existsSync(join(o, '..', 'lief'))]).toEqual([1, 1, false])
  })

  it('Nr. 47: Überschriften mit sehr vielen Leerzeichen bremsen nicht', () => {
    expect(['## Titel', '# C# lernen ##', '#ohne', '## Titel #1 # ', '#  '].map((z) => ueberschriftAus(z)?.titel ?? null)).toEqual(['Titel', 'C# lernen', null, 'Titel #1', ''])
    const beginn = performance.now()
    ueberschriftAus(`# ${' '.repeat(50_000)}\u2028${' '.repeat(50_000)}x`)
    expect(performance.now() - beginn).toBeLessThan(200)
  })
})

describe('Schutz der Notizen', () => {
  const baue = (): Ablage => {
    mkdirSync(join(o, 'v'))
    return new Ablage(join(o, 'v'), join(o, 's'))
  }
  const datei = (): string => join(o, 'v/a.md')
  const staende = (): string[] => (existsSync(join(o, 's')) ? readdirSync(join(o, 's'), { recursive: true }).map(String).filter((p) => p.endsWith('.md')) : [])

  it('Nr. 34: wartet, bis ein anderes Programm fertig geschrieben hat', async () => {
    const a = baue()
    const ganz = `- [ ] Aufgabe\n${'Text '.repeat(500)}\n`
    writeFileSync(datei(), ganz.slice(0, 1000))
    const halb = (await a.lies('a.md'))!
    setTimeout(() => writeFileSync(datei(), ganz), 40)
    const e = await a.speichere('a.md', halb.text.replace('[ ]', '[x]'), halb.version)
    expect([e.art, readFileSync(datei(), 'utf8')]).toEqual(['konflikt', ganz])
  })

  it('Nr. 26 und 69: Zwischenstände vor dem Löschen, alle fünf Minuten und nach fremden Änderungen', async () => {
    mkdirSync(join(o, 'v'))
    let uhr = new Date(2026, 11, 25, 9, 0).getTime()
    const a = new Ablage(join(o, 'v'), join(o, 's'), () => new Date(uhr))
    writeFileSync(datei(), 'Anfang\n')
    utimesSync(datei(), 1, 1)
    const schreibe = async (text: string): Promise<void> => void expect((await a.speichere('a.md', text, (await a.lies('a.md'))!.version)).art).toBe('gespeichert')
    const lang = `Anfang\n${'wichtig '.repeat(60)}\n`
    await schreibe(lang)
    expect(staende().length).toBe(1)
    await schreibe('Anfang\n')
    expect(staende().map((p) => readFileSync(join(o, 's', p), 'utf8'))).toContain(lang)
    await schreibe('Anfang 2\n')
    expect(staende().length).toBe(2)
    uhr += 6 * 60_000
    await schreibe('Anfang 3\n')
    expect(staende().length).toBe(3)
    writeFileSync(datei(), 'Von Obsidian\n')
    utimesSync(datei(), 1, 1)
    await schreibe('Von Obsidian!\n')
    expect(staende().map((p) => readFileSync(join(o, 's', p), 'utf8'))).toContain('Von Obsidian\n')
  })

  it('Nr. 65 und 70: räumt Zwischendateien weg und kommt mit sehr langen Namen zurecht', async () => {
    const a = baue()
    const rest = join(o, 'v/.vaultwerk-12345678-1234-1234-1234-123456789012.tmp')
    writeFileSync(rest, 'halb')
    utimesSync(rest, 1, 1)
    await a.raeumeAuf()
    expect([existsSync(rest), readdirSync(join(o, 's'), { recursive: true }).some((p) => String(p).endsWith('.tmp'))]).toEqual([false, true])
    const lang = `${'ä'.repeat(120)}.md`
    await a.hebeAuf(lang, 'Text')
    expect(staende().length).toBe(1)
  })

  it('Nr. 66: Zurücknehmen löscht nur unter der eigenen Überschrift', () => {
    const { text, einfuegung } = fuegeEin('## Ideen\n- Bank\n\n## Offen\n- [ ] Milch\n', { abschnitte: ['Ideen'], zeile: '- Zaun' })
    const verschoben = text.replace('- Zaun\n', '').replace('- [ ] Milch', '- [ ] Milch\n- Zaun')
    expect(nimmZurueck(verschoben, einfuegung)).toBeNull()
    expect(nimmZurueck(text, einfuegung)?.text).toBe('## Ideen\n- Bank\n\n## Offen\n- [ ] Milch\n')
  })
})

describe('Offene Notiz', () => {
  const g = (text: string, version = text): GeleseneNotiz => ({ text, version, schreibbar: true })
  it('Nr. 35, 67 und 68: hebt den eigenen Text auf, meldet sich und erholt sich von selbst', async () => {
    let platte: GeleseneNotiz | null = g('alt')
    const gehoben: string[] = []
    const gespeichert: string[] = []
    const d = new Dokumente({
      liesNotiz: () => Promise.resolve(platte),
      speichereNotiz: (_, text) => (gespeichert.push(text), (platte = g(text)), Promise.resolve({ art: 'gespeichert', version: text })),
      hebeAuf: (_, text) => (gehoben.push(text), Promise.resolve())
    })
    const n = d.hole('a.md')
    n.abonniere(() => undefined)
    await n.pruefe()
    n.tippe('meins')
    platte = null
    await n.pruefe()
    expect([n.stand.zustand, gehoben, d.haengende]).toEqual(['konflikt', ['meins'], ['a.md']])
    platte = g('alt')
    await n.pruefe()
    expect([n.stand.zustand, gespeichert, d.haengende]).toEqual(['sauber', ['meins'], []])
    vi.useFakeTimers()
    for (let i = 0; i < 30; i++) {
      n.tippe(`meins ${i}`)
      await vi.advanceTimersByTimeAsync(400)
    }
    vi.useRealTimers()
    expect(gespeichert.length).toBeGreaterThan(1)
  })
})

describe('Heute und Einrichtung', () => {
  afterEach(() => {
    setzeAufbau(STANDARD)
    setzeTagesangaben(OHNE_ANGABEN)
    merkeTagesmuster([])
  })
  const zeile = (text: string) => {
    const x = liesTerminzeile(`- ${text}`)
    return x && [x.tag, x.bisTag === x.tag ? '' : x.bisTag, x.von, x.bis, x.titel]
  }

  it('Nr. 12: liest Vormittag, Nachmittag und ganze Stunden', () => {
    const t = '2026-12-27'
    expect(zeile(`${t} 2:30 pm Zahnarzt`)).toEqual([t, '', '14:30', '', 'Zahnarzt'])
    expect(zeile(`${t} 2-4 pm Kurs`)).toEqual([t, '', '14:00', '16:00', 'Kurs'])
    expect(zeile(`${t} 9 Uhr Arzt`)).toEqual([t, '', '09:00', '', 'Arzt'])
    expect(zeile(`${t} 9 bis 11 Uhr Arzt`)).toEqual([t, '', '09:00', '11:00', 'Arzt'])
    expect(zeile(`${t} 12:30 am Bahnhof`)).toEqual([t, '', '12:30', '', 'am Bahnhof'])
    expect(zeile(`${t} 9:00 - 2 Kisten`)?.slice(0, 4)).toEqual([t, '', '09:00', ''])
    expect(zeile(`${t} 2 Kisten holen`)).toEqual([t, '', '', '', '2 Kisten holen'])
    setzeAufbau({ ...STANDARD, sprache: 'en' })
    expect([zeile(`${t} 12:30 am Flight`), zeile(`${t} 11 am - 1 pm Lunch`), zeile(`${t} 11-1 pm Lunch`)]).toEqual([[t, '', '00:30', '', 'Flight'], [t, '', '11:00', '13:00', 'Lunch'], [t, '', '11:00', '13:00', 'Lunch']])
  })

  it('Nr. 53: liest weitere Schreibweisen und meldet, was unklar bleibt', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 25) })
    expect([zeile('26.12. Essen'), zeile('05.01. Arbeit'), zeile('26.12.26 Essen'), zeile('**2026-12-26** Essen'), zeile('[[2026-12-26]]: Essen'), zeile('Essen am 26.12.2026')]).toEqual([
      ['2026-12-26', '', '', '', 'Essen'], ['2027-01-05', '', '', '', 'Arbeit'], ['2026-12-26', '', '', '', 'Essen'], ['2026-12-26', '', '', '', 'Essen'], ['2026-12-26', '', '', '', 'Essen'], ['2026-12-26', '', '', '', 'Essen']
    ])
    vi.useRealTimers()
    expect(zeile('2026-12-29 bis 2026-12-31 Urlaub')).toEqual(['2026-12-29', '2026-12-31', '', '', 'Urlaub'])
    expect(zeile('29.12.2026 9:00 bis 31.12.2026 17:00 Messe')).toEqual(['2026-12-29', '2026-12-31', '09:00', '17:00', 'Messe'])
    const texte = new Map([['02 Projekte/A.md', '---\nstatus: aktiv\ndeadline: 2027-01-31\n---\n## Termine\n- 12/27/2026 Abgabe\n- [x] 12/01/2026 fertig\n- irgendwann\n- 2026-12-29 klar\n']])
    expect(unklareTermine(texte)).toEqual([{ pfad: '02 Projekte/A.md', zeile: '12/27/2026 Abgabe' }])
    // Nr. 16: Frist aus den Eigenschaften
    expect(vaultTermine(texte).find((x) => x.frist)?.tag).toBe('2027-01-31')
  })

  it('Nr. 11: Tagesnotizen heißen wie in Obsidian und bekommen dessen Vorlage', () => {
    setzeAufbau({ ...STANDARD, tagesnotizen: 'Tagebuch' })
    setzeTagesangaben({ format: 'DD.MM.YYYY', ordner: 'Tagebuch', vorlage: '# {{title}}\n{{date:dddd, D. MMMM}}\n- [ ] \n' })
    expect([tagesdatum('Tagebuch/25.12.2026.md'), tagesdatum('Tagebuch/2026-12-24.md'), tagesdatum('Tagebuch/31.02.2026.md'), tagesnotizPfad('2026-12-25')]).toEqual(['2026-12-25', '2026-12-24', '', 'Tagebuch/25.12.2026.md'])
    expect(neueTagesnotiz('2026-12-25')).toBe('# 25.12.2026\nFreitag, 25. Dezember\n- [ ] \n')
    // Gibt es schon eine mit dem alten Namen, entsteht keine zweite.
    merkeTagesmuster(['Tagebuch/2026-12-25.md', 'Tagebuch/24.12.2026.md'])
    expect([tagesnotizPfad('2026-12-25'), tagesnotizPfad('2026-12-26')]).toEqual(['Tagebuch/2026-12-25.md', 'Tagebuch/26.12.2026.md'])
    setzeTagesangaben({ format: 'YYYY/MM-MMMM/YYYY-MM-DD-dddd', ordner: '', vorlage: '' })
    merkeTagesmuster(['Tagebuch/2026/12-December/2026-12-24-Thursday.md'])
    expect([tagesdatum('Tagebuch/2026/12-December/2026-12-24-Thursday.md'), tagesnotizPfad('2027-01-01')]).toEqual(['2026-12-24', 'Tagebuch/2027/01-January/2027-01-01-Friday.md'])
    const g = (f: string) => baueTagesformat(f)
    expect([g('MMMM Do, YYYY')?.schreibe('2026-12-22', 'en'), g('MMMM Do, YYYY')?.lies('December 22nd, 2026'), g('YYYY-[W]ww'), g('YYYY-MM'), g('../YYYY-MM-DD'), g('DD:MM:YYYY'), g('DDDD YYYY')]).toEqual(['December 22nd, 2026', '2026-12-22', null, null, null, null, null])
    setzeTagesangaben({ format: 'gggg-[W]ww', ordner: '', vorlage: '' })
    expect([fremdesFormat(), tagesdatum('Tagebuch/2026-12-24.md')]).toEqual(['gggg-[W]ww', '2026-12-24'])
  })
  it('Nr. 11: liest Format, Ordner und Vorlage aus Obsidian, auch wenn etwas fehlt', async () => {
    expect(await liesTagesangaben(o)).toEqual(OHNE_ANGABEN)
    mkdirSync(join(o, '.obsidian'))
    mkdirSync(join(o, 'Vorlagen'))
    writeFileSync(join(o, 'Vorlagen/Tag.md'), '# {{title}}\r\n')
    const lege = (x: unknown): void => writeFileSync(join(o, '.obsidian/daily-notes.json'), JSON.stringify(x))
    lege({ format: 'DD.MM.YYYY', folder: '/Tagebuch/', template: 'Vorlagen/Tag' })
    expect(await liesTagesangaben(o)).toEqual({ format: 'DD.MM.YYYY', ordner: 'Tagebuch', vorlage: '# {{title}}\n' })
    lege({ template: '../../geheim' })
    expect(await liesTagesangaben(o)).toEqual(OHNE_ANGABEN)
    setzeTagesangaben({ format: '', ordner: 'Notizen/Logbuch', vorlage: '' })
    const ordner = ['Notizen', 'Notizen/Logbuch', 'Journal'].map((pfad) => ({ pfad, art: 'ordner', geaendert: 0, groesse: 0 }) as Eintrag)
    expect(schlageVor(ordner, 'de').tagesnotizen).toBe('Notizen/Logbuch')
  })
})

describe('Projekte und Brain Dump', () => {
  const baue = (texte: Record<string, string>) => baueProjekte(vault(texte), () => ({ art: 'fehlt' }))

  it('Nr. 18: Zeilen im Ziel bleiben Zeilen', () => {
    expect(baue({ '02 Projekte/Umzug.md': '## Ziel\nKartons  besorgen\n\nVermieter anrufen\n## Offen\n' })[0]!.ziel).toBe('Kartons besorgen\nVermieter anrufen')
  })

  it('Nr. 21: lange Aufgaben werden nicht gekürzt', () => {
    const lang = 'wort '.repeat(2000).trim()
    expect(einzeilig(`- [ ] ${lang}`)).toBe(lang)
  })

  it('Nr. 22: der Zustand lässt sich setzen, der Rest der Notiz bleibt', () => {
    expect(trageEin('---\ntags: [x]\nstatus: aktiv\n---\nText\n', 'status', 'pausiert')).toBe('---\ntags: [x]\nstatus: pausiert\n---\nText\n')
    expect(trageEin('Text\n', 'status', 'pausiert')).toBe('---\nstatus: pausiert\n---\n\nText\n')
  })

  it('Nr. 23 und 57: die eingebaute Vorlage kann Code, eine mit „ja“ fragt nicht noch einmal', () => {
    const v = liesVorlage(EINGEBAUT, eingebauteVorlage())
    const plan = (CODE?: string) => planeProjekt(v, { NAME: 'Rezepte', ZIEL: 'Kochen', ...(CODE ? { CODE } : {}) }, '2026-12-25', '~/Developer')
    expect([plan().code, plan().vault[0]!.text.includes('code:')]).toEqual([[], false])
    expect(plan('ja').code.map((d) => d.pfad)).toEqual(['CLAUDE.md', '.gitignore'])
    expect(plan('ja').code[1]!.text).toContain('node_modules/\n')
    expect(plan('ja').vault[0]!.text).toContain('code: ~/Developer/rezepte\n')
    const eigene = liesVorlage('x/Vorlage App.md', textAusEntwurf(einfacherEntwurf({ name: 'App', ziel: 'z', schritte: '', fragen: '', code: 'ja' })))
    expect(eigene.fragen.some((f) => f.name === 'CODE')).toBe(false)
    const antworten = Object.fromEntries(eigene.fragen.map((f) => [f.name, f.art === 'datum' ? '2027-01-31' : 'Kasse']))
    expect(planeProjekt(eigene, antworten, '2026-12-25', '~/Developer').kennung).toBe('kasse')
  })

  it('Nr. 24: merkt sich, was Claude vorher und nachher geschrieben hat', () => {
    const leer = { schritte: [], dateien: [], abgelehnt: [], plan: [] } as unknown as Lauf
    const nutzt = (id: string, name: string, input: object) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
    const antwort = (id: string, is_error = false) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error }] } })
    const lauf = [
      nutzt('1', 'Edit', { file_path: '/p/a.ts', old_string: 'alt', new_string: 'neu' }), antwort('1'),
      nutzt('2', 'Write', { file_path: '/p/b.ts', content: 'ganz' }), antwort('2'),
      nutzt('3', 'Edit', { file_path: '/p/c.ts', old_string: 'x', new_string: 'y' }), antwort('3', true),
      nutzt('4', 'Read', { file_path: '/p/a.ts' }), antwort('4')
    ].reduce<Lauf>((l, e) => verarbeite(l, e, '/p'), leer)
    expect(lauf.aenderungen!.filter((a) => a.drin).map((a) => [a.datei, a.vorher, a.nachher])).toEqual([['a.ts', 'alt', 'neu'], ['b.ts', null, 'ganz']])
  })

  it('Nr. 56: ein Ordner ohne Projektnotiz ist auch im Graph kein Projekt', () => {
    const netz = baueNetz(vault({ '02 Projekte/Meetings/Montag.md': 'x', '02 Projekte/Haus/Haus.md': 'x', '02 Projekte/Haus/Plan.md': 'x' }), () => 1, () => ({ art: 'fehlt' }))
    expect(netz.themen.map((x) => [x.name, x.art])).toEqual([['Meetings', 'wissen'], ['Haus', 'projekt']])
  })
})

describe('Notizen, Suche und Graph', () => {
  it('Nr. 27 und 58: Tabs überstehen einen Neustart, derselbe Link springt noch einmal', () => {
    const auf = (z: TabZustand, pfad: string, abschnitt = '', neuerTab = false) => tabSchritt(z, { art: 'oeffne', ort: { pfad, abschnitt }, neuerTab })
    let z = auf(auf(auf(leer, 'a.md'), 'b.md'), 'c.md', '', true)
    expect(ausText(alsText(z))).toEqual(z)
    z = auf(auf(z, 'c.md', 'Ende'), 'c.md', 'Ende')
    expect([ortVon(aktiverTab(z)!).sprung, aktiverTab(z)!.verlauf.length]).toEqual([1, 2])
    expect(tabSchritt(z, { art: 'raeume', gibt: (p) => p !== 'c.md' }).tabs.map((t) => ortVon(t).pfad)).toEqual(['b.md'])
    for (const kaputt of [null, '', '{', '{"tabs":5}', '{"tabs":[{"id":1}]}', '{"tabs":[{"id":1,"stelle":3,"verlauf":[]}]}']) expect(ausText(kaputt)).toEqual(leer)
  })

  it('Nr. 30 und 60: Markdown-Links zählen wie Wikilinks', () => {
    const aufloesen = baueAufloeser(['Work/Kundenportal.md', 'Work/Interne Tools.md', 'Privat/Haus.md'].map(notiz))
    expect([zielAusAdresse('../Work/Interne%20Tools.md#Ziel', 'Privat/Haus.md'), zielAusAdresse('https://x.de', 'a.md'), zielAusAdresse('mailto:a@example.invalid', 'a.md'), zielAusAdresse('www.example.com', 'a.md'), zielAusAdresse('#Ziel', 'a.md'), zielAusAdresse('<a b.md>', 'x/y.md')]).toEqual(['Work/Interne Tools.md#Ziel', '', '', '', '#Ziel', 'x/a b.md'])
    expect(loeseAdresse('Privat/Kundenportal.md', 'Kundenportal.md', aufloesen)).toBe('Kundenportal.md')
    expect(verweise('[[Haus]] und [x](Kundenportal.md) und ![](../Privat/Haus.md)', 'Work/Interne Tools.md', aufloesen)).toEqual(['Privat/Haus.md', 'Work/Kundenportal.md'])
    const texte = vault({ 'Privat/Haus.md': 'a\nSiehe [Tools](../Work/Interne%20Tools.md) dort', 'Work/Kundenportal.md': 'x [[Interne Tools|so]]', 'Work/Interne Tools.md': '[[Interne Tools]]' })
    expect(rueckverweise('Work/Interne Tools.md', texte, aufloesen).map((r) => r.pfad)).toEqual(['Privat/Haus.md', 'Work/Kundenportal.md'])
  })

  it('Nr. 31: Tags untereinander lassen sich ändern, Verschachteltes nicht', () => {
    const text = '---\ntags:\n  - haus\n  - "a: b"\nstatus: x\nweg:\n  - a: 1\n    b: 2\n---\nText'
    const { eigenschaften } = liesKopf(text)
    expect(eigenschaften.map((e) => [e.name, e.wert, e.aenderbar])).toEqual([['tags', ['haus', 'a: b'], true], ['status', 'x', true], ['weg', ['a: 1'], false]])
    const setze = (wert: string): string => {
      const a = setzeEigenschaft(text, 0, 'tags', wert)!
      return text.slice(0, a.from) + a.insert + text.slice(a.to)
    }
    expect(setze('haus, garten')).toContain('tags:\n  - haus\n  - garten\nstatus: x\n')
    expect(liesKopf(setze('')).eigenschaften[0]).toMatchObject({ wert: [], aenderbar: true })
    expect(setzeEigenschaft(text, 2, 'weg', 'x')).toBeNull()
  })

  it('Nr. 32 und 61: findet Wörter in der Notiz und verzeiht Tippfehler', () => {
    const treffer = (text: string, eingabe: string, ganz = false) => [...text.matchAll(suchmuster(eingabe, ganz)!)].map((m) => m[0])
    expect([treffer('Die Küche und KUECHE', 'kueche'), treffer('Straße', 'strasse'), treffer('ein Café', 'cafe'), treffer('a (b) c', '(b)'), suchmuster(' ')]).toEqual([['Küche', 'KUECHE'], ['Straße'], ['Café'], ['(b)'], null])
    expect(treffer('rote  Bank, rote Tür', 'rote Bank', true)).toEqual(['rote  Bank'])
    const notizen = [bereiteVor(notiz('Garten.md'), 'Der Garten braucht Wasser'), bereiteVor(notiz('Bank.md'), 'Eine Bank im Garten')]
    expect([aehnlicheSuche(notizen, 'Gartn'), aehnlicheSuche(notizen, 'Wassre Garten'), aehnlicheSuche(notizen, 'xyzxyz'), aehnlicheSuche(notizen, 'Garten')]).toEqual(['garten', 'wasser garten', '', ''])
  })

  it('Nr. 33: nennt, was der Graph auslässt', () => {
    expect(nichtDabei(['06 Archiv/a.md', '06 Archiv/b.md', 'Home.md', '02 Projekte/x.md'], (p) => p.startsWith('02'))).toEqual([{ ordner: '06 Archiv', anzahl: 2 }, { ordner: '', anzahl: 1 }])
  })
})
