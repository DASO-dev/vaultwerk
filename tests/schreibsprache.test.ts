import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { legeProjektAn } from '../src/main/anlegen'
import { Einrichtung, liesWunsch } from '../src/main/einrichtung'
import { erfasse } from '../src/main/vault/bestand'
import { setzeAufbau, STANDARD, vorlagenordner } from '../src/shared/aufbau'
import { errateSprache, liesAufbau, neuerName, schlageVor } from '../src/shared/einrichtung'
import { fuegeEin } from '../src/shared/einsortieren'
import { baueHeute, neueTagesnotiz } from '../src/shared/heute'
import { baueProjekte, neuerTagebucheintrag, tagebuchPfad } from '../src/shared/projekte'
import { schnellname } from '../src/shared/schnellnotiz'
import type { Eintrag } from '../src/shared/schnittstelle'
import { eingebauteVorlage, istVorlage, liesVorlage, planeProjekt } from '../src/shared/vorlagen'
import { einfacherEntwurf, pruefeEntwurf, textAusEntwurf, vorlageAusProjekt } from '../src/shared/vorlagenbau'

const EN = { ...STANDARD, sprache: 'en', projekte: '02 Projects', ressourcen: '04 Resources' }
const HEUTE = '2027-03-02'
/** Deutsche Wörter, die in einem englischen Vault nichts zu suchen haben */
const DEUTSCH = /[äöüßÄÖÜ„]|\b(Etappe|Ziel|Entscheidungen|Offen|offen|Datum|Frage|Projekt|projekt|aktiv|typ|erstellt|Fertig|und|oder|Tagebuch|Vorlage)\b/
const ordner = (...pfade: string[]): Eintrag[] => pfade.map((pfad) => ({ pfad, art: 'ordner', geaendert: 0, groesse: 0 }))
let basis = ''

beforeEach(() => {
  basis = realpathSync(mkdtempSync(join(tmpdir(), 'schreib-test-')))
  setzeAufbau(EN)
})
afterEach(() => {
  setzeAufbau(STANDARD)
  rmSync(basis, { recursive: true })
})

