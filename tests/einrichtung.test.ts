import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Einrichtung, liesWunsch } from '../src/main/einrichtung'
import { erfasse } from '../src/main/vault/bestand'
import { aufbau, istProjekt, istTagebuch, projektname, projektordner, setzeAufbau, STANDARD, tagesdatum } from '../src/shared/aufbau'
import { brauchtEinrichtung, kandidaten, liesAufbau, planeEinrichtung, schlageVor, vorausgewaehlt, type Ordnerwahl } from '../src/shared/einrichtung'
import { baueNetz, themaVon } from '../src/shared/graph'
import { baueHeute, brauchtHeute } from '../src/shared/heute'
import { baueAufloeser } from '../src/shared/links'
import { baueProjekte, brauchtProjekte } from '../src/shared/projekte'
import { moeglicheReiter } from '../src/shared/seitenleiste'
import { vaultTermine } from '../src/shared/termine'
import { EINGEBAUT, eingebauteVorlage, liesVorlage, planeProjekt } from '../src/shared/vorlagen'

const FREMD: Record<string, string> = {
  'Willkommen.md': 'Hallo\r\nWelt',
  'Daily/2026-12-01.md': '## Offen\n- [ ] Müll\n',
  'Daily/2026-12-02.md': '',
  'Daily/2026-12-03.md': '',
  'Projects/Website/README.md': '# Website\n\nNeuer Auftritt für den Verein.\nMit Kalender.\n\n- [ ] Texte schreiben\n- [x] Domain\n## Ideen\n- [ ] Shop\n',
  'Projects/Website/Technik.md': '- [ ] Hoster wählen\n',
  'Projects/Website/Tagebuch/2026-12-05 Website.md': '## Offen\n- [ ] Logo\n',
  'Projects/Blog/Blog.md': '## Tasks\n- [ ] Erster Beitrag\n',
  'Projects/Notizzettel.md': 'nur so',
  'Uni/Mathe/Skript.md': 'Siehe [[README]]',
  'Uni/Mathe/Zettel.md': '- [ ] Blatt 3\n',
  'Rezepte/Pizza.md': '- 2027-01-05 kein Termin\n'
}

let o = ''
beforeEach(() => {
  o = realpathSync(mkdtempSync(join(tmpdir(), 'einrichtung-test-')))
  for (const [p, t] of Object.entries(FREMD)) {
    mkdirSync(dirname(join(o, 'v', p)), { recursive: true })
    writeFileSync(join(o, 'v', p), t)
  }
  mkdirSync(join(o, 'v/.obsidian'))
  mkdirSync(join(o, 'v/Leer'))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  setzeAufbau(STANDARD)
  vi.restoreAllMocks()
  rmSync(o, { recursive: true })
})
const wurzel = () => join(o, 'v')
const alleDateien = () => Object.fromEntries((readdirSync(wurzel(), { recursive: true }) as string[]).filter((p) => statSync(join(wurzel(), p)).isFile()).map((p) => [p, readFileSync(join(wurzel(), p), 'utf8')]))
const richte = async (projekte: string[] | null, ordner?: Partial<Ordnerwahl>, nurNotizen = false) => {
  const eintraege = await erfasse(wurzel())
  const wahl = { ...schlageVor(eintraege), ...ordner }
  const e = new Einrichtung(join(o, 'daten/aufbau.json'))
  const ergebnis = await e.richteEin(wurzel(), eintraege, { sprache: 'de', ordner: wahl, projekte: projekte ?? vorausgewaehlt(kandidaten(eintraege, wahl), null), nurNotizen })
  setzeAufbau(e.aufbau)
  return { e, ergebnis }
}

