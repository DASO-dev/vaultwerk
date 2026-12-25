import { liesAbschnitte, liesAufgaben, textzeilen, type Aufgabe } from './aufgaben'
import { anweisungIn, inAllenSprachen, sprache, t } from './sprache'
import type { Ordnerfrage } from './vertrauen'

const alsMuster = (worte: readonly string[]): string => worte.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')

/** Was Claude Code an einer Aufgabe aus einer Notiz macht, so wie die App es zeigt. */
export interface Lauf {
  id: string
  /** Projektnotiz */
  projekt: string
  /** Notiz, in der die Aufgabe steht. Meist die Projektnotiz, sonst ein Tagebucheintrag */
  quelle: string
  zeile: number
  kern: string
  aufgabe: string
  zusatz: string
  /** Wortlaut aus der Notiz, zum Beispiel "~/Developer/vault-dashboard" */
  ordner: string
  /** wartet: kommt dran, sobald Claude in diesem Ordner frei ist. frage: Claude braucht eine Antwort */
  stand: 'wartet' | 'laeuft' | 'fertig' | 'frage' | 'fehler' | 'angehalten'
  /** Millisekunden seit 1970 */
  beginn: number
  ende: number | null
  /** Kennung der Sitzung in Claude Code. Damit geht es im Terminal oder mit einer Antwort weiter. */
  sitzung: string
  schritte: Schritt[]
  plan: { text: string; fertig: boolean }[]
  /** Geänderte Dateien, ab dem Projektordner */
  dateien: string[]
  /** Was darin vorher und nachher stand. Fehlt bei Läufen aus älteren Versionen */
  aenderungen?: Aenderung[]
  /** Was Claude nicht durfte */
  abgelehnt: string[]
  ergebnis: string
  hinweis: string
  /** Hat Claude sein Ergebnis schon gemeldet? Fertig ist der Lauf erst, wenn das Programm beendet ist. */
  gemeldet: boolean
  /** Eigene Antwort, die noch nicht losgeschickt ist */
  antwort?: string
}

/** Eine geänderte Stelle. vorher ist null, wenn Claude die ganze Datei geschrieben hat. */
export interface Aenderung {
  datei: string
  /** Kennung des Werkzeugaufrufs */
  id: string
  vorher: string | null
  nachher: string
  /** Erst wahr, wenn die Änderung wirklich geschrieben ist */
  drin: boolean
}
/** Je Stelle und insgesamt. Mehr liest hier niemand, dafür gibt es Git. */
const STELLE = 20_000
const STELLEN = 60

export interface Schritt {
  /** du: eine eigene Antwort. text: ein Satz von Claude. werkzeug: eine Handlung */
  art: 'du' | 'text' | 'werkzeug'
  text: string
  /** Kennung des Werkzeugaufrufs */
  id?: string
  /** Datei, die dieser Schritt ändert */
  datei?: string
  /** Hat nicht geklappt oder war nicht erlaubt */
  daneben?: boolean
}

export type Sendeergebnis = { art: 'gesendet'; id: string } | { art: 'fehler'; text: string } | Ordnerfrage

/** So beginnt Claude, wenn eine Entscheidung fehlt. Verstanden wird es in jeder Sprache, auch nach einem Wechsel. */
const rueckfrage = new RegExp(`^\\W*(?:${alsMuster(inAllenSprachen('anweisung.rueckfrage'))})[*_\\s]*`, 'i')
/** Vorsatz bei Befehlen, zum Beispiel "Führt aus: " */
const befehlsvorsatz = new RegExp(`^(?:${alsMuster(inAllenSprachen('werkzeug.fuehrtAus').map((x) => x.replace('{befehl}', '')))})`)
const SCHRITTE = 250

/** Plan und Ergebnis stehen in der App, deshalb gilt ihre Sprache. */
const laufAnweisung = (): string => anweisungIn(sprache(), 'anweisung.aufgabe', { rueckfrage: anweisungIn(sprache(), 'anweisung.rueckfrage') })

