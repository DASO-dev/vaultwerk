import { describe, expect, it } from 'vitest'
import { liesAufgaben, setzeHaken, textzeilen } from '../src/shared/aufgaben'
import '../src/plugins'
import { naechsterAuftrag } from '../src/plugins/ausbildung/auftrag'
import { baueHeute, brauchtHeute, ergaenzeLink, liesNotiz, neueTagesnotiz } from '../src/shared/heute'
import { setzePluginstaende } from '../src/shared/plugins'

const kopf = (zeilen: string): string => `---\n${zeilen}\n---\n`
const TA =
  kopf('titel: "Montag, Start"\nwoche: 1\ntag: Montag\ndatum: 2027-01-04\ntyp: tagesauftrag') +
  `## Ablauf

Hake jeden Block ab.

| Zeit | Dauer | Was ist zu tun? | Unterlage | Erledigt |
|---|---|---|---|---|
| 07:00\u201107:30 | 30\u00a0min | Wochenstart | [[Plan\\|Wochenplan]] | ☐ |
| 07:30-08:30 | 60\u00a0min | Test schreiben | - | ☑ |
| 09:00\u201109:15 | 15\u00a0min | **Pause** | - | - |

## Selbstcheck
- [ ] Ich kann das
`
const PRUEFUNG =
  kopf('titel: "Mittwoch, Prüfung"\ntag: Mittwoch\ndatum: 2027-03-17\ntyp: tagesauftrag') +
  '## Ablauf\n| Wann | Was ist zu tun? | Erledigt |\n|---|---|---|\n| Morgens | Losfahren | ☐ |\n'
const woche = (nr: number, zeitraum: string): string =>
  kopf(`tags: [ausbildung, wochenplan]\nwoche: ${nr}\nzeitraum: ${zeitraum}`) +
  `## Vorbereitung für den Ausbilder\n- [ ] Vorbereiten ${nr}\n## Sonst\n- [ ] Nie zeigen\n`
const tag = (offen: string): string => `# Tag\n## Was passiert ist\n- [ ] Zählt nicht\n## Offen\n${offen}\n`

const W = '03 Bereiche/Ausbildung/Arbeitsblätter/Wochen'
const vault = new Map([
  [`${W}/Woche 01/TA 01.1.md`, TA],
  [`${W}/Woche 11/TA 11.3.md`, PRUEFUNG],
  [`${W}/Woche 01/Woche 01.md`, woche(1, '04.01.2027 bis 08.01.2027')],
  [`${W}/Woche 04/Woche 04.md`, woche(4, '25.01.2027 bis 29.01.2027')],
  [`${W}/Woche 05/Woche 05.md`, woche(5, '01.02.2027 bis 05.02.2027')],
  ['05 Daily Notes/2026-12-23.md', tag('- [ ] Erstes\n- [ ] **Hier weitermachen:** Woche 4\n  1. Start: Montag\n- [x] Fertig')],
  ['05 Daily Notes/2026-12-16.md', tag('- [ ] Sieben Tage alt')],
  ['05 Daily Notes/2026-12-15.md', tag('- [ ] Acht Tage alt')],
  ['02 Projekte/App.md', kopf('status: aktiv') + '## Nächste Schritte\n- [ ] Testen\n### Später\n- [ ] Push\n## Sicherheit\n- [ ] Audit\n'],
  ['02 Projekte/Leer.md', kopf('status: aktiv') + '## Nächste Schritte\n- [ ] [Wird vom Nutzer gefüllt]\n'],
  ['02 Projekte/Alt.md', kopf('status: pausiert') + '## Nächste Schritte\n- [ ] Ruht\n'],
  ['02 Projekte/Bau.md', '## Roadmap\n### Etappe 1: Eins\n- [x] a\n### Etappe 2: Zwei\n- [ ] b\n### Etappe 3: Drei\n- [ ] c\n'],
  ['01 Inbox/Idee.md', '- [ ] Idee prüfen\n```\n- [ ] im Code\n```\n']
])
const auftrag = (heute: string) => naechsterAuftrag([...vault].map(([p, t]) => liesNotiz(p, t)), heute)
const texte = (g: { aufgaben: { text: string }[] }[]): string[] => g.flatMap((x) => x.aufgaben.map((a) => a.text))

