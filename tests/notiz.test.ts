import { describe, expect, it } from 'vitest'
import { baueAufloeser, zerlegeWikilink } from '../src/shared/links'
import { kleinsteAenderung, liesKopf, setzeEigenschaft, zerlegeTabellenzeile } from '../src/shared/markdown'
import { dateiart } from '../src/shared/pfad'
import type { Eintrag } from '../src/shared/schnittstelle'
import { baueBaum } from '../src/renderer/src/zustand/baum'
import { aktiverTab, leer, ortVon, tabSchritt, type TabAktion } from '../src/renderer/src/zustand/tabs'

const eintrag = (pfad: string, ordner = false): Eintrag => ({
  pfad,
  art: ordner ? 'ordner' : dateiart(pfad),
  geaendert: 0,
  groesse: 0
})

describe('Wikilinks', () => {
  it('zerlegt Ziel, Abschnitt und Text, auch mit \\| aus Tabellen', () => {
    expect(zerlegeWikilink('Ziel#Teil|Text')).toEqual({ ziel: 'Ziel', abschnitt: 'Teil', text: 'Text' })
    expect(zerlegeWikilink('TA 01.1 Montag\\|Start')).toEqual({ ziel: 'TA 01.1 Montag', abschnitt: '', text: 'Start' })
    expect(zerlegeWikilink('#Teil')).toEqual({ ziel: '', abschnitt: 'Teil', text: '#Teil' })
  })

  const loese = baueAufloeser(
    ['A/Ausbildung.md', 'B/Ausbildung.md', 'B/AB 13.01 Übung.md', 'B/Plan.pdf', 'Wurzel.md'].map((p) => eintrag(p))
  )
  it('findet Namen mit Punkt, Umlaut in beiden Schreibweisen, Pfad und Anhang', () => {
    const erwartet = { art: 'gefunden', pfad: 'B/AB 13.01 Übung.md' }
    expect(loese('AB 13.01 Übung')).toEqual(erwartet)
    expect(loese('ab 13.01 übung'.normalize('NFD'))).toEqual(erwartet)
    expect(loese('A/Ausbildung.md')).toEqual({ art: 'gefunden', pfad: 'A/Ausbildung.md' })
    expect(loese('A/Ausbildung')).toEqual({ art: 'gefunden', pfad: 'A/Ausbildung.md' })
    expect(loese('Plan.pdf')).toEqual({ art: 'gefunden', pfad: 'B/Plan.pdf' })
    expect(loese('Wurzel')).toEqual({ art: 'gefunden', pfad: 'Wurzel.md' })
  })
  it('rät nicht bei gleichen Namen', () => {
    expect(loese('Ausbildung')).toEqual({ art: 'mehrdeutig', pfade: ['A/Ausbildung.md', 'B/Ausbildung.md'] })
    expect(loese('Gibt es nicht')).toEqual({ art: 'fehlt' })
  })
})

describe('Markdown', () => {
  it('liest Eigenschaften', () => {
    const text = '---\ntags: [a, "b c"]\nzeitraum: 04.01.2027 bis 08.01.2027\nkonfidenz:\ntitel: "Montag: Start"\nliste:\n  - x\n  - y\n---\n# Titel'
    const kopf = liesKopf(text)
    expect(text.slice(kopf.ende)).toBe('# Titel')
    expect(kopf.eigenschaften.map(({ name, wert }) => ({ name, wert }))).toEqual([
      { name: 'tags', wert: ['a', 'b c'] },
      { name: 'zeitraum', wert: '04.01.2027 bis 08.01.2027' },
      { name: 'konfidenz', wert: '' },
      { name: 'titel', wert: 'Montag: Start' },
      { name: 'liste', wert: ['x', 'y'] }
    ])
  })
  it('kommt mit leeren und offenen Köpfen klar', () => {
    expect(liesKopf('')).toEqual({ ende: 0, eigenschaften: [] })
    expect(liesKopf('---\n---\nText\n---\n').ende).toBe(8)
    expect(liesKopf('---\ntags: x\nkein Ende').ende).toBe(0)
    expect(liesKopf('Text\n---\na: b\n---').ende).toBe(0)
  })
  it('teilt Tabellenzeilen', () => {
    expect(zerlegeTabellenzeile('| Mo | [[TA\\|Start]] |  |')).toEqual(['Mo', '[[TA|Start]]', ''])
  })
  it('findet die kleinste Änderung', () => {
    for (const [alt, neu] of [['abc', 'abxc'], ['aaa', 'aa'], ['', 'x'], ['x', ''], ['abc', 'xyz'], ['aba', 'ababa']] as const) {
      const a = kleinsteAenderung(alt, neu)!
      expect(alt.slice(0, a.from) + a.insert + alt.slice(a.to)).toBe(neu)
    }
    expect(kleinsteAenderung('a - b', 'a x b')).toEqual({ from: 2, to: 3, insert: 'x' })
    expect(kleinsteAenderung('a', 'a')).toBeNull()
  })
})

