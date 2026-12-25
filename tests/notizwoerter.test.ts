import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { baueVault } from '../demo/baue.mts'
import { Ablage } from '../src/main/vault/ablage'
import { erfasse } from '../src/main/vault/bestand'
import { istTagebuch, setzeAufbau, STANDARD } from '../src/shared/aufbau'
import { errateSprache, kandidaten, planeEinrichtung, schlageVor, vorausgewaehlt } from '../src/shared/einrichtung'
import { baueZiele, fuegeEin, platzFuer } from '../src/shared/einsortieren'
import { baueEbene, baueNetz } from '../src/shared/graph'
import { baueHeute, brauchtHeute, ergaenzeLink, ohneVorsatz } from '../src/shared/heute'
import { baueAufloeser, wikilinkMuster, zerlegeWikilink, type Aufloesung } from '../src/shared/links'
import { bedeutet, liesZustand } from '../src/shared/notizwoerter'
import { baueProjekte, brauchtProjekte, fertigeEtappen, tagebuchPfad, type Projekt } from '../src/shared/projekte'
import type { Eintrag } from '../src/shared/schnittstelle'
import { liesTerminzeile, planeTermine, vaultTermine } from '../src/shared/termine'

const HEUTE = '2027-03-02'
const basis = realpathSync(mkdtempSync(join(tmpdir(), 'woerter-test-')))
const vault = join(basis, 'vault')
const texte = new Map<string, string>()
let eintraege: Eintrag[] = []
let aufloesen: (ziel: string) => Aufloesung
let projekte: Projekt[] = []
const lies = (filter: (pfad: string) => boolean): Map<string, string> => new Map([...texte].filter(([pfad]) => filter(pfad)))

beforeAll(async () => {
  baueVault(vault, HEUTE, '~/x', 'en')
  eintraege = await erfasse(vault)
  aufloesen = baueAufloeser(eintraege)
  for (const { pfad } of eintraege) if (pfad.endsWith('.md')) texte.set(pfad, readFileSync(join(vault, pfad), 'utf8'))
  const ordner = schlageVor(eintraege)
  const plan = planeEinrichtung(eintraege, { sprache: errateSprache(eintraege, 'de'), ordner, projekte: vorausgewaehlt(kandidaten(eintraege, ordner), null), nurNotizen: false })
  expect([plan.ordner, plan.notizen, plan.aufbau.weitere]).toEqual([[], [], []])
  setzeAufbau(plan.aufbau)
  projekte = baueProjekte(lies(brauchtProjekte), aufloesen)
})
afterAll(() => {
  setzeAufbau(STANDARD)
  rmSync(basis, { recursive: true })
})

