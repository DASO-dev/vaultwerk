import { anweisungIn, sprache } from './sprache'
import type { Ordnerfrage } from './vertrauen'
import { ausfuehrung, deuteEreignis, istSitzung, NOTIZ, type Lauf, type Schritt, OHNE_HOOKS } from './claudelauf'

/**
 * reden: ohne Code-Ordner. Claude sieht nur die Projektnotiz und darf im Internet suchen.
 * lesen: darf im Code-Ordner lesen. aendern: darf dort auch ändern, mit denselben Grenzen wie bei gesendeten Aufgaben.
 */
export const chatarten = ['reden', 'lesen', 'aendern'] as const
export type Chatart = (typeof chatarten)[number]

export interface Chatnachricht {
  von: 'du' | 'claude'
  text: string
  /** Millisekunden seit 1970 */
  zeit: number
  /** Nur bei Claude: was es bis zur Antwort gemacht hat */
  schritte?: Schritt[]
  dateien?: string[]
  /** Was Claude nicht durfte */
  abgelehnt?: string[]
  /** Warum keine Antwort kam */
  fehler?: string
}

export interface Chat {
  id: string
  /** Projektnotiz */
  projekt: string
  titel: string
  art: Chatart
  /** Wortlaut aus der Notiz, leer bei "reden" */
  ordner: string
  sitzung: string
  zuletzt: number
  /** Solange Claude antwortet, ist die letzte Nachricht seine und wächst noch. */
  laeuft: boolean
  /** Prüfsumme der Projektnotiz, wie Claude sie zuletzt bekommen hat */
  notizstand: string
  nachrichten: Chatnachricht[]
}

export type Chatergebnis = { art: 'gesendet'; id: string } | { art: 'fehler'; text: string } | Ordnerfrage
/** Ein geänderter Chat oder die Kennung eines gelöschten */
export type Chatmeldung = { chat: Chat } | { weg: string }

const SCHRITTE = 120
export const NACHRICHT = 20_000

/** Erste Zeile der ersten Nachricht, als Name in der Liste */
export function titelAus(text: string): string {
  const zeile = text.split('\n').find((z) => z.trim())?.replace(/\s+/g, ' ').trim() ?? ''
  return zeile.length > 60 ? `${zeile.slice(0, 59).trimEnd()}…` : zeile
}

export const chatArgumente = (art: Chatart, sitzung: string): string[] => [
  '-p',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
  // Keine verbundenen Dienste wie Datenbanken, Mail oder Kalender
  '--strict-mcp-config',
  ...OHNE_HOOKS,
  ...(art === 'aendern'
    ? ausfuehrung()
    : art === 'lesen'
      ? // Im eigenen Ordner braucht Lesen keine Freigabe. Ohne sie bleibt der Rest des Macs zu.
        ['--tools', 'Read,Glob,Grep,Skill', '--permission-mode', 'default', '--permission-prompts', 'none']
      : ['--tools', 'WebSearch', '--allowedTools', 'WebSearch', '--permission-prompts', 'none']),
  '--append-system-prompt',
  `${anweisungIn(sprache(), 'anweisung.chat')}\n${anweisungIn(sprache(), `anweisung.chat_${art}`)}`,
  ...(sitzung ? ['--resume', sitzung] : [])
]

/**
 * Die Projektnotiz geht nur mit, wenn Claude sie noch nicht kennt oder sie sich geändert hat.
 * wechsel: Was Claude ab jetzt darf. Sonst glaubt es weiter, was es am Anfang des Gesprächs gelesen hat.
 */
export function baueChateingabe(text: string, name: string, notiz: string | null, neu: boolean, wechsel: Chatart | null = null): string {
  if (wechsel) return `${anweisungIn(sprache(), 'anweisung.chatWechsel', { recht: anweisungIn(sprache(), `anweisung.chat_${wechsel}`) })}\n\n${baueChateingabe(text, name, notiz, neu)}`
  if (notiz === null) return text
  const w = (k: 'anweisung.chatNotiz' | 'anweisung.chatNotizNeu' | 'anweisung.gekuerzt'): string => anweisungIn(sprache(), k, { name })
  const inhalt = notiz.length > NOTIZ ? `${notiz.slice(0, NOTIZ)}\n${w('anweisung.gekuerzt')}` : notiz
  return `${w(neu ? 'anweisung.chatNotiz' : 'anweisung.chatNotizNeu')}\n<projektnotiz>\n${inhalt}\n</projektnotiz>\n\n${text}`
}

type Objekt = Record<string, unknown>
const istObjekt = (w: unknown): w is Objekt => typeof w === 'object' && w !== null && !Array.isArray(w)