describe('Startseite', () => {
  it('sammelt nur die vereinbarten Aufgaben', () => {
    const h = baueHeute(vault, '2026-12-23')
    expect(h.gruppen.map((g) => g.name)).toEqual([
      'Tagesnotiz vom 23.12.',
      'Tagesnotiz vom 16.12.',
      'Vorbereitung Woche 1',
      'Inbox: Idee'
    ])
    expect(texte(h.gruppen)).toEqual([
      'Erstes', '**Hier weitermachen:** Woche 4', 'Fertig', 'Sieben Tage alt', 'Vorbereiten 1', 'Idee prüfen'
    ])
    expect(texte(h.aeltere)).toEqual(['Acht Tage alt'])
  })

  it('zeigt laufende und nächste vorhandene Woche', () => {
    const wochen = (heute: string): string[] =>
      baueHeute(vault, heute).gruppen.map((g) => g.name).filter((n) => n.startsWith('Vorbereitung'))
    expect(wochen('2027-01-04')).toEqual(['Vorbereitung Woche 1', 'Vorbereitung Woche 4'])
    expect(wochen('2027-01-09')).toEqual(['Vorbereitung Woche 4'])
    expect(wochen('2027-01-29')).toEqual(['Vorbereitung Woche 4', 'Vorbereitung Woche 5'])
    expect(wochen('2027-03-01')).toEqual([])
  })

  it('findet "weitermachen", auch wenn heute schon eine leere Notiz angelegt ist', () => {
    const mitHeute = new Map(vault).set('05 Daily Notes/2026-12-24.md', neueTagesnotiz('2026-12-24'))
    for (const [v, t] of [[vault, '2026-12-23'], [mitHeute, '2026-12-24']] as const) {
      expect(baueHeute(v, t).weitermachen).toMatchObject({ text: '**Hier weitermachen:** Woche 4', zusatz: ['1. Start: Montag'] })
    }
    expect(baueHeute(vault, '2026-12-16').weitermachen?.text).toBe('Sieben Tage alt')
    expect(baueHeute(new Map(), '2026-12-16')).toEqual({ weitermachen: null, ueberfaellig: [], gruppen: [], aeltere: [] })
  })

  it('liest den heutigen oder nächsten Tagesauftrag', () => {
    const a = auftrag('2026-12-23')!
    expect(a).toMatchObject({ titel: 'Start', woche: 'Woche 1', datum: '2027-01-04' })
    expect(a.ablauf.map((b) => [b.von, b.bis, b.text, b.pause, b.haken?.erledigt])).toEqual([
      ['07:00', '07:30', 'Wochenstart', false, false],
      ['07:30', '08:30', 'Test schreiben', false, true],
      ['09:00', '09:15', '**Pause**', true, undefined]
    ])
    const p = auftrag('2027-01-05')!
    expect(p.ablauf).toMatchObject([{ von: '', wann: 'Morgens', text: 'Losfahren', haken: { erledigt: false } }])
    expect(auftrag('2027-03-18')).toBeNull()
  })

  it('liest nur die nötigen Notizen', () => {
    expect([...vault.keys()].every(brauchtHeute)).toBe(true)
    for (const p of ['2026-12-23.md', '03 Bereiche/Ausbildung/Vorlagen/V.md', '02 Projekte/A/Notiz.md', '05 Daily Notes/Plan.md'])
      expect(brauchtHeute(p)).toBe(false)
    expect(brauchtHeute('02 Projekte/A/A.md')).toBe(true)
  })
})

it('kommt ohne das Plugin Ausbildung aus', () => {
  setzePluginstaende({ ausbildung: { an: false } })
  try {
    expect(baueHeute(vault, '2027-01-04').gruppen.map((g) => g.name)).toEqual(['Tagesnotiz vom 23.12.', 'Inbox: Idee'].slice(1))
    expect(brauchtHeute(`${W}/Woche 01/TA 01.1.md`)).toBe(false)
  } finally {
    setzePluginstaende({})
  }
})

describe('Aufgaben in fremden Tagesnotizen', () => {
  const heute = (text: string) => baueHeute(new Map([['05 Daily Notes/2026-12-23.md', text]]), '2026-12-23')
  const namen = (text: string): string[] => heute(text).gruppen.flatMap((g) => g.aufgaben.map((a) => a.text))

  it('findet sie auch ohne die Überschrift „Offen“', () => {
    expect(namen('# Tag\n- met Ana\n- [ ] buy gifts\n\n## Errands\n- [ ] post office\n')).toEqual(['buy gifts', 'post office'])
    expect(heute('- [ ] buy gifts\n').weitermachen?.text).toBe('buy gifts')
  })

  it('verliert nichts, wenn „Offen“ später dazukommt, und zeigt das zuerst', () => {
    expect(namen('- [ ] lose\n## Offen\n- [ ] wichtig\n### Einkauf\n- [ ] Milch\n')).toEqual(['wichtig', 'Milch', 'lose'])
  })

  it('lässt Rückblick und Termine weg', () => {
    expect(namen('## What happened\n- [ ] nein\n## Entscheidungen\n- [ ] nein\n## Termine\n- [ ] 2026-12-24 Arzt\n')).toEqual([])
  })
})