describe('Englischer Vault', () => {
  it('hat keine toten Links', () => {
    const tot = [...texte].flatMap(([pfad, text]) => [...text.matchAll(wikilinkMuster)].map((t) => zerlegeWikilink(t[2]!).ziel).filter((z) => aufloesen(z).art !== 'gefunden').map((z) => `${pfad}: ${z}`))
    expect(tot).toEqual([])
  })

  it('füllt Startseite und Termine', () => {
    const heute = baueHeute(lies(brauchtHeute), HEUTE)
    expect(ohneVorsatz(heute.weitermachen!.text)).toBe('mix the soil for the balcony garden, pots A and B first')
    // Drei Tagesnotizen und die Inbox
    expect([heute.gruppen.length, heute.aeltere.length]).toEqual([4, 1])
    const termine = vaultTermine(lies(brauchtHeute))
    expect(planeTermine(termine, [], HEUTE).tage.map((t) => t.tag)).toEqual(['2027-03-03', '2027-03-04', '2027-03-06', '2027-03-08'])
    expect(termine.find((t) => t.titel === 'Pick up soil and pots')).toMatchObject({ von: '10:00', bis: '12:00' })
    expect(termine.filter((t) => t.titel === 'Frist').map((t) => t.quelle).sort()).toEqual(['Balcony Garden', 'Half Marathon'])
  })

  it('liest Projekte genau wie auf Deutsch', () => {
    expect(projekte.map((p) => [p.name, p.status, p.typ, `${fertigeEtappen(p)}/${p.etappen.length}`])).toEqual([
      ['Balcony Garden', 'aktiv', 'Projekt', '1/4'], ['Recipe App', 'aktiv', 'App', '1/3'], ['Half Marathon', 'aktiv', 'Projekt', '1/3'],
      ['Garden Club Website', 'pausiert', 'Website', '0/2'], ['Bookshelf', 'abgeschlossen', 'Projekt', '1/1']
    ])
    const [garten] = projekte as [Projekt]
    expect(garten.etappen[0]!.fertigWenn).toBe('every pot has a place')
    expect([garten.ziel.slice(0, 15), garten.eckdaten.length, garten.schritte.length, garten.entscheidungen.length, garten.ideen.length, garten.offen.length]).toEqual(['Grow vegetables', 3, 2, 3, 2, 1])
    expect(garten.verlauf[0]!.zeilen).toContain('Trellis holds, added two more anchors')
  })

  it('schreibt neue Tagebucheinträge in den vorhandenen Ordner', async () => {
    const pfad = tagebuchPfad(projekte[0]!, HEUTE)
    expect([pfad, istTagebuch(pfad)]).toEqual([`02 Projects/Balcony Garden/Journal/${HEUTE} Balcony Garden.md`, true])
    expect((await new Ablage(vault, join(basis, 's')).speichere(pfad, 'x', null)).art).toBe('gespeichert')
    // Gibt es den Ordner noch nicht, entsteht genau der genannte.
    expect((await new Ablage(vault, join(basis, 's')).speichere(`02 Projects/Bookshelf/Journal/${HEUTE} Bookshelf.md`, 'x', null)).art).toBe('gespeichert')
    expect(readdirSync(join(vault, '02 Projects/Bookshelf')).sort()).toEqual(['Bookshelf.md', 'Journal'])
  })

  it('trägt unter den englischen Überschriften ein', () => {
    const ziele = baueZiele(texte, `05 Daily Notes/${HEUTE}.md`)
    expect(ziele.map((z) => z.name)).not.toContain('Bookshelf')
    const garten = ziele.find((z) => z.name === 'Balcony Garden')!
    expect(garten.beschreibung).toMatch(/^Grow vegetables/)
    const text = texte.get(garten.pfad)!
    for (const [art, ueberschrift] of [['aufgabe', 'Next steps'], ['termin', 'Dates'], ['entscheidung', 'Decisions'], ['idee', 'Ideas']] as const) {
      const platz = platzFuer({ ziel: garten.id, art, text: 'New', datum: HEUTE, uhrzeit: '' }, garten, HEUTE)
      const neu = fuegeEin(text, platz)
      expect([neu.einfuegung.abschnitt, neu.text.split('\n').length - text.split('\n').length], art).toEqual([ueberschrift, 1])
    }
    expect(ergaenzeLink(texte.get('05 Daily Notes/2027-03-01.md')!, '[[Recipe App]]')).toContain('|Journal Balcony Garden]]\n- [[Recipe App]]\n')
  })

  it('zeigt Themen und Verbindungen im Graph', () => {
    const { knoten, kanten } = baueEbene(baueNetz(texte, () => 0, aufloesen), '')
    expect(new Set(knoten.map((k) => k.art))).toEqual(new Set(['projekt', 'bereich', 'wissen']))
    expect(knoten.map((k) => k.name)).not.toContain('Bookshelf')
    expect(kanten.length).toBeGreaterThan(8)
  })
})

describe('Wörter in Notizen', () => {
  it('gelten in jeder Sprache, aber nur als ganze Überschrift', () => {
    expect([bedeutet('Next Steps', 'Nächste Schritte'), bedeutet('OFFEN', 'Offen'), bedeutet('Next steps for Bob', 'Nächste Schritte'), bedeutet('Goal', 'Offen'), bedeutet('Eigenes', 'Eigenes')]).toEqual([true, true, false, false, true])
    expect(['active', 'On hold', ' done ', 'pausiert', 'irgendwann', ''].map(liesZustand)).toEqual(['aktiv', 'pausiert', 'abgeschlossen', 'pausiert', 'irgendwann', ''])
  })

  it('versteht Zeitspannen in beiden Sprachen', () => {
    for (const z of ['bis', 'to', 'until', '-', '–']) expect(liesTerminzeile(`- 2027-01-15 14:30 ${z} 16:00 Call`), z).toMatchObject({ tag: '2027-01-15', von: '14:30', bis: '16:00', titel: 'Call' })
    expect(liesTerminzeile('- 2027-01-15 14:30 to do list')).toMatchObject({ von: '14:30', bis: '', titel: 'to do list' })
  })
})