describe('Vorschlag', () => {
  it('erkennt vorhandene Ordner und ergänzt nur Fehlendes', async () => {
    const eintraege = await erfasse(wurzel())
    expect(schlageVor(eintraege)).toEqual({ inbox: 'Inbox', projekte: 'Projects', tagesnotizen: 'Daily', bereiche: '', ressourcen: '' })
    const ordner = (...namen: string[]) => schlageVor(namen.map((pfad) => ({ pfad, art: 'ordner', geaendert: 0, groesse: 0 })))
    expect(ordner('10 Areas', '20 Resources')).toEqual({ inbox: '01 Inbox', projekte: '02 Projekte', tagesnotizen: '05 Daily Notes', bereiche: '10 Areas', ressourcen: '20 Resources' })
    expect(ordner()).toMatchObject({ inbox: 'Inbox', projekte: 'Projekte', tagesnotizen: 'Tagesnotizen' })
    const tage = ['a', 'b', 'c'].map((_, i) => ({ pfad: `Log/2026-01-0${i + 1}.md`, art: 'notiz' as const, geaendert: 0, groesse: 0 }))
    expect(schlageVor(tage).tagesnotizen).toBe('Log')
  })

  it('fragt nur, wenn etwas Nötiges fehlt', () => {
    expect(brauchtEinrichtung(() => false)).toBe(true)
    expect(brauchtEinrichtung((p) => p !== '05 Daily Notes')).toBe(true)
    expect(brauchtEinrichtung((p) => ['01 Inbox', '02 Projekte', '05 Daily Notes'].includes(p))).toBe(false)
  })

  it('schlägt Ordner aus dem Projektordner vor und bietet den Rest an', async () => {
    const eintraege = await erfasse(wurzel())
    const liste = kandidaten(eintraege, schlageVor(eintraege))
    const k = (id: string) => liste.find((x) => x.id === id)
    expect(vorausgewaehlt(liste, null)).toEqual(['Projects/Blog', 'Projects/Website', 'Projects/Notizzettel.md'])
    expect(k('Projects/Website')).toMatchObject({ notiz: 'Projects/Website/README.md', neu: false, vonSelbst: false })
    expect(k('Projects/Blog')).toMatchObject({ vonSelbst: true })
    expect(k('Uni/Mathe')).toMatchObject({ notiz: 'Uni/Mathe/Mathe.md', neu: true, notizen: 2 })
    expect(k('Rezepte')).toMatchObject({ notiz: 'Rezepte/Pizza.md', neu: false })
    for (const nie of ['Daily', 'Projects', 'Leer', 'Projects/Website/Tagebuch', 'Daily/2026-12-01.md']) expect(k(nie)).toBeUndefined()
  })
})

describe('Einrichten', () => {
  it('lässt alles Vorhandene Byte für Byte in Ruhe', async () => {
    const vorher = alleDateien()
    const { ergebnis } = await richte(['Projects/Website', 'Projects/Blog', 'Uni/Mathe'])
    expect(ergebnis).toEqual({ art: 'fertig', angelegt: ['Inbox/', 'Uni/Mathe/Mathe.md'] })
    const { 'Uni/Mathe/Mathe.md': neu, ...rest } = alleDateien()
    expect(rest).toEqual(vorher)
    expect(neu).toContain('# Mathe\n')
    // Noch einmal ändert nichts mehr, auch nicht an der neuen Notiz.
    writeFileSync(join(wurzel(), 'Uni/Mathe/Mathe.md'), 'meins')
    expect((await richte(['Projects/Website', 'Uni/Mathe'])).ergebnis).toEqual({ art: 'fertig', angelegt: [] })
    expect(alleDateien()['Uni/Mathe/Mathe.md']).toBe('meins')
    expect(new Einrichtung(join(o, 'daten/aufbau.json')).aufbau).toEqual(aufbau())
  })

  it('legt bei „Nur Notizen“ gar nichts an', async () => {
    const vorher = readdirSync(wurzel(), { recursive: true })
    const { e, ergebnis } = await richte(null, {}, true)
    expect([ergebnis, e.eingerichtet, e.aufbau.inbox, e.aufbau.projekte]).toEqual([{ art: 'fertig', angelegt: [] }, true, '', 'Projects'])
    expect(readdirSync(wurzel(), { recursive: true })).toEqual(vorher)
  })

  it('weist unmögliche Ordner ab, bevor etwas entsteht', async () => {
    symlinkSync(o, join(wurzel(), 'raus'))
    const vorher = readdirSync(wurzel(), { recursive: true })
    for (const inbox of ['../weg', '/tmp/x', '.obsidian', 'Uni/.x', 'a//b', 'Fehlt/Inbox', 'Projects', 'projects', 'Willkommen.md', 'a:b', 'raus/x']) {
      expect((await richte([], { inbox })).ergebnis.art, inbox).toBe('fehler')
    }
    expect(readdirSync(wurzel(), { recursive: true })).toEqual(vorher)
    expect(liesWunsch(null)).toEqual({ sprache: 'de', ordner: { inbox: '', projekte: '', tagesnotizen: '', bereiche: '', ressourcen: '' }, projekte: [], nurNotizen: false })
    expect(liesWunsch({ ordner: { inbox: 7 }, projekte: [1, 'a'], nurNotizen: 'ja' })).toMatchObject({ ordner: { inbox: '' }, projekte: ['a'], nurNotizen: false })
  })

  it('verwirft beschädigte Merkdateien', () => {
    for (const roh of [null, 5, {}, { ...STANDARD, inbox: '../x' }, { ...STANDARD, projekte: 3 }]) expect(liesAufbau(roh)).toBeNull()
    expect(liesAufbau({ ...STANDARD, weitere: [null, { notiz: 'a.md', ordner: 'b' }, { notiz: 'b/a.md', ordner: 'b' }], ohne: [1, 'x'] })).toEqual({ ...STANDARD, weitere: [{ notiz: 'b/a.md', ordner: 'b' }], ohne: ['x'] })
  })
})

