import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import '../src/plugins'
import { setzePluginstaende } from '../src/shared/plugins'
import { ausKalender, liesFaelligkeit, liesTerminzeile, planeTermine, vaultTermine } from '../src/shared/termine'

const W = '03 Bereiche/Ausbildung/Arbeitsblätter/Wochen'
const vault = new Map([
  [`${W}/Woche 01/Woche 01.md`, '---\ntags: [ausbildung, wochenplan]\nwoche: 1\nzeitraum: 04.01.2027 bis 08.01.2027\n---\n'],
  ['02 Projekte/A/A.md', '---\nstatus: aktiv\n---\n## Eckdaten\n- Bis wann: 2027-01-09\n## Termine\n- 2027-01-05 14:30 bis 16:00 Abgabe\n- [x] 2027-01-05 Erledigt\n- irgendwann\n'],
  ['02 Projekte/B/B.md', '---\nstatus: aktiv\n---\n## Eckdaten\n- Bis wann: offen\n'],
  ['02 Projekte/C.md', '---\nstatus: pausiert\n---\n## Termine\n- 2027-01-05 Ruht\n'],
  ['02 Projekte/A/Tagebuch/2026-12-23 A.md', '## Termine\n- 06.01.2027 Anruf\n'],
  ['05 Daily Notes/2026-12-23.md', '## Termine\n- 2027-02-01, 9:00 Uhr: Zahnarzt\n## Offen\n- 2027-01-05 kein Termin\n'],
  ['01 Inbox/x.md', '## Termine\n- 2027-01-05 Inbox\n']
])

describe('Termine', () => {
  beforeAll(() => setzePluginstaende({ ausbildung: { werte: { pruefung: '2027-03-17' } } }))
  afterAll(() => setzePluginstaende({}))
  it('liest Datum und Uhrzeit in den üblichen Schreibweisen', () => {
    const l = (z: string) => {
      const t = liesTerminzeile(z)
      return t && [t.tag, t.von, t.bis, t.titel]
    }
    expect(l('- 2027-01-15 Abgabe')).toEqual(['2027-01-15', '', '', 'Abgabe'])
    expect(l('- [ ] 5.1.2027 9:05-10:00 Arzt')).toEqual(['2027-01-05', '09:05', '10:00', 'Arzt'])
    expect(l('* 2027-01-15')).toEqual(['2027-01-15', '', '', 'Termin'])
    expect(l('- 2027-01-15 2 Kisten holen')).toEqual(['2027-01-15', '', '', '2 Kisten holen'])
    for (const z of ['- 2027-02-31 gibt es nicht', '- Abgabe 2027-01-15', '2027-01-15 ohne Punkt', '- [x] 2027-01-15 fertig']) {
      expect(l(z), z).toBeNull()
    }
  })

  it('sammelt nur aus den vereinbarten Stellen', () => {
    expect(vaultTermine(vault).map((t) => [t.titel, t.tag, t.quelle])).toEqual([
      ['Prüfung Teil 1', '2027-03-17', 'Ausbildung'],
      ['Woche 1', '2027-01-04', 'Ausbildung'],
      ['Frist', '2027-01-09', 'A'],
      ['Abgabe', '2027-01-05', 'A'],
      ['Anruf', '2027-01-06', 'A'],
      ['Zahnarzt', '2027-02-01', 'Tagesnotiz']
    ])
  })

  it('zeigt sieben Tage, Laufendes bei heute und danach den nächsten', () => {
    const plan = (heute: string) => {
      const p = planeTermine(vaultTermine(vault), [], heute)
      return [p.tage.map((t) => `${t.tag}: ${t.termine.map((x) => x.titel).join(', ')}`), p.danach?.titel]
    }
    expect(plan('2027-01-05')).toEqual([['2027-01-05: Woche 1, Abgabe', '2027-01-06: Anruf', '2027-01-09: Frist'], 'Zahnarzt'])
    expect(plan('2026-12-23')).toEqual([[], 'Woche 1'])
    expect(plan('2027-02-02')).toEqual([[], 'Prüfung Teil 1'])
    expect(plan('2027-03-18')).toEqual([[], undefined])
  })

  it('mischt den Kalender dazu, ohne Doppeltes', () => {
    const s = (j: number, m: number, t: number, h = 0, min = 0): number => new Date(j, m - 1, t, h, min).getTime() / 1000
    const k = ausKalender([
      { titel: 'Nachtschicht', von: s(2027, 1, 4, 22), bis: s(2027, 1, 5, 6), ganztags: false, kalender: 'Arbeit' },
      { titel: 'abgabe', von: s(2027, 1, 5, 14), bis: s(2027, 1, 5, 15), ganztags: false, kalender: 'Arbeit' },
      { titel: 'Bis Mitternacht', von: s(2027, 1, 5, 20), bis: s(2027, 1, 6), ganztags: false, kalender: 'Privat' },
      { titel: 'Urlaub', von: s(2027, 1, 7), bis: s(2027, 1, 9) - 1, ganztags: true, kalender: 'Privat' },
      { titel: '', von: s(2027, 1, 7, 8), bis: s(2027, 1, 7, 8), ganztags: false, kalender: 'Privat' }
    ])
    expect(k.map((t) => [t.tag, t.bisTag, t.von, t.bis])).toEqual([
      ['2027-01-04', '2027-01-05', '22:00', '06:00'],
      ['2027-01-05', '2027-01-05', '14:00', '15:00'],
      ['2027-01-05', '2027-01-05', '20:00', '00:00'],
      ['2027-01-07', '2027-01-08', '', ''],
      ['2027-01-07', '2027-01-07', '08:00', '']
    ])
    const { tage } = planeTermine(vaultTermine(vault), k, '2027-01-05')
    expect(tage[0]!.termine.map((t) => t.titel)).toEqual(['Nachtschicht', 'Woche 1', 'Abgabe', 'Bis Mitternacht'])
    expect(tage.find((t) => t.tag === '2027-01-07')!.termine.map((t) => t.titel)).toEqual(['Urlaub', 'Ohne Titel'])
  })
})