describe('Link auf das Tagebuch', () => {
  const link = '[[02 Projekte/A/Tagebuch/2026-12-23 A.md|Tagebuch A]]'
  it('kommt ans Ende der Verknüpfungen und ändert sonst nichts', () => {
    expect(ergaenzeLink('# T\n\n## Verknüpfungen\n- [[X]]\n\n## Danach\n- y\n', link)).toBe(
      `# T\n\n## Verknüpfungen\n- [[X]]\n- ${link}\n\n## Danach\n- y\n`
    )
    expect(ergaenzeLink('## Verknüpfungen\n- [[X]]', link)).toBe(`## Verknüpfungen\n- [[X]]\n- ${link}\n`)
    expect(ergaenzeLink('## Verknüpfungen\n', link)).toBe(`## Verknüpfungen\n- ${link}\n`)
  })

  it('legt den Abschnitt an, wenn er fehlt, auch wenn er nur in einem Codeblock steht', () => {
    expect(ergaenzeLink('# T\n- a', link)).toBe(`# T\n- a\n\n## Verknüpfungen\n- ${link}\n`)
    const code = '```\n## Verknüpfungen\n```\n'
    expect(ergaenzeLink(code, link)).toBe(`${code}\n## Verknüpfungen\n- ${link}\n`)
  })

  it('trägt nichts doppelt ein, ähnliche Namen zählen nicht', () => {
    const einmal = neueTagesnotiz('2026-12-23', [link])
    expect(einmal.endsWith(`## Offen\n- [ ] \n\n## Verknüpfungen\n- ${link}\n`)).toBe(true)
    expect(ergaenzeLink(einmal, link)).toBe(einmal)
    expect(ergaenzeLink('[[02 Projekte/A/Tagebuch/2026-12-23 A.md]]', link)).toBe('[[02 Projekte/A/Tagebuch/2026-12-23 A.md]]')
    expect(ergaenzeLink('[[02 Projekte/A/Tagebuch/2026-12-23 A.md.x]]', link)).toContain(link)
  })
})

describe('Kästchen aus Obsidian', () => {
  const text = '- [ ] offen\n- [/] halb\n- [-] weg\n- [x] fertig\n- [!] wichtig\n- [>] verschoben\n'

  it('kennt angefangen und abgebrochen, alles andere bleibt Text', () => {
    expect(liesAufgaben('a.md', textzeilen(text)).map((a) => [a.text, a.erledigt])).toEqual([['offen', false], ['halb', false], ['weg', true], ['fertig', true]])
  })

  it('hakt Angefangenes ab und nimmt es wieder zurück', () => {
    const halb = liesAufgaben('a.md', textzeilen(text))[1]!
    const an = setzeHaken(text, halb, true)!
    expect(an).toBe(text.replace('[/]', '[x]'))
    expect(setzeHaken(an, halb, false)).toBe(text.replace('[/]', '[ ]'))
  })
})

describe('Haken setzen', () => {
  it('ändert genau ein Zeichen und lässt sich zurücknehmen', () => {
    const block = auftrag('2027-01-04')!.ablauf[0]!.haken!
    const an = setzeHaken(TA, block, true)!
    expect(an).toBe(TA.replace('Wochenplan]] | ☐', 'Wochenplan]] | ☑'))
    expect(setzeHaken(an, block, true)).toBe(an)
    expect(setzeHaken(an, block, false)).toBe(TA)

    const text = 'a\n  * [ ] Eins [ ] ☐\r\n1. [X] Zwei\nEnde'
    const [eins, zwei] = liesAufgaben('x', textzeilen(text.replace('\r', '')))
    expect(setzeHaken(text.replace('\r', ''), eins!, true)).toBe('a\n  * [x] Eins [ ] ☐\n1. [X] Zwei\nEnde')
    expect(setzeHaken(text.replace('\r', ''), zwei!, false)).toBe('a\n  * [ ] Eins [ ] ☐\n1. [ ] Zwei\nEnde')
  })

  it('findet verschobene Zeilen und rät nicht bei mehreren gleichen', () => {
    const [a] = liesAufgaben('x', ['- [ ] A'])
    expect(setzeHaken('neu\n- [ ] A', a!, true)).toBe('neu\n- [x] A')
    expect(setzeHaken('neu\n- [ ] A\n- [ ] A', a!, true)).toBeNull()
    expect(setzeHaken('- [ ] B', a!, true)).toBeNull()
  })
})
