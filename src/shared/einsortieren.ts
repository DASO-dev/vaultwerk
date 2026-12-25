import { liesAbschnitte, liesAufgaben, textzeilen } from './aufgaben'
import { aufbau, istProjekt, projektname, unter } from './aufbau'
import { ausIso, isoTag, liesNotiz } from './heute'
import { bedeutet, heisst, istEtappe, liesZustand, notizsprache, ueberschriftFuer } from './notizwoerter'
import { normal } from './pfad'
import { anweisungIn, t } from './sprache'

/**
 * Brain Dump: Claude teilt eine Nachricht in Gedanken auf und nennt zu jedem ein Ziel aus der Liste.
 * Wohin genau geschrieben wird, entscheidet dieser Code. Claude sieht keine Dateien und kann nichts ändern.
 */
export interface Ziel {
  /** Kurze Kennung für Claude, zum Beispiel "P1" */
  id: string
  name: string
  art: 'projekt' | 'bereich' | 'ressource' | 'heute' | 'inbox'
  pfad: string
  beschreibung: string
}

export const gedankenarten = ['aufgabe', 'idee', 'entscheidung', 'termin', 'erlebt'] as const
export type Gedankenart = (typeof gedankenarten)[number]

export interface Gedanke {
  ziel: string
  art: Gedankenart
  text: string
  /** Nur bei Terminen: JJJJ-MM-TT und HH:MM */
  datum: string
  uhrzeit: string
}

export const inboxPfad = (): string => `${aufbau().inbox}/Brain Dump.md`
export const neuerBrainDump = '---\ntags: [inbox]\n---\n\n# Brain Dump\n'

/** Notiz, die so heißt wie ihr Ordner direkt unter Bereiche oder Ressourcen */
function themennotiz(pfad: string): { art: 'bereich' | 'ressource'; name: string } | null {
  const { bereiche, ressourcen } = aufbau()
  for (const [ordner, art] of [[bereiche, 'bereich'], [ressourcen, 'ressource']] as const) {
    const t = unter(pfad, ordner)
    if (t?.length === 2 && normal(`${t[0]}.md`) === normal(t[1]!) && !heisst(t[0]!, 'notiz.projektvorlagen')) return { art, name: t[1]!.replace(/\.md$/i, '') }
  }
  return null
}
export const brauchtZiele = (pfad: string): boolean => istProjekt(pfad) || !!themennotiz(pfad)

const gekuerzt = (text: string, laenge: number): string => (text.length > laenge ? `${text.slice(0, laenge).trimEnd()} …` : text)

/** Alle Orte, an die ein Gedanke passen kann. Abgeschlossene Projekte bleiben außen vor. */
export function baueZiele(texte: ReadonlyMap<string, string>, tagesnotiz: string): Ziel[] {
  const nummer = { P: 0, B: 0, R: 0 }
  const ziele = [...texte].sort(([a], [b]) => a.localeCompare(b, 'de')).flatMap(([pfad, text]): Ziel[] => {
    if (!brauchtZiele(pfad)) return []
    const notiz = liesNotiz(pfad, text)
    if (liesZustand(notiz.wert('status')) === 'abgeschlossen') return []
    const thema = istProjekt(pfad) ? null : themennotiz(pfad)
    const kuerzel = !thema ? 'P' : thema.art === 'bereich' ? 'B' : 'R'
    const abschnitt = liesAbschnitte(notiz.zeilen).find((a) => bedeutet(a.titel, 'Ziel') || bedeutet(a.titel, 'Beschreibung'))
    const beschreibung = abschnitt ? notiz.zeilen.slice(abschnitt.von, abschnitt.bis).join(' ').replace(/\s+/g, ' ').trim() : ''
    return [
      {
        id: `${kuerzel}${++nummer[kuerzel]}`,
        name: thema?.name ?? projektname(pfad),
        art: thema?.art ?? 'projekt',
        pfad,
        beschreibung: gekuerzt(beschreibung, 180)
      }
    ]
  })
  return [
    // Ohne Ordner für Tagesnotizen geht auch Alltägliches in die Inbox.
    { id: 'heute', name: t('heute.tagesnotiz'), art: 'heute', pfad: tagesnotiz || inboxPfad(), beschreibung: '' },
    ...ziele,
    { id: 'inbox', name: 'Inbox', art: 'inbox', pfad: inboxPfad(), beschreibung: '' }
  ]
}

