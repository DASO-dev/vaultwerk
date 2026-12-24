import { afterEach, describe, expect, it } from 'vitest'
import { datumsformat, setzeSprache, sprache, sprachen, spracheDesMacs, t } from '../src/shared/sprache'
import '../src/plugins'
import { setzePluginstaende } from '../src/shared/plugins'
import { claudeSkript } from '../src/main/projekt'
import { beschreibe, laufArgumente, verarbeite, type Lauf } from '../src/shared/claudelauf'
import { baueFrage, einsortierAnweisung } from '../src/shared/einsortieren'
import { graphAnweisung } from '../src/shared/graph'
import { setzeNotizsprache } from '../src/shared/notizwoerter'
import { entwurfsAnweisung } from '../src/shared/vorlagenbau'
import { eintragName, moeglicheReiter } from '../src/shared/seitenleiste'
import { vaultTermine } from '../src/shared/termine'
import { liesVorlage } from '../src/shared/vorlagen'
import { vorTagen } from '../src/shared/zeit'

const dateien = import.meta.glob<Record<string, string | Record<string, string>>>('../sprachen/*.json', { eager: true, import: 'default' })
const de = dateien['../sprachen/de.json']!
const formen = (satz: string | Record<string, string>): string[] => (typeof satz === 'string' ? [satz] : Object.values(satz))
const platzhalter = (satz: string): string[] => [...new Set(satz.match(/\{\w+\}/g) ?? [])].sort()

afterEach(() => {
  setzeSprache('de', 'DE')
  setzeNotizsprache('de')
})

describe.each(Object.entries(dateien))('%s', (pfad, tabelle) => {
  const code = /(\w[\w-]*)\.json$/.exec(pfad)![1]!

  it('kennt nur Texte, die es gibt, und hat einen Namen', () => {
    expect(Object.keys(tabelle).filter((k) => !(k in de))).toEqual([])
    expect(tabelle['sprache.name']).toBeTruthy()
  })

  it('hat dieselben Platzhalter wie die deutsche Fassung und passende Mehrzahlformen', () => {
    const erlaubt = new Intl.PluralRules(code).resolvedOptions().pluralCategories as string[]
    const fehler = Object.entries(tabelle).flatMap(([k, satz]) => {
      const soll = platzhalter(formen(de[k]!).at(-1)!)
      return [
        ...(formen(satz).some((s) => !s.trim()) ? [`${k}: leer`] : []),
        ...(typeof satz !== typeof de[k] ? [`${k}: Mehrzahl passt nicht`] : []),
        ...(typeof satz !== 'string' && (!satz['other'] || Object.keys(satz).some((f) => !erlaubt.includes(f))) ? [`${k}: falsche Form`] : []),
        // In der Einzahl darf die Zahl fehlen: "ein Tag"
        ...formen(satz).flatMap((s) => (platzhalter(s).some((p) => !soll.includes(p)) || soll.some((p) => p !== '{n}' && !s.includes(p)) ? [`${k}: Platzhalter in „${s}“`] : []))
      ]
    })
    expect(fehler).toEqual([])
  })
})

describe('Anweisungen an Claude', () => {
  // Diese Wörter stehen auch im Format der Antwort. Übersetzt würde Claude sie falsch zurückgeben.
  const fest = {
    'anweisung.einsortieren': ['text', 'ziel', 'art', 'datum', 'uhrzeit', 'heute', 'inbox', 'aufgabe', 'idee', 'entscheidung', 'termin', 'erlebt', '<nachricht>', '{sprache}'],
    'anweisung.graph': ['grund', '{sprache}'],
    'anweisung.vorlage': ['beschreibung', 'fragen', 'text', 'datum', 'auswahl', 'sonst', 'etappen', 'titel', 'fertigWenn', 'abschnitte', '<antworten>', '{sprache}'],
    'anweisung.aufgabe': ['- [ ]', '- [x]', '{rueckfrage}', '{sprache}']
  }
  it.each(Object.entries(dateien))('behalten in %s die festen Wörter', (_, tabelle) => {
    for (const [k, worte] of Object.entries(fest)) {
      if (tabelle[k]) expect(worte.filter((x) => !(tabelle[k] as string).includes(x)), k).toEqual([])
    }
  })

  it('richten sich nach dem Vault oder nach der App', () => {
    const stand = (): string[] => [einsortierAnweisung(), entwurfsAnweisung(), graphAnweisung(), laufArgumente('').at(-1)!].map((x) => /(auf Deutsch|in Deutsch|in English)/.exec(x)?.[1] ?? 'fehlt')
    expect(stand()).toEqual(Array(4).fill('auf Deutsch'))
    // Englische App mit deutschem Vault: Notizen bleiben deutsch, was nur in der App steht, wird englisch.
    setzeSprache('en')
    expect(stand()).toEqual(['auf Deutsch', 'auf Deutsch', 'in English', 'in English'])
    setzeNotizsprache('en')
    expect(stand()).toEqual(Array(4).fill('in English'))
    expect(baueFrage([], 'x', '2026-12-24')).toContain('Today is Thursday, 2026-12-24.')
  })

  it('erkennen Rückfragen und verbotene Befehle in jeder Sprache', () => {
    const lauf = { schritte: [], plan: [], dateien: [], abgelehnt: [], stand: 'laeuft' } as unknown as Lauf
    const ende = (result: string) => { const l = verarbeite(lauf, { type: 'result', subtype: 'success', result }, '/a'); return [l.stand, l.ergebnis] }
    for (const code of ['de', 'en']) {
      setzeSprache(code)
      expect([ende('**Question:** Which color?'), ende('Rückfrage: Welche Farbe?'), ende('No question left.')]).toEqual([['frage', 'Which color?'], ['frage', 'Welche Farbe?'], ['fertig', 'No question left.']])
      const mitBefehl = verarbeite(lauf, { type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'Bash', input: { command: 'git push' } }] } }, '/a')
      expect(verarbeite(mitBefehl, { type: 'system', subtype: 'permission_denied', tool_use_id: '1' }, '/a').abgelehnt).toEqual(['git push'])
    }
  })
})