/** Nur, was zum Prüfen der eigenen Arbeit nötig ist. Alles andere lehnt Claude Code ab, weil niemand zustimmen kann. */
const ERLAUBT = [
  ...['test', 'typecheck', 'lint', 'build', 'check'].flatMap((s) => [`Bash(npm run ${s})`, `Bash(npm run -s ${s})`]),
  'Bash(npm test)',
  'Bash(npm test *)',
  'Bash(npm run test *)',
  // Node bringt ein eigenes Testprogramm mit. Projekte ohne npm-Skript brauchen es.
  'Bash(node --test)',
  'Bash(node --test *)',
  'Bash(npx tsc --noEmit *)',
  'Bash(npx tsc --noEmit)',
  'Bash(npx vitest run *)',
  'Bash(npx vitest run)'
]
const VERBOTEN = ['Bash(git commit *)', 'Bash(git push *)', 'Bash(git reset *)', 'Bash(git checkout *)', 'Bash(git clean *)', 'Bash(rm *)']

/**
 * Ein Projekt kann in .claude/settings.json Befehle hinterlegen, die Claude Code von selbst startet, auch beim Lesen.
 * Bei einem fremden Projekt wären das fremde Befehle, deshalb sind sie bei allem aus, was die App startet.
 */
export const OHNE_HOOKS = ['--settings', '{"disableAllHooks":true}']

/** Was Claude darf, wenn es im Code-Ordner arbeitet */
export const ausfuehrung = (): string[] => [
  '--tools',
  'Read,Edit,Write,Glob,Grep,Bash,Skill',
  '--permission-mode',
  'acceptEdits',
  '--permission-prompts',
  'none',
  '--allowedTools',
  ERLAUBT.join(','),
  '--disallowedTools',
  VERBOTEN.join(',')
]

export const laufArgumente = (sitzung: string): string[] => [
  '-p',
  '--output-format',
  'stream-json',
  '--verbose',
  // Keine verbundenen Dienste wie Datenbanken, Mail oder Kalender
  '--strict-mcp-config',
  ...OHNE_HOOKS,
  ...ausfuehrung(),
  '--append-system-prompt',
  laufAnweisung(),
  ...(sitzung ? ['--resume', sitzung] : [])
]

export const istSitzung = (wert: unknown): wert is string => typeof wert === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(wert)

/** Sucht die Aufgabe in der Notiz, wie sie jetzt auf der Platte steht. null, wenn sie nicht eindeutig oder schon erledigt ist. */
export function findeAufgabe(pfad: string, text: string, zeile: number, kern: string): Aufgabe | null {
  const gleiche = liesAufgaben(pfad, textzeilen(text)).filter((a) => a.kern === kern)
  const a = gleiche.find((x) => x.zeile === zeile) ?? (gleiche.length === 1 ? gleiche[0]! : null)
  return a && !a.erledigt ? a : null
}

/** So viel von der Notiz geht mit. Längere sind selten, und der Anfang erklärt das Projekt. */
export const NOTIZ = 40_000

export function baueAuftrag(projektname: string, aufgabe: Aufgabe, quelltext: string, projekttext: string, zusatz: string): string {
  const abschnitte = liesAbschnitte(textzeilen(quelltext)).filter((a) => a.von <= aufgabe.zeile && aufgabe.zeile < a.bis)
  const w = (text: Parameters<typeof anweisungIn>[1], wert = ''): string => anweisungIn(sprache(), text, { wert })
  return [
    w('anweisung.laufProjekt', projektname),
    abschnitte.length && w('anweisung.laufAbschnitt', abschnitte.map((a) => a.titel).join(' > ')),
    w('anweisung.laufAufgabe', aufgabe.text),
    ...aufgabe.zusatz.map((z) => `  ${z}`),
    zusatz && `\n${w('anweisung.laufZusatz')}\n${zusatz}`,
    `\n${w('anweisung.laufHintergrund')}`,
    '<projektnotiz>',
    projekttext.length > NOTIZ ? `${projekttext.slice(0, NOTIZ)}\n${w('anweisung.gekuerzt')}` : projekttext,
    '</projektnotiz>'
  ]
    .filter((z) => typeof z === 'string')
    .join('\n')
}

const kurz = (text: string, laenge = 90): string => {
  const eine = text.replace(/\s+/g, ' ').trim()
  return eine.length > laenge ? `${eine.slice(0, laenge - 1).trimEnd()}…` : eine
}

