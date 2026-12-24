import { describe, expect, it } from 'vitest'
import {
  baueAusbildung,
  brauchtAusbildung,
  passendeWoche,
  setzeKonfidenz,
  setzeTabellenwert,
  verlinkeBlaetter
} from '../src/plugins/ausbildung/daten'

const A = '03 Bereiche/Ausbildung/Arbeitsblätter'
const plan = (nr: number, zeitraum: string, lernstand: string): string => `---
tags: [ausbildung, wochenplan]
titel: Woche ${nr}, Thema ${nr}
woche: ${nr}
zeitraum: ${zeitraum}
---
## Wochenübersicht

| Tag | Schwerpunkt | Arbeitsblätter | Praxis |
|---|---|---|---|
| Mo 25.01. | [[TA 04.1 Montag\\|Sicherheit]] | AB 13.01, AB 99.99 | |

## Vorbereitung für den Ausbilder
- [ ] Zeit einplanen: Mo
- [x] Drucken

## Lernstand am Ende der Woche

| Blatt | Konfidenz (1 bis 3) | Bemerkung |
|---|---|---|
${lernstand}

Danach
`
const blatt = (ar: number, woche: string, konfidenz = '', teil = 'Teil 1'): string =>
  `---\nar_nr: ${ar}\nwoche:${woche && ' ' + woche}\npruefungsteil: ${teil}\nkonfidenz:${konfidenz && ' ' + konfidenz}\ndate: x\n---\nText\n`

const W4 = `${A}/Wochen/Woche 04 X/Woche 04 X.md`
const bau = (lernstand4: string, konfidenz: Record<string, string> = {}): ReturnType<typeof baueAusbildung> =>
  baueAusbildung(
    new Map([
      [`${A}/Wochen/Woche 01 X/Woche 01 X.md`, plan(1, '04.01.2027 bis 08.01.2027', '| Diagnosetest (Punkte von 82) | 61 |  |\n| Pläne lesen | 2 | zäh |')],
      [W4, plan(4, '25.01.2027 bis 29.01.2027', lernstand4)],
      [`${A}/Elektro/AR 13 Messen/AB 13.01 Ohm.md`, blatt(13, '4', konfidenz['13.01'])],
      [`${A}/Elektro/AR 13 Messen/AB 13.02 Reihe.md`, blatt(13, '4', konfidenz['13.02'])],
      [`${A}/Elektro/AR 20 Schutz/AB 20.01 Gefahren.md`, blatt(20, '4', konfidenz['20.01'])],
      [`${A}/Elektro/AR 20 Schutz/AB 20.09 Wochentest.md`, blatt(20, '4', konfidenz['20.09'])],
      [`${A}/Elektro/AR 16 SPS/AB 16.01 SPS.md`, blatt(16, '', '', 'Teil 2')]
    ])
  )
const TABELLE = '| AB 13.01 Anderer Name |  |  |\n| AB 20.01 Gefahren |  |  |\n| AB 20.09 Wochentest (Punkte) |  |  |'