describe('Sprache', () => {
  it('ist auf Deutsch und Englisch vollständig', () => {
    expect(Object.keys(de).filter((k) => !(k in dateien['../sprachen/en.json']!))).toEqual([])
    expect(sprachen()).toEqual(expect.arrayContaining([{ code: 'de', name: 'Deutsch' }, { code: 'en', name: 'English' }]))
  })

  it('setzt Werte ein und wählt Einzahl oder Mehrzahl', () => {
    expect([t('zeit.vorTagen', { n: 2 }), t('projekt.etappen', { fertig: 0, n: 1 }), t('heute.inbox', { name: '{n} $& a' })]).toEqual(['vor 2 Tagen', '0 von 1 Etappe', 'Inbox: {n} $& a'])
    setzeSprache('en', 'DE')
    expect([t('zeit.vorTagen', { n: 1 }), t('zeit.vorTagen', { n: 3 }), t('heute.titel')]).toEqual(['1 day ago', '3 days ago', 'Today'])
    expect(vorTagen(new Date(2026, 11, 23), new Date(2026, 11, 24))).toBe('yesterday')
  })

  it('schreibt Datum in der Sprache der App und nach dem Land des Macs', () => {
    const f = datumsformat({ weekday: 'long', day: '2-digit', month: '2-digit' })
    const tag = new Date(2026, 11, 23)
    expect(f.format(tag)).toBe('Mittwoch, 23.12.')
    setzeSprache('en', 'US')
    expect(f.format(tag)).toBe('Wednesday, 12/23')
    setzeSprache('en', 'DE')
    expect(f.format(tag)).toMatch(/^Wednesday,? 23[/.]12/)
  })

  it('nimmt die erste Sprache des Macs, die es gibt, sonst Englisch', () => {
    expect([spracheDesMacs(['de-AT', 'en-US']), spracheDesMacs(['xx-XX', 'de-DE']), spracheDesMacs(['xx']), spracheDesMacs([])]).toEqual(['de', 'de', 'en', 'en'])
    setzeSprache('../../x')
    expect(sprache()).toBe('en')
  })

  it('gilt auch für Meldungen aus dem gemeinsamen Code und dem Hauptprozess', () => {
    const satz = (): string[] => {
      let fehler = ''
      try { liesVorlage('', 'x') } catch (e) { fehler = (e as Error).message }
      return [eintragName('dump'), eintragName('heute'), beschreibe('Read', { file_path: '/a/b.ts' }, '/a'), fehler, /echo '(.*)'/.exec(claudeSkript('/a'))![1]!]
    }
    expect(satz()).toEqual(['Brain Dump', 'Heute', 'Liest b.ts', 'Die Überschrift fehlt.', 'Claude Code wurde nicht gefunden.'])
    setzeSprache('en')
    expect(satz()).toEqual(['Brain Dump', 'Today', 'Reading b.ts', 'The heading is missing.', 'Claude Code was not found.'])
  })

  it('zeigt den Reiter Ausbildung und die Prüfung nur auf Deutsch', () => {
    const plan = new Map([['03 Bereiche/Ausbildung/Wochen/Woche 01.md', '---\ntags: [wochenplan]\nwoche: 1\nzeitraum: 04.01.2027 bis 08.01.2027\n---\n']])
    const stand = (): unknown[] => [moeglicheReiter(() => true).includes('plugin:ausbildung'), vaultTermine(plan).length]
    setzePluginstaende({ ausbildung: { werte: { pruefung: '2027-03-17' } } })
    expect(stand()).toEqual([true, 2])
    setzeSprache('en')
    expect(stand()).toEqual([false, 0])
    setzePluginstaende({})
  })
})