export interface Chatstand {
  sitzung: string
  nachricht: Chatnachricht
  /** Text, der gerade entsteht. Er zählt erst, wenn Claude den Absatz beendet hat. */
  entsteht: string
  gemeldet: boolean
}

/** Nimmt eine Zeile aus der Ausgabe von Claude Code auf. Unbekanntes ändert nichts. */
export function verarbeiteChat(stand: Chatstand, ereignis: unknown, wurzel: string): Chatstand {
  if (!istObjekt(ereignis)) return stand
  if (ereignis['type'] === 'system' && ereignis['subtype'] === 'init') {
    return istSitzung(ereignis['session_id']) ? { ...stand, sitzung: ereignis['session_id'] } : stand
  }
  // Was Unteragenten sagen, gehört nicht ins Gespräch.
  if (typeof ereignis['parent_tool_use_id'] === 'string') return stand
  if (ereignis['type'] === 'stream_event') {
    const e = istObjekt(ereignis['event']) ? ereignis['event'] : {}
    if (e['type'] === 'message_start') return stand.entsteht ? { ...stand, entsteht: '' } : stand
    const d = istObjekt(e['delta']) ? e['delta'] : {}
    return d['type'] === 'text_delta' && typeof d['text'] === 'string' ? { ...stand, entsteht: stand.entsteht + d['text'] } : stand
  }
  const { nachricht } = stand
  if (ereignis['type'] === 'result') {
    const text = typeof ereignis['result'] === 'string' ? ereignis['result'].trim() : ''
    const schlecht = ereignis['is_error'] === true || ereignis['subtype'] !== 'success'
    const letzter = nachricht.schritte?.at(-1)
    // Die Antwort steht am Ende schon als letzter Schritt da.
    const schritte = letzter?.art === 'text' && !schlecht ? nachricht.schritte!.slice(0, -1) : (nachricht.schritte ?? [])
    return { ...stand, entsteht: '', gemeldet: true, nachricht: { ...nachricht, schritte, ...(schlecht ? { fehler: text || String(ereignis['subtype']) } : { text }) } }
  }
  const bisher = { schritte: nachricht.schritte ?? [], dateien: nachricht.dateien ?? [], abgelehnt: nachricht.abgelehnt ?? [] }
  const neu = deuteEreignis(bisher, ereignis, wurzel)
  if (neu === bisher) return stand
  const fertig = ereignis['type'] === 'assistant'
  return { ...stand, ...(fertig ? { entsteht: '' } : {}), nachricht: { ...nachricht, ...neu, schritte: neu.schritte.slice(-SCHRITTE) } }
}

/** Offene Kästchen in einer Antwort. Sie lassen sich als Aufgaben in die Notiz übernehmen. */
export const aufgabenIn = (text: string): string[] =>
  text
    .split(/^```.*$/m)
    .filter((_, i) => i % 2 === 0)
    .flatMap((teil) => [...teil.matchAll(/^\s*[-*]\s+\[ \]\s+(.+)$/gm)].map((t) => t[1]!.trim()))

/** Für Mitteilungen gilt eine Antwort wie eine fertige Aufgabe. */
export function alsLauf(chat: Chat): Lauf {
  const letzte = chat.nachrichten.at(-1)
  const davor = chat.nachrichten.at(-2)
  return {
    id: chat.id, projekt: chat.projekt, quelle: chat.projekt, zeile: 0, kern: '', aufgabe: chat.titel, zusatz: '', ordner: chat.ordner,
    stand: letzte?.fehler ? 'fehler' : 'fertig', beginn: davor?.zeit ?? chat.zuletzt, ende: letzte?.zeit ?? chat.zuletzt, sitzung: chat.sitzung,
    schritte: [], plan: [], dateien: letzte?.dateien ?? [], abgelehnt: [], ergebnis: letzte?.text ?? '', hinweis: letzte?.fehler ?? '', gemeldet: true
  }
}

/** Liest gemerkte Gespräche. Lief beim Beenden noch eine Antwort, ist sie jetzt abgebrochen. */
export function liesChats(roh: unknown, abgebrochen: string): Chat[] {
  if (!Array.isArray(roh)) return []
  return (roh as Chat[])
    .filter((c) => typeof c?.id === 'string' && typeof c.projekt === 'string' && chatarten.includes(c.art) && Array.isArray(c.nachrichten))
    .map((c) => {
      if (!c.laeuft) return c
      const letzte = c.nachrichten.at(-1)
      return { ...c, laeuft: false, nachrichten: letzte?.von === 'claude' ? [...c.nachrichten.slice(0, -1), { ...letzte, fehler: abgebrochen }] : c.nachrichten }
    })
}