describe('Eigenschaft ändern', () => {
  const text = `---
tags: [a, "b c"]
konfidenz:
titel: "Montag: Start"
kurz: 'x'
woche:   4
liste:
  - x
notiz: ab # Kommentar
---
Text`
  const setze = (name: string, wert: string): string | null => {
    const nummer = liesKopf(text).eigenschaften.findIndex((e) => e.name === name)
    const a = setzeEigenschaft(text, nummer, name, wert)
    return a && text.slice(0, a.from) + a.insert + text.slice(a.to)
  }
  it('fasst nur die eine Zeile an', () => {
    expect(setze('konfidenz', '2')).toBe(text.replace('konfidenz:', 'konfidenz: 2'))
    expect(setze('woche', '5')).toBe(text.replace('woche:   4', 'woche: 5'))
    expect(setze('woche', '')).toBe(text.replace('woche:   4', 'woche:'))
    expect(setze('titel', 'Er sagt "ja"')).toBe(text.replace('"Montag: Start"', '"Er sagt \\"ja\\""'))
    expect(setze('kurz', "geht's")).toBe(text.replace("'x'", "'geht''s'"))
    expect(setze('tags', 'a, neu')).toBe(text.replace('[a, "b c"]', '[a, neu]'))
  })
  it('liest jeden geschriebenen Wert genauso zurück', () => {
    for (const wert of ['a: b', '# x', '- x', '[x', '"x', "'x", 'x #y', '-5', '07:00 bis 14:00', '@x', 'a:', 'C:\\Temp']) {
      const neu = setze('woche', wert)!
      expect(liesKopf(neu).eigenschaften.find((e) => e.name === 'woche')).toMatchObject({ wert, aenderbar: true })
      expect(liesKopf(neu).eigenschaften).toHaveLength(7)
    }
  })
  it('lässt Unverändertes und Mehrzeiliges in Ruhe', () => {
    expect(setze('woche', '4')).toBeNull()
    expect(setze('tags', 'a, b c')).toBeNull()
    // Einfache Strichlisten gehen, verschachtelte nicht.
    expect(setze('liste', 'y, z')).toBe(text.replace('  - x', '  - y\n  - z'))
    expect(setze('notiz', 'y')).toBeNull()
  })
})

describe('Ordnerbaum', () => {
  it('sortiert Ordner zuerst und Zahlen natürlich', () => {
    const baum = baueBaum([eintrag('W 10.md'), eintrag('W 2.md'), eintrag('Z', true), eintrag('Z/a.md')])
    expect(baum.map((k) => k.eintrag.pfad)).toEqual(['Z', 'W 2.md', 'W 10.md'])
    expect(baum[0]!.kinder.map((k) => k.eintrag.pfad)).toEqual(['Z/a.md'])
  })
})

describe('Tabs', () => {
  const nach = (...aktionen: TabAktion[]) => aktionen.reduce(tabSchritt, leer)
  const oeffne = (pfad: string, neuerTab = false): TabAktion => ({ art: 'oeffne', ort: { pfad, abschnitt: '' }, neuerTab })
  const pfad = (z: ReturnType<typeof nach>) => ortVon(aktiverTab(z)!).pfad

  it('geht zurück und vor, ein neuer Weg verwirft das Vor', () => {
    expect(pfad(nach(oeffne('a'), oeffne('b'), { art: 'zurueck' }))).toBe('a')
    expect(pfad(nach(oeffne('a'), oeffne('b'), { art: 'zurueck' }, { art: 'vor' }))).toBe('b')
    expect(pfad(nach(oeffne('a'), oeffne('b'), { art: 'zurueck' }, oeffne('c'), { art: 'vor' }))).toBe('c')
    expect(pfad(nach(oeffne('a'), { art: 'zurueck' }))).toBe('a')
  })
  it('schließt Tabs und wählt den Nachbarn', () => {
    const drei = nach(oeffne('a'), oeffne('b', true), oeffne('c', true))
    expect(pfad(tabSchritt(drei, { art: 'schliesse', id: 3 }))).toBe('b')
    expect(pfad(tabSchritt(drei, { art: 'schliesse', id: 1 }))).toBe('c')
    expect(nach(oeffne('a'), { art: 'schliesse', id: 1 }).aktiv).toBeNull()
  })
})