describe('Fremder Vault im Dashboard', () => {
  const lies = (brauche: (p: string) => boolean) => new Map(Object.entries(FREMD).filter(([p]) => brauche(p)))
  const aufloesen = baueAufloeser(Object.keys(FREMD).map((pfad) => ({ pfad, art: 'notiz', geaendert: 0, groesse: 0 })))

  it('zeigt übernommene Projekte mit Ziel und Aufgaben, auch ohne die Überschriften des Dashboards', async () => {
    await richte(['Projects/Website', 'Projects/Blog', 'Rezepte'])
    expect([istProjekt('Projects/Notizzettel.md'), projektname('Projects/Website/README.md'), projektordner('Projects/Website/README.md')]).toEqual([false, 'Website', 'Projects/Website'])
    expect([istTagebuch('Projects/Website/Tagebuch/2026-12-05 Website.md'), istTagebuch('Uni/Tagebuch/2026-12-05.md'), tagesdatum('Daily/2026-12-01.md')]).toEqual([true, false, '2026-12-01'])
    const p = baueProjekte(lies(brauchtProjekte), aufloesen)
    const website = p.find((x) => x.name === 'Website')!
    expect(p.map((x) => x.name).sort()).toEqual(['Blog', 'Rezepte', 'Website'])
    expect(website.ziel).toBe('Neuer Auftritt für den Verein.\nMit Kalender.')
    expect([website.schritte, website.spaeter, website.offen, website.ausNotizen].map((l) => l.map((a) => a.text))).toEqual([['Texte schreiben', 'Domain'], ['Shop'], ['Logo'], ['Hoster wählen']])
    expect(website.tagebuch).toBe('Projects/Website/Tagebuch')
  })

  it('füllt Heute, Graph und Reiter', async () => {
    await richte(['Projects/Website', 'Uni/Mathe'])
    expect(baueHeute(lies(brauchtHeute), '2026-12-23').weitermachen?.text).toBe('Müll')
    // Der Prüfungstermin gehört nur in Vaults mit Wochenplänen.
    expect(vaultTermine(lies(brauchtHeute))).toEqual([])
    expect([themaVon('Uni/Mathe/Skript.md'), themaVon('Rezepte/Pizza.md'), themaVon('Daily/2026-12-01.md'), themaVon('Willkommen.md')]).toEqual([
      { id: 'Uni/Mathe', art: 'projekt', name: 'Mathe' }, { id: 'Rezepte', art: 'wissen', name: 'Rezepte' }, null, null
    ])
    const netz = baueNetz(new Map(Object.entries(FREMD)), () => 0, aufloesen)
    expect(netz.links.some((l) => l.von === 'Uni/Mathe/Skript.md' && l.nach === 'Projects/Website/README.md')).toBe(true)
    const da = new Set((await erfasse(wurzel())).map((e) => e.pfad))
    expect(moeglicheReiter((x) => da.has(x))).toEqual(['heute', 'projekte', 'dump', 'graph', 'notizen', 'erweiterungen'])
  })

  it('behandelt Projekte, die während des Einrichtens dazukommen, nicht als abgewählt', async () => {
    const eintraege = await erfasse(wurzel())
    const ordner = schlageVor(eintraege)
    const wunsch = { sprache: 'de', ordner, projekte: ['Projects/Website'], nurNotizen: false }
    const alle = kandidaten(eintraege, ordner).map((k) => k.id)
    expect(planeEinrichtung(eintraege, { ...wunsch, gezeigt: alle }).aufbau.ohne).toContain('Projects/Blog/Blog.md')
    expect(planeEinrichtung(eintraege, { ...wunsch, gezeigt: alle.filter((id) => !id.includes('Blog')) }).aufbau.ohne).toEqual(['Projects/Notizzettel.md'])
  })

  it('merkt sich Abgewähltes und zeigt es in der Auswahl richtig an', async () => {
    await richte(['Projects/Website'])
    expect([istProjekt('Projects/Blog/Blog.md'), istProjekt('Projects/Website/README.md')]).toEqual([false, true])
    const eintraege = await erfasse(wurzel())
    const { inbox, projekte, tagesnotizen, bereiche, ressourcen } = aufbau()
    const wahl = { inbox, projekte, tagesnotizen, bereiche, ressourcen }
    expect(vorausgewaehlt(kandidaten(eintraege, wahl), aufbau())).toEqual(['Projects/Website'])
    expect(planeEinrichtung(eintraege, { sprache: 'de', ordner: wahl, projekte: ['Projects/Website'], nurNotizen: false })).toEqual({ aufbau: aufbau(), ordner: [], notizen: [] })
  })
})

it('hat eine eingebaute Vorlage ohne Links und offene Platzhalter', async () => {
  await richte([], { projekte: 'Projekte' })
  const plan = planeProjekt(liesVorlage(EINGEBAUT, eingebauteVorlage()), { NAME: 'Garten', ZIEL: 'Beete anlegen' }, '2026-12-23', '~/Developer')
  expect([plan.notiz, plan.kennung, plan.code]).toEqual(['Projekte/Garten/Garten.md', '', []])
  expect(plan.vault[0]!.text).toContain('- Bis wann: offen')
  expect(plan.vault[0]!.text).not.toMatch(/\[\[|\{\{/)
})
