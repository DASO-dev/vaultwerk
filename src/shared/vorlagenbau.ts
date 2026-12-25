import { istProjekt } from './aufbau'
import { liesAbschnitte, textzeilen } from './aufgaben'
import { liesKopf } from './markdown'
import { bedeutet, muster, notizsprache, wort } from './notizwoerter'
import { anweisungIn } from './sprache'
import { normal } from './pfad'
import { liesNotiz } from './heute'
import { claudeRegeln, platzhalterwort, projektkopf } from './vorlagen'

/**
 * Baut den Text einer Projektvorlage, aus einem bestehenden Projekt oder aus einem Fragebogen. Den Text schreibt immer
 * dieser Code. Claude liefert beim Fragebogen nur Stichpunkte, so passt das Ergebnis immer zum Format der Vorlagen.
 */
export type Codewahl = 'ja' | 'nein' | 'frage'

export interface Entwurfsfrage {
  text: string
  art: 'text' | 'datum' | 'auswahl'
  auswahl: string[]
  /** Gilt ohne Eingabe. Leer heißt Pflicht */
  sonst: string
}

export interface Vorlagenentwurf {
  name: string
  beschreibung: string
  fragen: Entwurfsfrage[]
  etappen: { titel: string; aufgaben: string[]; fertigWenn: string }[]
  /** Weitere leere Überschriften, zum Beispiel "Material" */
  abschnitte: string[]
  code: Codewahl
}

export interface Vorlagenantworten {
  /** Wofür die Vorlage ist */
  name: string
  ziel: string
  schritte: string
  fragen: string
  code: Codewahl
}