export const abOrdner = (pfad: string, wurzel: string): string => (pfad.startsWith(`${wurzel}/`) ? pfad.slice(wurzel.length + 1) : pfad)

/** Ein Werkzeugaufruf als Satz */
export function beschreibe(name: string, eingabe: Record<string, unknown>, wurzel: string): string {
  const wert = (feld: string): string => (typeof eingabe[feld] === 'string' ? (eingabe[feld] as string) : '')
  const datei = abOrdner(wert('file_path') || wert('notebook_path'), wurzel)
  if (name === 'Read') return t('werkzeug.liest', { datei })
  if (name === 'Edit' || name === 'NotebookEdit') return t('werkzeug.aendert', { datei })
  if (name === 'Write') return t('werkzeug.schreibt', { datei })
  if (name === 'Bash') return t('werkzeug.fuehrtAus', { befehl: kurz(wert('command')) })
  if (name === 'Grep' || name === 'Glob') return t('werkzeug.sucht', { was: kurz(wert('pattern'), 50) })
  if (name === 'Skill') return t('werkzeug.skill', { name: wert('skill') })
  if (name === 'WebSearch') return t('werkzeug.sucht', { was: kurz(wert('query'), 50) })
  return t('werkzeug.nutzt', { name })
}

/** Liest eine Liste mit Kästchen. Eine einzelne Zeile ist noch kein Plan. */
export function liesPlan(text: string): Lauf['plan'] {
  const punkte = [...text.matchAll(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/gm)].map((t) => ({ text: t[2]!.trim(), fertig: t[1] !== ' ' }))
  return punkte.length > 1 ? punkte : []
}

