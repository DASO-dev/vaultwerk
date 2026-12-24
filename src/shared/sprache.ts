import type de from '../../sprachen/de.json'

/** Ein Satz oder, wenn eine Zahl vorkommt, seine Formen für Einzahl und Mehrzahl */
type Satz = string | ({ other: string } & Partial<Record<Intl.LDMLPluralRule, string>>)
export type Text = keyof typeof de
export type Werte = Record<string, string | number>

/** Jede Datei in sprachen/ ist eine Sprache. Neue Dateien erscheinen von selbst in der Auswahl. */
const dateien = import.meta.glob<Record<string, Satz>>('../../sprachen/*.json', { eager: true, import: 'default' })
const tabellen = new Map(Object.entries(dateien).map(([pfad, tabelle]) => [/([^/]+)\.json$/.exec(pfad)![1]!, tabelle]))

export const sprachen = (): { code: string; name: string }[] =>
  [...tabellen].map(([code, tabelle]) => ({ code, name: String(tabelle['sprache.name'] ?? code) })).sort((a, b) => a.name.localeCompare(b.name))
export const kenntSprache = (code: string): boolean => tabellen.has(code)

/** Erste Sprache des Macs, die es hier gibt, sonst Englisch */
export const spracheDesMacs = (bevorzugt: readonly string[]): string =>
  bevorzugt.map((b) => b.split('-')[0]!.toLowerCase()).find(kenntSprache) ?? 'en'

let code = 'de'
let gebiet = 'de-DE'
/** Zählt Wechsel, damit fertige Formate nicht in der alten Sprache bleiben */
let stand = 0

export const sprache = (): string => code
/** @param land Zum Beispiel "DE". Danach richten sich Datum und Uhrzeit, auch auf Englisch. */
export function setzeSprache(neu: string, land = ''): void {
  code = kenntSprache(neu) ? neu : 'en'
  gebiet = /^[A-Z]{2}$/.test(land) ? `${code}-${land}` : code
  stand++
}

/** Satz in der gewählten Sprache. Fehlt er dort, auf Englisch, sonst auf Deutsch. n bestimmt die Mehrzahl. */
export const t = (text: Text, werte: Werte = {}): string => satzIn(code, text, werte)

export function satzIn(gesucht: string, text: Text, werte: Werte = {}): string {
  const aus = [gesucht, 'en', 'de'].find((c) => tabellen.get(c)?.[text] !== undefined) ?? 'de'
  const satz = tabellen.get(aus)?.[text] ?? text
  const roh = typeof satz === 'string' ? satz : (satz[new Intl.PluralRules(aus).select(Number(werte['n']))] ?? satz.other)
  return roh.replace(/\{(\w+)\}/g, (ganz, name: string) => (name in werte ? String(werte[name]) : ganz))
}

export const alleTexte = (): Text[] => Object.keys(tabellen.get('de')!) as Text[]

/** Ein Text in allen Sprachen, zum Beispiel für Wörter, die in Notizen stehen */
export const inAllenSprachen = (text: Text): string[] => [...tabellen.values()].flatMap((tabelle) => (typeof tabelle[text] === 'string' ? [tabelle[text]] : []))

/** Text für Claude. Bittet immer um die Sprache mit diesem Code, auch wenn es ihn nur auf Englisch gibt. */
export const anweisungIn = (gesucht: string, text: Extract<Text, `anweisung.${string}`>, werte: Werte = {}): string =>
  satzIn(gesucht, text, { sprache: satzIn(gesucht, 'sprache.name'), ...werte })

/** Format für Datum und Uhrzeit, das der gewählten Sprache folgt */
export function datumsformat(optionen: Intl.DateTimeFormatOptions): { format: (d: Date | number) => string } {
  let fertig: { stand: number; format: Intl.DateTimeFormat } | null = null
  return {
    format: (d) => {
      if (fertig?.stand !== stand) fertig = { stand, format: new Intl.DateTimeFormat(gebiet, optionen) }
      return fertig.format.format(d)
    }
  }
}