/** @param liste Nummern am Anfang gehören zur getippten Liste. Sonst bleiben sie: "1. Jahr" ist eine Antwort. */
const zeile = (wert: unknown, laenge: number, liste = false): string =>
  (typeof wert === 'string' ? wert : '')
    .normalize('NFC')
    .replace(/[{}`|\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(liste ? /^(?:(?:#{1,6}|>|[-*+]|\d+[.)])\s+|\[[ xX]\]\s*)+/ : /^(?:(?:#{1,6}|>|[-*+])\s+|\[[ xX]\]\s*)+/, '')
    .trim()
    .slice(0, laenge)
    .trim()
const zeilen = (wert: unknown, anzahl: number, laenge: number, liste = false): string[] => [
  ...new Set((Array.isArray(wert) ? wert : typeof wert === 'string' ? wert.split('\n') : []).map((w) => zeile(w, laenge, liste)).filter(Boolean))
].slice(0, anzahl)

/**
 * "Kunde, Budget, Termin" in einer Zeile sind drei Angaben. Ganze Sätze und Fragen mit Komma bleiben zusammen.
 * @param ab So viele Teile müssen es mindestens sein
 */
export const mitKommas = (text: string, ab = 2): string =>
  text
    .split('\n')
    .flatMap((z) => {
      const teile = z.split(/[,;](?!\d)/).map((x) => x.trim()).filter(Boolean)
      return !/[?!.]\s*$/.test(z) && teile.length >= ab && teile.every((x) => x.split(/\s+/).length <= 3) ? teile : [z]
    })
    .join('\n')

const vorlagenvorsatz = new RegExp(`^${muster('notiz.vorlage')}\\s+`, 'i')
/** Name einer Datei und Ziel von Links, deshalb strenger */
export const vorlagenname = (name: string): string =>
  zeile(name, 60).replace(/^\s+/, '').replace(vorlagenvorsatz, '').replace(/[\\/:*?"<>#^[\]]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '')

const codewahl = (wert: unknown): Codewahl => (wert === 'ja' || wert === 'nein' ? wert : 'frage')

export function liesAntworten(roh: unknown): Vorlagenantworten {
  const r = (roh ?? {}) as Record<string, unknown>
  const lang = (name: string): string => (typeof r[name] === 'string' ? (r[name] as string).trim().slice(0, 4000) : '')
  return { name: vorlagenname(lang('name')), ziel: lang('ziel'), schritte: lang('schritte'), fragen: lang('fragen'), code: codewahl(r['code']) }
}

const keineAuswahl = new RegExp(`^(?:${muster('vorlage.text')}|${muster('vorlage.datum')})\\b`, 'i')

function pruefeFrage(roh: unknown): Entwurfsfrage[] {
  const r = (roh ?? {}) as Record<string, unknown>
  const text = zeile(r['text'], 120)
  if (!text) return []
  // Kommas trennen in der Vorlage die Antworten.
  const auswahl = zeilen(r['auswahl'], 6, 40).map((a) => a.replaceAll(',', ' ').trim()).filter((a) => a && !keineAuswahl.test(a))
  const art = r['art'] === 'datum' ? 'datum' : r['art'] === 'auswahl' && new Set(auswahl).size >= 2 ? 'auswahl' : 'text'
  return [{ text, art, auswahl: art === 'auswahl' ? [...new Set(auswahl)] : [], sonst: art === 'auswahl' ? '' : zeile(r['sonst'], 60).replace(/[„“”"]/g, '') }]
}

/** Fragt schon nach Name, Ziel oder Code? Das stellt jede Vorlage von selbst. */
const doppelt = (text: string): boolean => /^(wie heißt|name\b|projektname|was (soll|ist) (das|dein)? ?ziel|ziel\b|gehört code|what is the (project|name|goal)|what should be (achieved|the goal)|project name|goal\b|does it (involve|include|need) code)/i.test(text)

const etappenvorsatz = new RegExp(`^(?:${muster('notiz.etappe')}\\s*\\d*\\s*:?|\\d+[.):])\\s*`, 'i')
const fertigvorsatz = new RegExp(`^${muster('notiz.fertigWenn')}:?\\s*`, 'i')

/** Macht aus Claudes Antwort einen sauberen Entwurf. null, wenn zu wenig drinsteht */
export function pruefeEntwurf(roh: unknown, antworten: Vorlagenantworten): Vorlagenentwurf | null {
  const r = roh as Record<string, unknown> | null
  if (!r || typeof r !== 'object') return null
  const etappen = (Array.isArray(r['etappen']) ? r['etappen'] : []).slice(0, 12).flatMap((e: Record<string, unknown> | null) => {
    const titel = zeile(e?.['titel'], 80).replace(etappenvorsatz, '')
    return titel ? [{ titel, aufgaben: zeilen(e?.['aufgaben'], 15, 200), fertigWenn: zeile(e?.['fertigWenn'], 200).replace(fertigvorsatz, '') }] : []
  })
  if (!etappen.length) return null
  const fragen = (Array.isArray(r['fragen']) ? r['fragen'] : []).flatMap(pruefeFrage).filter((f) => !doppelt(f.text))
  return {
    name: antworten.name,
    beschreibung: zeile(r['beschreibung'], 200) || wort('vorlage.fuer', { name: antworten.name }),
    fragen: fragen.filter((f, i) => fragen.findIndex((g) => normal(g.text) === normal(f.text)) === i).slice(0, 8),
    etappen,
    abschnitte: zeilen(r['abschnitte'], 5, 40).filter((a) => !fest.some((f) => bedeutet(a, f)) && !etappenwort.test(a)),
    code: antworten.code
  }
}

const fest = ['Ziel', 'Eckdaten', 'Etappen', 'Später', 'Entscheidungen', 'Verknüpfungen', 'Ideen', 'Nächste Schritte']
const etappenwort = new RegExp(`^${muster('notiz.etappe')}`, 'i')

/** Ohne Claude: Die Antworten selbst werden zu Etappen und Fragen. */
export function einfacherEntwurf(antworten: Vorlagenantworten): Vorlagenentwurf {
  // Schritte enthalten eher einmal ein Komma, deshalb nur, wenn alles in einer Zeile steht.
  const schritte = zeilen(antworten.schritte.trim().includes('\n') ? antworten.schritte : mitKommas(antworten.schritte, 3), 40, 200, true)
  const eigene = zeilen(mitKommas(antworten.fragen), 8, 110, true).filter((f) => !doppelt(f))
  const etappen =
    schritte.length > 1 && schritte.length <= 6
      ? schritte.map((s) => ({ titel: s.slice(0, 80), aufgaben: [], fertigWenn: '' }))
      : [
          { titel: wort('vorlage.vorbereiten'), aufgaben: [wort('vorlage.umfangKlaeren')], fertigWenn: '' },
          { titel: wort('vorlage.umsetzen'), aufgaben: schritte, fertigWenn: '' },
          { titel: wort('vorlage.abschliessen'), aufgaben: [wort('vorlage.ergebnisPruefen'), wort('vorlage.naechstesMal')], fertigWenn: '' }
        ]
  return {
    name: antworten.name,
    beschreibung: zeile(antworten.ziel, 200) || wort('vorlage.fuer', { name: antworten.name }),
    fragen: (eigene.length ? eigene : [wort('vorlage.frageWann')]).map((text) => ({
      text: /[?!.]$/.test(text) ? text : `${text}?`,
      art: /(datum|frist|bis wann|termin|deadline|\bdue|\bdate|\bby when)\b/i.test(text) ? 'datum' : 'text',
      auswahl: [],
      sonst: wort('vorlage.offen')
    })),
    etappen,
    abschnitte: [],
    code: antworten.code
  }
}

const GRUND = ['NAME', 'ZIEL', 'KENNUNG', 'DATUM', 'CODE', 'GOAL', 'SLUG', 'DATE']

/** Eindeutiger Platzhalter, nur aus Großbuchstaben */
function platzhalterFuer(text: string, belegt: Set<string>): string {
  const wort =
    text
      .toUpperCase()
      .replace(/[ÄÖÜẞ]/g, (z) => ({ Ä: 'AE', Ö: 'OE', Ü: 'UE', ẞ: 'SS' })[z]!)
      .normalize('NFD')
      .replace(/[^A-Z ]/g, '')
      .split(' ')
      .filter((w) => w.length > 3 && !['WELCHE', 'WELCHER', 'WELCHES', 'SOLL', 'WIRD', 'WERDEN', 'GIBT', 'EINE', 'EINEN', 'FUER', 'DEIN', 'DEINE', 'WHAT', 'WHICH', 'WHEN', 'WHERE', 'DOES', 'WILL', 'SHOULD', 'THERE', 'THIS', 'THAT', 'YOUR', 'WITH', 'FROM'].includes(w))[0]
      ?.slice(0, 16) ?? 'ANTWORT'
  for (let i = 0; ; i++) {
    const name = i ? `${wort}${String.fromCharCode(64 + (i % 26 || 26))}${'X'.repeat(Math.floor(i / 27))}` : wort
    if (belegt.has(name)) continue
    belegt.add(name)
    return name
  }
}

const antwortart = (datum: boolean, sonst: string): string => {
  const art = wort(datum ? 'vorlage.datum' : 'vorlage.text')
  return sonst ? wort('vorlage.oder', { art, sonst }) : art
}
const antwortspalte = (f: Entwurfsfrage): string =>
  f.art === 'auswahl' ? f.auswahl.join(', ') : antwortart(f.art === 'datum', f.sonst)
/** "Wer ist der Kunde?" steht in den Eckdaten als "Wer ist der Kunde". */
const alsEtikett = (text: string): string => text.replace(/[?!.:]+$/, '').replaceAll(':', ' ').replace(/\s+/g, ' ').trim()

const zielabschnitt = (): string[] => [`## ${wort('notiz.ziel')}`, `{{${platzhalterwort('ZIEL')}}}`]

/** Setzt die Vorlage aus fertigen Teilen zusammen. notiz enthält schon alle Platzhalter. */
function baueText(name: string, beschreibung: string, fragen: [string, string, string][], roh: string, code: Codewahl, jaZuerst = false): string {
  const [ja, nein] = [wort('vorlage.ja'), wort('vorlage.nein')]
  const alle = [[wort('vorlage.frageName'), 'NAME', wort('vorlage.text')], [wort('vorlage.frageZiel'), platzhalterwort('ZIEL'), wort('vorlage.text')], ...fragen]
  // Steht schon fest, dass Code dazugehört, wird nicht noch einmal gefragt. Die Zeile code: genügt.
  if (code === 'frage') alle.push([wort('vorlage.frageCode'), 'CODE', (jaZuerst ? [ja, nein] : [nein, ja]).join(', ')])
  const notiz = code === 'ja' ? roh.replace(/^(---\n[\s\S]*?\n)---\n/, '$1code: {{KENNUNG}}\n---\n') : roh
  // Der Zaun muss länger sein als alles, was in der Notiz vorkommt.
  const laengster = Math.max(3, ...[...notiz.matchAll(/`{3,}/g)].map((t) => t[0].length))
  const zaun = '`'.repeat(laengster + 1)
  return `---
tags: [${wort('notiz.markeVorlage')}]
${wort('notiz.typ')}: ${wort('notiz.markeProjekt')}
---

# ${wort('notiz.vorlage')} ${name}

${beschreibung}

## ${wort('vorlage.fragen')}

| ${wort('vorlage.frage')} | ${wort('vorlage.platzhalter')} | ${wort('vorlage.antwort')} |
|---|---|---|
${alle.map(([text, p, antwort]) => `| ${text} | \`{{${p}}}\` | ${antwort} |`).join('\n')}
${code !== 'frage' ? '' : `\n## ${wort('vorlage.bedingungen')}\n\n| ${wort('vorlage.frage')} | ${wort('vorlage.antwort')} | ${wort('vorlage.wirkung')} | ${wort('vorlage.betrifft')} |\n|---|---|---|---|\n| \`{{CODE}}\` | ${ja} | ${wort('vorlage.codeAnlegen')} | |\n`}
## ${wort('vorlage.projektnotiz')}

${zaun}markdown
${notiz.trimEnd()}
${zaun}
${code === 'nein' ? '' : `\n## CLAUDE.md\n\n\`\`\`\`markdown\n${claudeRegeln()}\n\`\`\`\`\n`}`
}

export function textAusEntwurf(e: Vorlagenentwurf): string {
  const belegt = new Set(GRUND)
  const fragen = e.fragen.map((f): [string, string, string] => [f.text, platzhalterFuer(f.text, belegt), antwortspalte(f)])
  const notiz = [
    ...projektkopf([wort('notiz.markeProjekt')]),
    '# {{NAME}}', '', ...zielabschnitt(), '',
    ...(fragen.length ? [`## ${wort('notiz.eckdaten')}`, ...fragen.map(([text, p]) => `- ${alsEtikett(text)}: {{${p}}}`), ''] : []),
    `## ${wort('notiz.etappen')}`, '',
    ...e.etappen.flatMap(({ titel, aufgaben, fertigWenn }, i) => [
      `### ${wort('notiz.etappe')} ${i + 1}: ${titel}`,
      ...(aufgaben.length ? aufgaben.map((a) => `- [ ] ${a}`) : [`- [ ] [${wort('vorlage.schritteFestlegen')}]`]),
      ...(fertigWenn ? [`- **${wort('notiz.fertigWenn')}:** ${fertigWenn}`] : []),
      ''
    ]),
    ...e.abschnitte.flatMap((a) => [`## ${a}`, '']),
    `## ${wort('notiz.spaeter')}`, '', `## ${wort('notiz.entscheidungen')}`, ''
  ].join('\n')
  return baueText(e.name, e.beschreibung, fragen, notiz, e.code)
}

/** Diese Abschnitte erzählen vom alten Projekt, übrig bleibt nur die Überschrift. */
const leeren = ['Entscheidungen', 'Termine', 'Ideen', 'Verlauf', 'Noch offen', 'Offen', 'Was passiert ist']

/** Macht aus einer Projektnotiz eine Vorlage: gleicher Aufbau, ohne Haken, Verlauf und Angaben des alten Projekts. */
export function vorlageAusProjekt(notiz: string, projekt: string, name: string): string {
  const ziel = liesNotiz('', notiz)
  const hatCode = !!ziel.wert('code').trim()
  const tags = [...new Set([wort('notiz.markeProjekt'), ...ziel.tags.map((t) => t.trim()).filter((t) => /^[\p{L}\p{N}/_-]+$/u.test(t) && t !== 'coding')])]
  // Klammern und Namen des alten Projekts dürfen nicht als Platzhalter gelten.
  const altername = projekt.trim().length > 2 ? new RegExp(`(?<![\\p{L}\\p{N}])${projekt.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu') : null
  const sauber = (z: string): string => {
    const ohne = z.replaceAll('{{', '{ {').replaceAll('}}', '} }')
    return altername ? ohne.replace(altername, '{{NAME}}') : ohne
  }
  const inhalt = notiz.slice(liesKopf(notiz).ende).split('\n')
  const versatz = notiz.split('\n').length - inhalt.length
  const lesbar = textzeilen(notiz)
  const abschnitte = liesAbschnitte(lesbar)
  const belegt = new Set(GRUND)
  const fragen: [string, string, string][] = []
  const aus: string[] = []
  let titelDa = false
  let zielDa = false
  for (let i = 0; i < inhalt.length; i++) {
    const nr = i + versatz
    const roh = inhalt[i]!
    // In Codeblöcken ist die lesbare Fassung leer, dort bleibt alles wörtlich.
    const text = lesbar[nr] ?? ''
    const a = abschnitte.find((x) => x.von - 1 === nr)
    if (a?.ebene === 1 && !titelDa) {
      titelDa = true
      aus.push('# {{NAME}}')
      continue
    }
    if (a && bedeutet(a.titel, 'Ziel')) {
      zielDa = true
      aus.push(roh, `{{${platzhalterwort('ZIEL')}}}`, '')
      i = a.bis - versatz - 1
      continue
    }
    if (a && leeren.some((x) => bedeutet(a.titel, x))) {
      aus.push(roh, '')
      i = a.bis - versatz - 1
      continue
    }
    const drin = abschnitte.find((x) => bedeutet(x.titel, 'Eckdaten') && nr >= x.von && nr < x.bis)
    const angabe = drin && fragen.length < 8 ? /^\s*[-*+]\s+([^:|`{}]{2,60}):\s*(.*)$/.exec(text) : null
    if (angabe) {
      const etikett = zeile(angabe[1], 60)
      const p = platzhalterFuer(etikett, belegt)
      const datum = /^\d{4}-\d{2}-\d{2}$|^\d{1,2}\.\d{1,2}\.\d{4}$/.test(angabe[2]!.trim()) || /\b(bis wann|frist|termin|due|deadline)\b/i.test(etikett)
      fragen.push([`${etikett}?`, p, antwortart(datum, wort('vorlage.offen'))])
      aus.push(`- ${etikett}: {{${p}}}`)
      continue
    }
    aus.push(sauber(text.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[[xX/-]\]/, '$1[ ]') || roh))
  }
  const kopf = projektkopf(tags)
  const rumpf = aus.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  const anfang = [...(titelDa ? [] : ['# {{NAME}}', '']), ...(zielDa ? [] : [...zielabschnitt(), ''])]
  // Fehlt das Ziel, kommt es direkt hinter den Titel.
  const ganz = titelDa && !zielDa ? rumpf.replace('# {{NAME}}', `# {{NAME}}\n\n${zielabschnitt().join('\n')}`) : [...anfang, rumpf].join('\n')
  return baueText(name, wort('vorlage.aufgebautWie', { name: zeile(projekt, 80) }), fragen, [...kopf, ganz].join('\n'), hatCode ? 'frage' : 'nein', true)
}