describe('Englischer Vault', () => {
  it('bekommt englische Tagesnotizen, die sich selbst wieder lesen lassen', () => {
    const text = neueTagesnotiz(HEUTE, ['[[a|b]]'])
    expect(text).toContain('## What happened\n- \n\n## Decisions\n- \n\n## Open\n- [ ] \n\n## Related\n- [[a|b]]\n')
    expect(text).not.toMatch(DEUTSCH)
    const heute = baueHeute(new Map([[`05 Daily Notes/${HEUTE}.md`, text.replace('- [ ] ', '- [ ] Call')]]), HEUTE)
    expect(heute.weitermachen?.text).toBe('Call')
    expect(fuegeEin('# A\n', { abschnitte: ['Nächste Schritte'], zeile: '- [ ] x' }).text).toBe('# A\n\n## Next steps\n- [ ] x\n')
    expect(schnellname('', new Date(2027, 0, 1, 9, 5))).toBe('Quick note 09-05')
  })

  it('legt Projekte aus der eingebauten Vorlage an, samt Tagebuch', async () => {
    mkdirSync(join(basis, 'v/02 Projects'), { recursive: true })
    mkdirSync(join(basis, 'code'))
    expect(eingebauteVorlage()).not.toMatch(DEUTSCH)
    const v = liesVorlage('', eingebauteVorlage())
    expect([v.name, v.typ, v.fragen.map((f) => [f.name, f.art, f.sonst])]).toEqual(['Project', 'projekt', [['NAME', 'text', ''], ['ZIEL', 'text', ''], ['DUE', 'datum', 'open'], ['CODE', 'auswahl', '']]])
    const plan = planeProjekt(v, { NAME: 'Garden', ZIEL: 'Fresh herbs', CODE: 'no' }, HEUTE, '~/x')
    expect((await legeProjektAn(join(basis, 'v'), join(basis, 'code'), plan)).art).toBe('angelegt')
    expect(readdirSync(join(basis, 'v/02 Projects/Garden')).sort()).toEqual(['Garden.md', 'Journal'])
    const text = readFileSync(join(basis, 'v/02 Projects/Garden/Garden.md'), 'utf8')
    expect(text).toContain(`tags: [project]\ntype: project\nstatus: active\ncreated: ${HEUTE}\n`)
    expect(text).not.toMatch(DEUTSCH)
    const [p] = baueProjekte(new Map([['02 Projects/Garden/Garden.md', text]]), () => ({ art: 'fehlt' }))
    expect([p!.status, p!.ziel, p!.etappen.map((e) => e.titel), p!.eckdaten]).toEqual(['aktiv', 'Fresh herbs', ['Stage 1: Clarify', 'Stage 2: Do the work'], ['Due: open']])
    expect(tagebuchPfad(p!, HEUTE)).toBe(`02 Projects/Garden/Journal/${HEUTE} Garden.md`)
    expect(neuerTagebucheintrag(p!, HEUTE)).not.toMatch(DEUTSCH)
  })

  it('baut englische Vorlagen aus Fragen und aus Projekten', () => {
    const a = { name: 'Client', ziel: '', schritte: '', fragen: 'Who is the client?\nDue date', code: 'frage' as const }
    const entwurf = pruefeEntwurf({ beschreibung: 'For client work.', fragen: [{ text: 'What is the project called?', art: 'text' }, { text: 'Which size?', art: 'auswahl', auswahl: ['small', 'large'] }], etappen: [{ titel: 'Stage 1: Offer', aufgaben: ['Talk'], fertigWenn: 'Done when: signed' }], abschnitte: ['Goal', 'Contacts'] }, a)!
    expect([entwurf.fragen.length, entwurf.etappen[0], entwurf.abschnitte]).toEqual([1, { titel: 'Offer', aufgaben: ['Talk'], fertigWenn: 'signed' }, ['Contacts']])
    for (const text of [textAusEntwurf(entwurf), textAusEntwurf(einfacherEntwurf(a)), textAusEntwurf(einfacherEntwurf({ ...a, fragen: '', code: 'ja' }))]) {
      expect(text).not.toMatch(DEUTSCH)
      const v = liesVorlage('', text)
      const antworten = { ...Object.fromEntries(v.fragen.map((f) => [f.name, f.auswahl[0] ?? ''])), NAME: 'New', ZIEL: 'G', CODE: 'yes' }
      const plan = planeProjekt(v, antworten, HEUTE, '~/x')
      expect([plan.kennung, plan.code.map((c) => c.pfad)]).toEqual(['new', ['CLAUDE.md', '.gitignore']])
      expect([plan.vault, plan.code].flat().map((d) => d.text).join()).not.toMatch(/\{\{/)
      // Wer beim Bauen „ja“ sagt, wird später nicht noch einmal gefragt.
      if (v.fragen.some((f) => f.name === 'CODE')) expect(planeProjekt(v, { ...antworten, CODE: 'no' }, HEUTE, '~/x').code).toEqual([])
    }
    const projekt = '---\nstatus: active\n---\n# Bath\n## Goal\nNew bath\n## Key facts\n- Due: 2027-01-01\n## Stages\n### Stage 1: Plan\n- [x] Ask Bath\n## Decisions\n- Blue\n'
    const v = liesVorlage('', vorlageAusProjekt(projekt, 'Bath', 'Renovation'))
    expect(v.fragen.map((f) => f.art)).toEqual(['text', 'text', 'datum'])
    const { vault } = planeProjekt(v, { NAME: 'Kitchen', ZIEL: 'New kitchen' }, HEUTE, '~/x')
    expect(vault[0]!.text).toContain('- [ ] Ask Kitchen')
    expect(vault[0]!.text).not.toMatch(/Blue|New bath|2027-01-01/)
  })

  it('erkennt Vorlagen in jeder Sprache', () => {
    expect(vorlagenordner()).toBe('04 Resources/Project templates')
    const pfade = ['04 Resources/Project templates/Template App.md', '04 Resources/Projektvorlagen/Vorlage App.md', '04 Resources/Project templates/App.md', 'Project templates/Template App.md', '04 Resources/Project templates/x/Template App.md']
    expect(pfade.map(istVorlage)).toEqual([true, true, false, false, false])
    const mitBedingung = eingebauteVorlage().replace('\n## Project note', '| `{{KIND}}` | short | is dropped | Stage 2: Do the work |\n| `{{KIND}}` | long | is added after stage 1 | Stage: Review |\n\n## Project note')
      .replace('| Due? |', '| Kind? | `{{KIND}}` | short, long |\n| Due? |').replace('## Later\n\n## Decisions\n````', '## Later\n\n## Decisions\n````\n\n```\n### Stage: Review\n- [ ] Look again\n```')
    const etappen = (KIND: string) => [...planeProjekt(liesVorlage('', mitBedingung), { NAME: 'N', ZIEL: 'G', CODE: 'no', KIND }, HEUTE, '~').vault[0]!.text.matchAll(/^### (.+)$/gm)].map((t) => t[1])
    expect([etappen('short'), etappen('long')]).toEqual([['Stage 1: Clarify'], ['Stage 1: Clarify', 'Stage 2: Review', 'Stage 3: Do the work']])
  })
})

describe('Sprache des Vaults', () => {
  it('wird an den Ordnern erkannt', () => {
    expect(errateSprache(ordner('01 Inbox', '02 Projekte', '03 Bereiche', '04 Ressourcen', '05 Daily Notes'), 'en')).toBe('de')
    expect(errateSprache(ordner('Projects', 'Areas', 'Journal'), 'de')).toBe('en')
    expect([errateSprache(ordner('Uni', 'Rezepte'), 'en'), errateSprache([], 'de')]).toEqual(['en', 'de'])
  })

  it('bestimmt die Namen neuer Ordner', () => {
    expect(schlageVor([], 'en')).toMatchObject({ inbox: 'Inbox', projekte: 'Projects', tagesnotizen: 'Daily Notes', bereiche: '' })
    const nummeriert = ordner('00 Stuff', '09 Misc')
    expect([neuerName('projekte', nummeriert, 'en'), neuerName('tagesnotizen', nummeriert, 'en'), neuerName('projekte', nummeriert, 'de')]).toEqual(['02 Projects', '05 Daily Notes', '02 Projekte'])
  })

  it('wird beim Einrichten gemerkt, alte Einstellungen bleiben deutsch', async () => {
    mkdirSync(join(basis, 'v'))
    const datei = join(basis, 'aufbau.json')
    const wunsch = liesWunsch({ sprache: 'en', ordner: schlageVor([], 'en'), projekte: [] })
    expect((await new Einrichtung(datei).richteEin(join(basis, 'v'), await erfasse(join(basis, 'v')), wunsch)).art).toBe('fertig')
    expect(new Einrichtung(datei).aufbau).toMatchObject({ sprache: 'en', projekte: 'Projects' })
    expect(readdirSync(join(basis, 'v')).sort()).toEqual(['Daily Notes', 'Inbox', 'Projects'])
    const alt = { inbox: 'I', projekte: 'P', tagesnotizen: 'T', bereiche: '', ressourcen: '' }
    expect([liesAufbau(alt)?.sprache, liesAufbau({ ...alt, sprache: '../x' })?.sprache, liesWunsch({ sprache: 'xx' }).sprache]).toEqual(['de', 'de', 'de'])
  })
})