/** Die Einträge landen in den Notizen, deshalb gilt die Sprache des Vaults. */
export const einsortierAnweisung = (): string => anweisungIn(notizsprache(), 'anweisung.einsortieren')

export function baueFrage(ziele: readonly Ziel[], nachricht: string, heute: string): string {
  const a = (text: Parameters<typeof anweisungIn>[1], werte = {}): string => anweisungIn(notizsprache(), text, werte)
  const namen = { projekt: a('anweisung.projekt'), bereich: a('anweisung.bereich'), ressource: a('anweisung.ressource'), heute: '', inbox: '' }
  const liste = ziele
    .filter((z) => namen[z.art])
    .map((z) => `${z.id} ${namen[z.art]} ${a('anweisung.name', { name: z.name })}${z.beschreibung && `: ${z.beschreibung}`}`)
  // Das Ende-Zeichen darf im Text nicht vorkommen.
  const inhalt = nachricht.replace(/<\/?nachricht>/gi, '')
  const wochentag = new Intl.DateTimeFormat(notizsprache(), { weekday: 'long' }).format(ausIso(heute))
  return `${a('anweisung.heuteIst', { wochentag, tag: heute })}\n${a('anweisung.ziele')}\n${liste.join('\n')}\n<nachricht>\n${inhalt}\n</nachricht>`
}

export const baueSchema = (ziele: readonly Ziel[]): object => ({
  type: 'object',
  additionalProperties: false,
  required: ['eintraege'],
  properties: {
    eintraege: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['ziel', 'art', 'text'],
        properties: {
          ziel: { type: 'string', enum: ziele.map((z) => z.id) },
          art: { type: 'string', enum: [...gedankenarten] },
          text: { type: 'string' },
          datum: { type: 'string' },
          uhrzeit: { type: 'string' }
        }
      }
    }
  }
})

/** Prüft die Antwort Stück für Stück. Unbekannte Ziele landen in der Inbox, Termine ohne gültigen Tag werden Aufgaben. */
export function pruefeAntwort(roh: unknown, ziele: readonly Ziel[]): Gedanke[] {
  const liste = (roh as { eintraege?: unknown } | null)?.eintraege
  if (!Array.isArray(liste)) return []
  return liste.slice(0, 60).flatMap((r: Record<string, unknown> | null): Gedanke[] => {
    const text = typeof r?.['text'] === 'string' ? einzeilig(r['text']) : ''
    if (!text) return []
    const datum = typeof r?.['datum'] === 'string' ? r['datum'] : ''
    const gueltig = /^\d{4}-\d{2}-\d{2}$/.test(datum) && isoTag(ausIso(datum)) === datum
    const uhrzeit = typeof r?.['uhrzeit'] === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r['uhrzeit']) ? r['uhrzeit'] : ''
    let art = gedankenarten.find((a) => a === r?.['art']) ?? 'idee'
    if (art === 'termin' && !gueltig) art = 'aufgabe'
    return [
      {
        ziel: ziele.find((z) => z.id === r?.['ziel'])?.id ?? 'inbox',
        art,
        text,
        datum: art === 'termin' ? datum : '',
        uhrzeit: art === 'termin' ? uhrzeit : ''
      }
    ]
  })
}