export const kannVorlageSein = istProjekt

/** Aus dem Entwurf werden Notizen, deshalb gilt die Sprache des Vaults. */
export const entwurfsAnweisung = (): string => anweisungIn(notizsprache(), 'anweisung.vorlage')

const textfeld = { type: 'string' }
export const ENTWURF_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['beschreibung', 'fragen', 'etappen', 'abschnitte'],
  properties: {
    beschreibung: textfeld,
    fragen: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['text', 'art', 'auswahl', 'sonst'],
        properties: { text: textfeld, art: { type: 'string', enum: ['text', 'datum', 'auswahl'] }, auswahl: { type: 'array', items: textfeld }, sonst: textfeld }
      }
    },
    etappen: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['titel', 'aufgaben', 'fertigWenn'],
        properties: { titel: textfeld, aufgaben: { type: 'array', items: textfeld }, fertigWenn: textfeld }
      }
    },
    abschnitte: { type: 'array', items: textfeld }
  }
}

export function baueEntwurfsfrage(a: Vorlagenantworten, bisher: Vorlagenentwurf | null, hinweis: string): string {
  const w = (text: Parameters<typeof anweisungIn>[1], wert = ''): string => anweisungIn(notizsprache(), text, { wert })
  const code = { ja: w('anweisung.codeJa'), nein: w('anweisung.codeNein'), frage: w('anweisung.codeMal') }[a.code]
  const leer = w('anweisung.keineAngabe')
  // Das Ende-Zeichen darf im Text nicht vorkommen.
  const inhalt = [
    w('anweisung.vorlageArt', a.name),
    w('anweisung.vorlageZiel', a.ziel || leer),
    w('anweisung.vorlageSchritte', a.schritte || leer),
    w('anweisung.vorlageFragen', a.fragen || leer),
    w('anweisung.vorlageCode', code)
  ].join('\n\n')
  const teile = [`<antworten>\n${inhalt.replace(/<\/?antworten>/gi, '')}\n</antworten>`]
  if (bisher) teile.push(`${w('anweisung.bisherigerEntwurf')}\n${JSON.stringify(bisher)}`, `${w('anweisung.nurAendern')}\n${hinweis || w('anweisung.andererVorschlag')}`)
  return teile.join('\n\n')
}