const ohnePlan = (text: string): string =>
  text
    .replace(/^\s*[-*]\s+\[[ xX]\]\s+.+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

type Objekt = Record<string, unknown>
const istObjekt = (w: unknown): w is Objekt => typeof w === 'object' && w !== null && !Array.isArray(w)
const teile = (e: Objekt): Objekt[] => {
  const inhalt = istObjekt(e['message']) ? e['message']['content'] : null
  return Array.isArray(inhalt) ? inhalt.filter(istObjekt) : []
}

type Spuren = Pick<Lauf, 'schritte' | 'dateien' | 'abgelehnt' | 'aenderungen'>

/** Schritte, geänderte Dateien und Verbotenes aus einem Ereignis. Liefert dasselbe Objekt, wenn nichts dabei ist. */
export function deuteEreignis<T extends Spuren>(alt: T, ereignis: unknown, wurzel: string, textschritt = (text: string): string => text.trim()): T {
  if (!istObjekt(ereignis)) return alt
  const neu = { ...alt }
  const schritt = (s: Schritt): void => void (neu.schritte = [...neu.schritte, s])
  if (ereignis['type'] === 'assistant') {
    for (const t of teile(ereignis)) {
      if (t['type'] === 'text' && typeof t['text'] === 'string') {
        const text = textschritt(t['text'])
        if (text) schritt({ art: 'text', text })
      } else if (t['type'] === 'tool_use') {
        const eingabe = istObjekt(t['input']) ? t['input'] : {}
        const name = String(t['name'])
        const datei = ['Edit', 'Write', 'NotebookEdit'].includes(name) ? abOrdner(String(eingabe['file_path'] ?? eingabe['notebook_path'] ?? ''), wurzel) : ''
        schritt({ art: 'werkzeug', text: beschreibe(name, eingabe, wurzel), id: String(t['id']), ...(datei ? { datei } : {}) })
        const nachher = name === 'Edit' ? eingabe['new_string'] : name === 'Write' ? eingabe['content'] : undefined
        if (datei && typeof nachher === 'string') {
          const vorher = name === 'Edit' ? String(eingabe['old_string'] ?? '').slice(0, STELLE) : null
          neu.aenderungen = [...(neu.aenderungen ?? []), { datei, id: String(t['id']), vorher, nachher: nachher.slice(0, STELLE), drin: false }].slice(-STELLEN)
        }
      }
    }
    return neu
  }
  if (ereignis['type'] === 'user') {
    for (const t of teile(ereignis)) {
      if (t['type'] !== 'tool_result') continue
      const s = neu.schritte.find((x) => x.id === t['tool_use_id'])
      if (!s) continue
      if (t['is_error'] === true) neu.schritte = neu.schritte.map((x) => (x === s ? { ...x, daneben: true } : x))
      // Erst wenn es geklappt hat, zählt die Datei als geändert.
      else {
        if (s.datei && !neu.dateien.includes(s.datei)) neu.dateien = [...neu.dateien, s.datei]
        if (neu.aenderungen) neu.aenderungen = neu.aenderungen.map((x) => (x.id === s.id ? { ...x, drin: true } : x))
      }
    }
    return neu
  }
  if (ereignis['type'] === 'system' && ereignis['subtype'] === 'permission_denied') {
    const s = neu.schritte.find((x) => x.id === ereignis['tool_use_id'])
    const was = (s?.text ?? String(ereignis['tool_name'])).replace(befehlsvorsatz, '')
    if (s) neu.schritte = neu.schritte.map((x) => (x === s ? { ...x, daneben: true } : x))
    if (!neu.abgelehnt.includes(was)) neu.abgelehnt = [...neu.abgelehnt, was]
    return neu
  }
  return alt
}

/** Nimmt eine Zeile aus der Ausgabe von Claude Code auf. Unbekanntes ändert nichts. */
export function verarbeite(lauf: Lauf, ereignis: unknown, wurzel: string): Lauf {
  if (!istObjekt(ereignis)) return lauf
  if (ereignis['type'] === 'system' && ereignis['subtype'] === 'init') {
    return istSitzung(ereignis['session_id']) ? { ...lauf, sitzung: ereignis['session_id'] } : lauf
  }
  if (ereignis['type'] !== 'result') {
    let plan = lauf.plan
    const neu = deuteEreignis(lauf, ereignis, wurzel, (text) => {
      const gelesen = liesPlan(text)
      if (!gelesen.length) return text.trim()
      plan = gelesen
      return ohnePlan(text)
    })
    return neu === lauf ? lauf : { ...neu, plan, schritte: neu.schritte.slice(-SCHRITTE) }
  }
  const neu = { ...lauf, gemeldet: true }
  const text = typeof ereignis['result'] === 'string' ? ereignis['result'].trim() : ''
  if (ereignis['is_error'] === true || ereignis['subtype'] !== 'success') {
    neu.stand = 'fehler'
    neu.hinweis = text || String(ereignis['subtype'])
    return neu
  }
  neu.stand = rueckfrage.test(text) ? 'frage' : 'fertig'
  const plan = liesPlan(text)
  if (plan.length) neu.plan = plan
  neu.ergebnis = (plan.length ? ohnePlan(text) : text).replace(rueckfrage, '')
  // Die letzte Nachricht steht schon als Ergebnis da.
  if (neu.schritte.at(-1)?.art === 'text') neu.schritte = neu.schritte.slice(0, -1)
  return neu
}

/** Titel und Text der Mitteilung. null, wenn es nichts zu melden gibt */
export function mitteilung(lauf: Lauf): { titel: string; text: string } | null {
  const titel = ({ fertig: 'mitteilung.fertig', frage: 'mitteilung.frage', fehler: 'mitteilung.fehler' } as const)[lauf.stand as 'fertig']
  if (!titel) return null
  const schlicht = (x: string): string => x.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[*_`#]/g, '')
  const zeile = (lauf.stand === 'fehler' ? lauf.hinweis : lauf.ergebnis).split('\n').find((z) => z.trim()) ?? ''
  return { titel: t(titel), text: [kurz(schlicht(lauf.aufgabe), 80), kurz(schlicht(zeile), 140)].filter(Boolean).join('\n') }
}

/** Der letzte Schritt in einer Zeile, für die Aufgabe und die Projektliste */
export function geradeDran(lauf: Lauf): string {
  const s = lauf.schritte.at(-1)
  return s && s.art !== 'du' ? kurz(s.text.replace(/[*_`#]/g, ''), 80) : t('lauf.faengtAnKurz')
}

export const dauer = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`
}