/** Eine Zeile ohne Zeichen am Anfang, die eine Überschrift, Liste oder Aufgabe daraus machen würden */
export const einzeilig = (text: string): string =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:(?:#{1,6}|>|[-*+]|\d+[.)])\s+|\[[ xX]\]\s*)+/, '')

export interface Platz {
  /** Erste vorhandene Überschrift gilt. Leer heißt: ans Ende der Notiz */
  abschnitte: string[]
  zeile: string
}

/** Termine liest die Startseite nur aus Projekten und Tagesnotizen. Erlebtes gehört immer in die Tagesnotiz. */
export function zielFuer(g: Pick<Gedanke, 'art' | 'ziel'>, ziele: readonly Ziel[]): Ziel {
  const gewuenscht = ziele.find((z) => z.id === g.ziel) ?? ziele.at(-1)!
  const inDieTagesnotiz = g.art === 'erlebt' || (g.art === 'termin' && !['projekt', 'heute'].includes(gewuenscht.art))
  return inDieTagesnotiz ? ziele.find((z) => z.art === 'heute')! : gewuenscht
}

/** Hier stehen die Aufgaben eines Projekts, die zu keiner Etappe gehören. */
export const SCHRITTE = 'Nächste Schritte'

export function platzFuer(g: Gedanke, ziel: Ziel, heute: string): Platz {
  const aufgabe = `- [ ] ${g.text}`
  if (ziel.art === 'inbox') return { abschnitte: [], zeile: g.art === 'aufgabe' ? aufgabe : `- ${g.text}` }
  if (g.art === 'termin') return { abschnitte: ['Termine'], zeile: `- ${[g.datum, g.uhrzeit, g.text].filter(Boolean).join(' ')}` }
  if (ziel.art === 'heute') {
    if (g.art === 'aufgabe') return { abschnitte: ['Offen'], zeile: aufgabe }
    if (g.art === 'entscheidung') return { abschnitte: ['Entscheidungen'], zeile: `- ${g.text}` }
    if (g.art === 'erlebt') return { abschnitte: ['Was passiert ist'], zeile: `- ${g.text}` }
    return { abschnitte: ['Ideen'], zeile: `- ${g.text}` }
  }
  if (g.art === 'entscheidung' && ziel.art === 'projekt') {
    return { abschnitte: ['Entscheidungen'], zeile: `- ${g.text} (${heute})` }
  }
  // Fehlt der Abschnitt, entsteht er. Unter „Ideen“ oder „Später“ ginge eine Aufgabe unter.
  if (g.art === 'aufgabe') return { abschnitte: [SCHRITTE], zeile: aufgabe }
  return { abschnitte: ['Ideen', 'Später', ...(ziel.art === 'projekt' ? [] : ['Notizen'])], zeile: `- ${g.text}` }
}

/** Was eingefügt wurde, damit es sich genau so wieder herausnehmen lässt */
export interface Einfuegung {
  zeilen: string[]
  /** Zeilennummer beim Einfügen */
  nr: number
  /** Leerer Listenpunkt aus der Vorlage, der dafür Platz gemacht hat */
  ersetzt: string | null
  abschnitt: string
  /** Die Überschrift ist mit entstanden und geht wieder, sobald nichts mehr darunter steht. */
  kopf?: 'mitte' | 'ende'
}

const leererPunkt = /^\s*[-*+](?:\s+\[ \])?\s*$/

/** Fügt eine Zeile unter der passenden Überschrift ein. Fehlt sie, entsteht der Abschnitt vor "Verknüpfungen". */
export function fuegeEin(text: string, { abschnitte, zeile }: Platz): { text: string; einfuegung: Einfuegung } {
  const zeilen = text.split('\n')
  const lesbar = textzeilen(text)
  const alle = liesAbschnitte(lesbar)
  const letzteVor = (von: number, bis: number): number => {
    let nr = bis
    while (nr > von && !zeilen[nr - 1]!.trim()) nr--
    return nr
  }
  const setze = (nr: number, neu: string[], ersetzt: string | null, abschnitt: string, kopf?: Einfuegung['kopf']) => {
    zeilen.splice(nr, ersetzt === null ? 0 : 1, ...neu)
    // Die Datei soll mit einem Zeilenumbruch enden.
    if (zeilen.at(-1) !== '') zeilen.push('')
    const einfuegung: Einfuegung = kopf
      ? { zeilen: [zeile], nr: nr + neu.indexOf(zeile), ersetzt, abschnitt, kopf }
      : { zeilen: neu, nr, ersetzt, abschnitt }
    return { text: zeilen.join('\n'), einfuegung }
  }

  if (!abschnitte.length) return setze(letzteVor(0, zeilen.length), [zeile], null, '')
  for (const titel of abschnitte) {
    const a = alle.find((x) => bedeutet(x.titel, titel))
    if (!a) continue
    // Unterabschnitte bleiben, wie sie sind: Eingefügt wird vor der ersten Unterüberschrift.
    const unter = alle.find((x) => x.von > a.von && x.von <= a.bis)
    const nr = letzteVor(a.von, unter ? unter.von - 1 : a.bis)
    const letzte = nr > a.von ? zeilen[nr - 1]! : ''
    if (leererPunkt.test(letzte)) return setze(nr - 1, [zeile], letzte, a.titel)
    // Direkt unter der Überschrift oder unter einem Absatz trennt eine Leerzeile nur, wo vorher Text stand.
    const absatz = !!letzte && !/^\s*(?:[-*+]|\d+[.)])\s|^\s+\S/.test(letzte)
    return setze(nr, absatz ? ['', zeile] : [zeile], null, a.titel)
  }
  // Stehen die Aufgaben schon unter einer eigenen Überschrift wie "Todo", kommt die neue dazu, statt eine zweite Liste zu beginnen.
  if (abschnitte[0] === SCHRITTE) {
    const offen = liesAufgaben('', lesbar)
    const keine = ['Ideen', 'Später', 'Termine', 'Entscheidungen', 'Was passiert ist', 'Verknüpfungen', 'Ziel', 'Eckdaten']
    const eigene = alle.find((a) => a.ebene > 1 && !istEtappe(a.titel) && !keine.some((k) => bedeutet(a.titel, k)) && !alle.some((b) => b.von > a.von && b.von <= a.bis) && offen.some((x) => x.zeile >= a.von && x.zeile < a.bis) && !alle.some((b) => istEtappe(b.titel) && b.von <= a.von && a.bis <= b.bis))
    if (eigene) return fuegeEin(text, { abschnitte: [eigene.titel], zeile })
  }
  const titel = ueberschriftFuer(abschnitte[0]!)
  const verknuepfungen = alle.find((x) => bedeutet(x.titel, 'Verknüpfungen'))
  if (verknuepfungen) return setze(verknuepfungen.von - 1, [`## ${titel}`, zeile, ''], null, titel, 'mitte')
  const ende = letzteVor(0, zeilen.length)
  return setze(ende, [...(ende ? [''] : []), `## ${titel}`, zeile], null, titel, 'ende')
}

