import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { baueVault } from '../demo/baue.mts'
import { erfasse } from '../src/main/vault/bestand'
import { istProjekt, setzeAufbau, STANDARD } from '../src/shared/aufbau'
import { baueEbene, baueNetz } from '../src/shared/graph'
import { baueHeute, brauchtHeute } from '../src/shared/heute'
import { baueAufloeser, wikilinkMuster, zerlegeWikilink, type Aufloesung } from '../src/shared/links'
import { baueProjekte, brauchtProjekte, fertigeEtappen, naechsterSchritt } from '../src/shared/projekte'
import { moeglicheReiter } from '../src/shared/seitenleiste'
import { planeTermine, vaultTermine } from '../src/shared/termine'
import { istVorlage, liesVorlage, planeProjekt } from '../src/shared/vorlagen'
import { vorlageAusProjekt } from '../src/shared/vorlagenbau'

const HEUTE = '2027-03-02'
const basis = realpathSync(mkdtempSync(join(tmpdir(), 'demo-test-')))
const vault = join(basis, 'vault')
const texte = new Map<string, string>()
let ordner = new Set<string>()
let aufloesen: (ziel: string) => Aufloesung
const lies = (filter: (pfad: string) => boolean): Map<string, string> => new Map([...texte].filter(([pfad]) => filter(pfad)))

beforeAll(async () => {
  setzeAufbau(STANDARD)
  baueVault(vault, HEUTE)
  const eintraege = await erfasse(vault)
  ordner = new Set(eintraege.map((e) => e.pfad))
  aufloesen = baueAufloeser(eintraege)
  for (const { pfad } of eintraege) if (pfad.endsWith('.md')) texte.set(pfad, readFileSync(join(vault, pfad), 'utf8'))
})
afterAll(() => rmSync(basis, { recursive: true }))

describe('Demo-Vault', () => {
  it('hat keine offenen Platzhalter und keine toten Links', () => {
    expect(texte.size).toBeGreaterThan(40)
    const fehler = [...texte].flatMap(([pfad, text]) => [
      ...(/@[+-]\d|@CODE/.test(pfad + text) ? [`Platzhalter in ${pfad}`] : []),
      ...[...text.matchAll(wikilinkMuster)].flatMap((t) => {
        const { ziel } = zerlegeWikilink(t[2]!)
        return aufloesen(ziel).art === 'gefunden' ? [] : [`${pfad}: ${ziel}`]
      })
    ])
    expect(fehler).toEqual([])
  })

  it('füllt Startseite und Termine', () => {
    const heute = baueHeute(lies(brauchtHeute), HEUTE)
    expect(heute.weitermachen?.text).toContain('Erde für den Balkongarten mischen')
    expect(heute.gruppen.length).toBeGreaterThan(3)
    expect(heute.aeltere).toHaveLength(1)
    const plan = planeTermine(vaultTermine(lies(brauchtHeute)), [], HEUTE)
    expect(plan.tage.map((t) => t.tag)).toEqual(['2027-03-03', '2027-03-04', '2027-03-06', '2027-03-08'])
    expect(plan.danach?.titel).toBe('Frist')
  })

  it('zeigt Projekte in jedem Zustand', () => {
    const projekte = baueProjekte(lies(brauchtProjekte), aufloesen)
    expect(projekte.map((p) => [p.name, p.status, fertigeEtappen(p)])).toEqual([
      ['Balkongarten', 'aktiv', 1], ['Rezepte App', 'aktiv', 1], ['Halbmarathon', 'aktiv', 1], ['Vereinsseite', 'pausiert', 0], ['Bücherregal', 'abgeschlossen', 1]
    ])
    expect(projekte.filter((p) => p.hatCode).map((p) => p.name)).toEqual(['Rezepte App'])
    for (const p of projekte.slice(0, 3)) expect([!!p.ziel, !!naechsterSchritt(p), p.entscheidungen.length > 0, p.verlauf.length > 1], p.name).toEqual([true, true, true, true])
  })

  it('füllt Graph und Reiter', () => {
    const { knoten, kanten } = baueEbene(baueNetz(texte, () => 0, aufloesen), '')
    expect(new Set(knoten.map((k) => k.gruppe))).toEqual(new Set(['Bereiche', 'Projekte', 'Wissen']))
    expect(kanten.length).toBeGreaterThan(10)
    // Das Plugin Ausbildung braucht Wochenpläne und gehört deshalb nicht in die Demo.
    expect(moeglicheReiter((pfad) => ordner.has(pfad))).toEqual(['heute', 'projekte', 'dump', 'graph', 'notizen', 'erweiterungen'])
  })

  it('hat eine Vorlage, und jedes Projekt taugt selbst als Vorlage', () => {
    const vorlagen = [...texte].filter(([pfad]) => istVorlage(pfad)).map(([pfad, text]) => liesVorlage(pfad, text))
    expect(vorlagen.map((v) => v.name)).toEqual(['Gartenprojekt'])
    expect(planeProjekt(vorlagen[0]!, { NAME: 'Kräuter', ZIEL: 'Frische Kräuter', PLATZ: 'Balkon' }, HEUTE, '~').notiz).toBe('02 Projekte/Kräuter/Kräuter.md')
    for (const [pfad, text] of lies(istProjekt)) {
      const v = liesVorlage('', vorlageAusProjekt(text, 'A', 'B'))
      expect(planeProjekt(v, { ...Object.fromEntries(v.fragen.map((f) => [f.name, f.auswahl[0] ?? ''])), NAME: 'Neu', ZIEL: 'Z' }, HEUTE, '~').vault[0]!.text, pfad).not.toMatch(/\{\{|^\s*- \[x\]/m)
    }
  })

  it('überschreibt keinen fremden Ordner', () => {
    const fremd = join(basis, 'fremd')
    mkdirSync(fremd)
    writeFileSync(join(fremd, 'Notiz.md'), 'wichtig')
    expect(() => baueVault(fremd, HEUTE)).toThrow('kein Demo-Ordner')
    expect(readdirSync(fremd)).toEqual(['Notiz.md'])
    baueVault(vault, HEUTE)
  })
})
