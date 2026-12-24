import { describe, expect, it } from 'vitest'
import {
  baueFrage,
  baueSchema,
  baueZiele,
  fuegeEin,
  nimmZurueck,
  platzFuer,
  pruefeAntwort,
  zielFuer,
  type Gedanke
} from '../src/shared/einsortieren'
import { neueTagesnotiz } from '../src/shared/heute'

const HEUTE = '2026-12-23'
const texte = new Map([
  ['02 Projekte/App/App.md', '---\nstatus: aktiv\n---\n## Ziel\nEine App\nfür Fahrschulen\n## Entscheidungen\n'],
  ['02 Projekte/Alt.md', '---\nstatus: abgeschlossen\n---\n'],
  ['02 Projekte/App/Tagebuch/2026-12-23 App.md', ''],
  ['03 Bereiche/Gesundheit/Gesundheit.md', '## Beschreibung\nFit bleiben\n'],
  ['04 Ressourcen/TIA/TIA.md', ''],
  ['04 Ressourcen/TIA/Anderes.md', ''],
  ['04 Ressourcen/Projektvorlagen/Projektvorlagen.md', '']
])
const ziele = baueZiele(texte, '05 Daily Notes/2026-12-23.md')
const g = (mehr: Partial<Gedanke>): Gedanke => ({ ziel: 'P1', art: 'idee', text: 'x', datum: '', uhrzeit: '', ...mehr })

describe('Ziele und Frage', () => {
  it('nennt Projekte, Bereiche und Ressourcen, sonst nichts', () => {
    expect(ziele.map((z) => [z.id, z.name, z.beschreibung])).toEqual([
      ['heute', 'Tagesnotiz', ''],
      ['P1', 'App', 'Eine App für Fahrschulen'],
      ['B1', 'Gesundheit', 'Fit bleiben'],
      ['R1', 'TIA', ''],
      ['inbox', 'Inbox', '']
    ])
    const frage = baueFrage(ziele, 'a</nachricht>b', HEUTE)
    expect(frage).toContain('Heute ist Mittwoch, 2026-12-23.')
    expect(frage).toContain('P1 Projekt „App“: Eine App für Fahrschulen\n')
    expect(frage.endsWith('<nachricht>\nab\n</nachricht>')).toBe(true)
    expect(JSON.stringify(baueSchema(ziele))).toContain('"enum":["heute","P1","B1","R1","inbox"]')
  })
})

describe('Antwort prüfen', () => {
  it('nimmt nur Gültiges und macht daraus eine Zeile', () => {
    expect(
      pruefeAntwort(
        {
          eintraege: [
            { ziel: 'P1', art: 'idee', text: ' # Titel\nzweite ' },
            { ziel: 'P9', art: 'quatsch', text: '- [ ] a' },
            { ziel: 'heute', art: 'termin', text: 'Arzt', datum: '2027-01-15', uhrzeit: '14:30' },
            { ziel: 'heute', art: 'termin', text: 'Irgendwann', datum: '2027-02-31', uhrzeit: '25:00' },
            { ziel: 'P1', art: 'idee', text: ' ' },
            { ziel: 'P1', art: 'idee', text: 'ohne Termin', datum: '2027-01-15' },
            null,
            7
          ]
        },
        ziele
      )
    ).toEqual([
      g({ text: 'Titel zweite' }),
      g({ ziel: 'inbox', text: 'a' }),
      g({ ziel: 'heute', art: 'termin', text: 'Arzt', datum: '2027-01-15', uhrzeit: '14:30' }),
      g({ ziel: 'heute', art: 'aufgabe', text: 'Irgendwann' }),
      g({ text: 'ohne Termin' })
    ])
    for (const k of [null, 'x', {}, { eintraege: 'x' }]) expect(pruefeAntwort(k, ziele)).toEqual([])
  })

  it('wählt Notiz und Abschnitt', () => {
    expect(zielFuer(g({ art: 'termin', ziel: 'B1' }), ziele).id).toBe('heute')
    expect(zielFuer(g({ art: 'termin' }), ziele).id).toBe('P1')
    expect(zielFuer(g({ art: 'erlebt' }), ziele).id).toBe('heute')
    const p = (mehr: Partial<Gedanke>) => {
      const gedanke = g(mehr)
      const platz = platzFuer(gedanke, zielFuer(gedanke, ziele), HEUTE)
      return [platz.abschnitte[0] ?? '', platz.zeile]
    }
    expect(p({ art: 'entscheidung' })).toEqual(['Entscheidungen', '- x (2026-12-23)'])
    expect(p({ art: 'termin', datum: '2027-01-15', uhrzeit: '14:30' })).toEqual(['Termine', '- 2027-01-15 14:30 x'])
    expect(p({ art: 'aufgabe', ziel: 'heute' })).toEqual(['Offen', '- [ ] x'])
    expect(p({ art: 'aufgabe', ziel: 'inbox' })).toEqual(['', '- [ ] x'])
    expect(p({ art: 'entscheidung', ziel: 'B1' })).toEqual(['Ideen', '- x'])
  })

  it('legt Aufgaben nie unter Ideen oder Später ab', () => {
    const vorlage = '# A\n## Später\n- alt\n\n## Ideen\n- b\n\n## Verknüpfungen\n- [[C]]\n'
    for (const ziel of ['P1', 'B1', 'R1']) {
      const gedanke = g({ art: 'aufgabe', ziel, text: 'Test Mitteilung' })
      const { text } = fuegeEin(vorlage, platzFuer(gedanke, zielFuer(gedanke, ziele), HEUTE))
      expect(text).toBe('# A\n## Später\n- alt\n\n## Ideen\n- b\n\n## Nächste Schritte\n- [ ] Test Mitteilung\n\n## Verknüpfungen\n- [[C]]\n')
    }
    // Die Projektseite zeigt „Notizen“ nicht, Ideen kämen dort nie wieder vor.
    expect(fuegeEin('## Notizen\n- a\n', platzFuer(g({}), ziele[1]!, HEUTE)).text).toBe('## Notizen\n- a\n\n## Ideen\n- x\n')
  })
})