describe('Ausbildung lesen', () => {
  const d = bau(TABELLE)

  it('baut Wochen, Tage und Zeitstrahl mit Mechanik-Wochen', () => {
    expect(d.wochen.map((w) => [w.nr, w.titel, w.von, w.bis])).toEqual([
      [1, 'Thema 1', '2027-01-04', '2027-01-08'],
      [4, 'Thema 4', '2027-01-25', '2027-01-29']
    ])
    expect(d.zeitstrahl.map((z) => [z.von, z.bis, z.datum, !!z.woche])).toEqual([
      [1, 1, '2027-01-04', true],
      [2, 3, '2027-01-11', false],
      [4, 4, '2027-01-25', true]
    ])
    const [tag] = d.wochen[1]!.tage
    expect(tag).toMatchObject({ name: 'Mo 25.01.', datum: '2027-01-25', schwerpunkt: '[[TA 04.1 Montag|Sicherheit]]' })
    expect(tag!.zellen).toEqual([
      { titel: 'Arbeitsblätter', text: `[[${A}/Elektro/AR 13 Messen/AB 13.01 Ohm.md|AB 13.01]], AB 99.99` }
    ])
    expect(d.wochen[1]!.vorbereitung.map((a) => [a.text, a.erledigt])).toEqual([
      ['Zeit einplanen: Mo', false],
      ['Drucken', true]
    ])
  })

  it('ordnet Blätter über die Nummer zu und ergänzt, was in der Tabelle fehlt', () => {
    expect(d.wochen[1]!.bewertungen.map((b) => [b.name, b.art, !!b.tabelle, !!b.blatt])).toEqual([
      ['AB 13.01 Anderer Name', 'konfidenz', true, true],
      ['AB 20.01 Gefahren', 'konfidenz', true, true],
      ['AB 20.09 Wochentest (Punkte)', 'punkte', true, true],
      ['AB 13.02 Reihe', 'konfidenz', false, true]
    ])
  })

  it('trennt Teil 2, Punkte und Themen ohne Blatt', () => {
    expect(d.themen.map((t) => [t.name, t.blaetter.length, t.offen, t.stufe])).toEqual([
      ['AR 13 Messen', 2, 2, null],
      ['AR 20 Schutz', 1, 1, null]
    ])
    expect(d.teil2.map((t) => t.name)).toEqual(['AR 16 SPS'])
    expect(d.weitere).toMatchObject([{ name: 'Pläne lesen', stufe: 2, bemerkung: 'zäh' }])
    expect(d.punkte.map((p) => [p.name, p.wert, p.stufe])).toEqual([
      ['Diagnosetest (Punkte von 82)', '61', null],
      ['AB 20.09 Wochentest (Punkte)', '', null]
    ])
  })

  it('nimmt bei Abweichung den unsichereren Wert und sortiert Lücken zuerst', () => {
    const x = bau(TABELLE.replace('Name |  |', 'Name | 1 |').replace('Gefahren |  |', 'Gefahren | 1 |'), { '13.01': '3', '20.09': '3' })
    expect(x.themen.map((t) => [t.ar, t.stufe, t.offen])).toEqual([[13, 3, 1], [20, 1, 0]])
    expect(x.themen[0]!.blaetter[0]).toMatchObject({ stufe: 3, abweichung: true })
    expect(x.themen[1]!.blaetter[0]).toMatchObject({ stufe: 1, abweichung: false })
    const y = bau(TABELLE.replace('Gefahren |  |', 'Gefahren | 2 |'), { '13.01': '1', '13.02': '1' })
    expect(y.themen.map((t) => t.ar)).toEqual([20, 13])
    expect(bau(TABELLE.replace('Name |  |', 'Name | geht so |')).themen[0]!.blaetter[0]).toMatchObject({ stufe: null, wert: 'geht so' })
  })

  it('wählt die passende Woche', () => {
    const nr = (heute: string): number | undefined => passendeWoche(d.wochen, heute)?.nr
    expect(['2026-12-23', '2027-01-08', '2027-01-09', '2027-01-26', '2027-03-01'].map(nr)).toEqual([1, 1, 4, 4, 4])
    expect(passendeWoche([], '2027-01-01')).toBeUndefined()
  })

  it('liest nur Wochen und Elektro-Blätter', () => {
    expect(brauchtAusbildung(W4)).toBe(true)
    expect(brauchtAusbildung(W4.normalize('NFD'))).toBe(true)
    expect(brauchtAusbildung(`${A}/Lösungen/AB 13.01 Lösung.md`)).toBe(false)
  })
})

describe('Lernstand eintragen', () => {
  const text = plan(4, '25.01.2027 bis 29.01.2027', '| AB 1 a \\| b |  | bleibt |\n| Doppelt |  |  |\n| Doppelt |  |  |')

  it('ändert nur die eine Zelle und lässt sich genau zurücknehmen', () => {
    const neu = setzeTabellenwert(text, 'AB 1 a | b', '2')!
    expect(neu).toBe(text.replace('b |  | bleibt', 'b | 2 | bleibt'))
    expect(setzeTabellenwert(neu, 'AB 1 a | b', '3')).toBe(text.replace('b |  | bleibt', 'b | 3 | bleibt'))
    expect(setzeTabellenwert(neu, 'AB 1 a | b', '')).toBe(text)
    expect(setzeTabellenwert(text, 'AB 1 a | b', '')).toBe(text)
  })

  it('rät nicht', () => {
    expect(setzeTabellenwert(text, 'Doppelt', '1')).toBeNull()
    expect(setzeTabellenwert(text, 'Fehlt', '1')).toBeNull()
    expect(setzeTabellenwert(text, 'AB 1 a | b', '1 | 2')).toBeNull()
    expect(setzeTabellenwert('ohne Tabelle', 'x', '1')).toBeNull()
  })

  it('trägt konfidenz ins Blatt ein', () => {
    const leer = blatt(13, '4')
    const neu = setzeKonfidenz(leer, '2')!
    expect(neu).toBe(leer.replace('konfidenz:', 'konfidenz: 2'))
    expect(setzeKonfidenz(neu, '2')).toBe(neu)
    expect(setzeKonfidenz(neu, '')).toBe(leer)
    expect(setzeKonfidenz('---\na: 1\n---\n', '2')).toBeNull()
  })

  it('verlinkt nur bekannte Blätter und keine vorhandenen Links', () => {
    const karte = new Map([['13.01', 'p.md']])
    expect(verlinkeBlaetter('AB 13.01, [[AB 13.01 Ohm]], AB 13.02', karte)).toBe('[[p.md|AB 13.01]], [[AB 13.01 Ohm]], AB 13.02')
  })
})