describe('Fälligkeit aus Obsidian-Plugins', () => {
  const l = (z: string) => {
    const f = liesFaelligkeit(z)
    return f && [f.tag, f.titel]
  }

  it('liest die Schreibweisen von Tasks und Dataview und lässt die Zeichen weg', () => {
    expect(l('Angebot holen \u{1F4C5} 2026-12-28')).toEqual(['2026-12-28', 'Angebot holen'])
    expect(l('Miete \u23EB \u{1F501} every month \u23F3 2026-12-30 \u{1F4C5} 2027-01-01 #geld')).toEqual(['2027-01-01', 'Miete #geld'])
    expect(l('Pakete \u23F3 2026-12-30')).toEqual(['2026-12-30', 'Pakete'])
    expect(l('Rechnung [due:: 2027-01-20] [priority:: high]')).toEqual(['2027-01-20', 'Rechnung'])
    expect([l('ohne'), l('\u2705 2026-12-28 fertig'), l('\u{1F4C5} 2026-02-31'), l('Siehe [[Notiz]] am 2026-12-28')]).toEqual([null, null, null, null])
  })

  it('zeigt offene Aufgaben mit Fälligkeit einmal unter Termine', () => {
    const texte = new Map([
      ['02 Projekte/A.md', '## Nächste Schritte\n- [ ] Offen \u{1F4C5} 2027-01-05\n- [x] Fertig \u{1F4C5} 2027-01-05\n- [-] Weg \u{1F4C5} 2027-01-05\n## Termine\n- [ ] 2027-01-06 Doppelt \u{1F4C5} 2027-01-06\n'],
      ['04 Ressourcen/x.md', '- [ ] Nicht dabei \u{1F4C5} 2027-01-05\n']
    ])
    expect(vaultTermine(texte).map((t) => [t.tag, t.quelle])).toEqual([['2027-01-05', 'A'], ['2027-01-06', 'A']])
  })
})