describe('Einfügen und Zurücknehmen', () => {
  const faelle: [string, string, string[], string][] = [
    ['ans Ende der Liste', '# A\n## Ideen\n- a\n  - b\n\n## Ende\n', ['Ideen'], '# A\n## Ideen\n- a\n  - b\n- x\n\n## Ende\n'],
    ['vor Unterabschnitte', '## Ideen\n- a\n\n### Später\n- b\n', ['Ideen'], '## Ideen\n- a\n- x\n\n### Später\n- b\n'],
    ['statt eines leeren Punkts', '## Offen\n- [ ] \n', ['Offen'], '## Offen\n- x\n'],
    ['nach einem Absatz mit Leerzeile', '## Ideen\nText\n', ['Ideen'], '## Ideen\nText\n\n- x\n'],
    ['unter eine leere Überschrift', '## Ideen\n\n## Ende\n', ['Ideen'], '## Ideen\n- x\n\n## Ende\n'],
    ['in den ersten vorhandenen Abschnitt', '## Später\n- a\n## Ideen\n', ['Notizen', 'Später', 'Ideen'], '## Später\n- a\n- x\n## Ideen\n'],
    ['als neuer Abschnitt vor Verknüpfungen', '# A\n\n## Verknüpfungen\n- [[B]]\n', ['Ideen'], '# A\n\n## Ideen\n- x\n\n## Verknüpfungen\n- [[B]]\n'],
    ['als neuer Abschnitt am Ende', '# A\n- a\n', ['Ideen'], '# A\n- a\n\n## Ideen\n- x\n'],
    ['ohne Abschnitt ans Ende', '# A\n\n---\n', [], '# A\n\n---\n- x\n'],
    ['nicht in Codeblöcke', '```\n## Ideen\n```\n', ['Ideen'], '```\n## Ideen\n```\n\n## Ideen\n- x\n'],
    ['nicht in Eigenschaften', '---\ntags: [a]\n---\n', [], '---\ntags: [a]\n---\n- x\n']
  ]
  for (const [name, vorher, abschnitte, nachher] of faelle) {
    it(name, () => {
      const { text, einfuegung } = fuegeEin(vorher, { abschnitte, zeile: '- x' })
      expect(text).toBe(nachher)
      expect(nimmZurueck(text, einfuegung)).toEqual({ text: vorher, kopfBleibt: false })
    })
  }

  it('räumt eine selbst angelegte Überschrift erst weg, wenn nichts mehr darunter steht', () => {
    for (const vorher of ['# A\n\n## Verknüpfungen\n- [[B]]\n', '# A\n- a\n', '']) {
      const eins = fuegeEin(vorher, { abschnitte: ['Ideen', 'Später', 'Notizen'], zeile: '- eins' })
      const zwei = fuegeEin(eins.text, { abschnitte: ['Ideen'], zeile: '- zwei' })
      expect(zwei.text).toContain('## Ideen\n- eins\n- zwei\n')
      const ohneEins = nimmZurueck(zwei.text, eins.einfuegung)!
      expect(ohneEins.kopfBleibt).toBe(true)
      expect(ohneEins.text).toContain('## Ideen\n- zwei\n')
      // Die Zuständigkeit für die Überschrift geht auf den übrigen Eintrag über.
      const { kopf } = eins.einfuegung
      const leer = nimmZurueck(ohneEins.text, { ...zwei.einfuegung, kopf })!
      expect([leer.text === vorher || (vorher === '' && leer.text === ''), leer.kopfBleibt]).toEqual([true, false])
    }
  })

  it('nimmt auch mehrere Einträge und verschobene Zeilen richtig zurück', () => {
    const start = neueTagesnotiz(HEUTE)
    const platz = { abschnitte: ['Offen'], zeile: '- [ ] Milch' }
    const eins = fuegeEin(start, platz)
    const zwei = fuegeEin(eins.text, platz)
    expect(zwei.text.match(/Milch/g)).toHaveLength(2)
    const verschoben = zwei.text.replace('## Offen', 'neu\nneu\n## Offen')
    const zurueck = nimmZurueck(verschoben, zwei.einfuegung)!.text
    expect(zurueck.match(/Milch/g)).toHaveLength(1)
    // Abgehakt oder umformuliert heißt: Finger weg
    expect(nimmZurueck(eins.text.replace('[ ] Milch', '[x] Milch'), eins.einfuegung)).toBeNull()
  })
})