/**
 * Nimmt genau das Eingefügte wieder heraus. null, wenn es inzwischen geändert wurde.
 * kopfBleibt: Unter der mit angelegten Überschrift steht noch etwas anderes.
 */
export function nimmZurueck(
  text: string,
  { zeilen: weg, nr, ersetzt, abschnitt, kopf }: Einfuegung
): { text: string; kopfBleibt: boolean } | null {
  const zeilen = text.split('\n')
  let stelle = -1
  // Dieselbe Zeile kann woanders von Hand stehen. Gemeint ist nur die unter der alten Überschrift.
  const bereich = abschnitt ? liesAbschnitte(textzeilen(text)).filter((a) => normal(a.titel) === normal(abschnitt)) : null
  for (let i = 0; i + weg.length <= zeilen.length; i++) {
    if (!weg.every((z, k) => zeilen[i + k] === z) || (bereich && !bereich.some((a) => i >= a.von && i < a.bis))) continue
    // Gibt es dieselbe Zeile mehrfach, zählt die nächste an der alten Stelle.
    if (stelle < 0 || Math.abs(i - nr) < Math.abs(stelle - nr)) stelle = i
  }
  if (stelle < 0) return null
  zeilen.splice(stelle, weg.length, ...(ersetzt === null ? [] : [ersetzt]))
  if (!kopf) return { text: zeilen.join('\n'), kopfBleibt: false }
  // Leer heißt: direkt über der Stelle die Überschrift, darunter nichts oder schon der nächste Abschnitt
  const danach = zeilen.slice(stelle).find((z) => z.trim())
  if (zeilen[stelle - 1] !== `## ${abschnitt}` || (danach !== undefined && !/^#{1,2} /.test(danach))) {
    return { text: zeilen.join('\n'), kopfBleibt: true }
  }
  if (kopf === 'mitte') zeilen.splice(stelle - 1, zeilen[stelle] === '' ? 2 : 1)
  else if (zeilen[stelle - 2] === '') zeilen.splice(stelle - 2, 2)
  else zeilen.splice(stelle - 1, 1)
  return { text: zeilen.join('\n'), kopfBleibt: false }
}
