import { useSyncExternalStore } from 'react'
import {
  fuegeEin,
  inboxPfad,
  neuerBrainDump,
  nimmZurueck,
  platzFuer,
  zielFuer,
  type Einfuegung,
  type Gedanke,
  type Ziel
} from '../../../shared/einsortieren'
import { tagesnotizPfad } from '../../../shared/aufbau'
import { neueTagesnotiz } from '../../../shared/heute'
import { dokumente } from './dokumente'
import { t } from '../../../shared/sprache'

export interface Abgelegt extends Gedanke {
  zielname: string
  pfad: string
  einfuegung: Einfuegung | null
  /** zurueck: wieder herausgenommen. fehler: ließ sich nicht schreiben */
  stand: 'drin' | 'zurueck' | 'fehler'
}

export interface Nachricht {
  id: string
  text: string
  /** Millisekunden seit 1970 */
  zeit: number
  heute: string
  stand: 'laeuft' | 'fertig' | 'fehler'
  hinweis: string
  ablage: Abgelegt[]
  /** Ohne Claude in die Inbox gelegt */
  ungeordnet?: boolean
}

const SCHLUESSEL = 'braindump'
const HOECHSTENS = 60

function lade(): Nachricht[] {
  try {
    const wert: unknown = JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '[]')
    if (!Array.isArray(wert)) return []
    return (wert as Nachricht[]).map((n) =>
      // Wurde die App mittendrin beendet, ist nichts verloren: Der Text steht noch da.
      n.stand === 'laeuft' ? { ...n, stand: 'fehler', hinweis: t('dump.unterbrochen') } : n
    )
  } catch {
    return []
  }
}

/** Der Verlauf lebt außerhalb des Reiters. So läuft das Einsortieren weiter, wenn ein anderer Reiter offen ist. */
let nachrichten: Nachricht[] | null = null
const hoerer = new Set<() => void>()
const alle = (): Nachricht[] => (nachrichten ??= lade())

function setze(neu: Nachricht[]): void {
  nachrichten = neu.slice(-HOECHSTENS)
  localStorage.setItem(SCHLUESSEL, JSON.stringify(nachrichten))
  for (const h of hoerer) h()
}
const aendere = (id: string, teil: Partial<Nachricht>): void =>
  setze(alle().map((n) => (n.id === id ? { ...n, ...teil } : n)))
const aendereAblage = (id: string, nr: number, teil: Partial<Abgelegt>): void => {
  const n = alle().find((x) => x.id === id)
  if (n) aendere(id, { ablage: n.ablage.map((a, i) => (i === nr ? { ...a, ...teil } : a)) })
}

export const useDump = (): Nachricht[] =>
  useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, alle)

/** Tagesnotiz und Brain Dump entstehen bei Bedarf. Gibt es sie schon, lehnt das Speichern ab und nichts passiert. */
async function sorgeFuer(pfad: string, heute: string): Promise<void> {
  const text = pfad === inboxPfad() ? neuerBrainDump : pfad === tagesnotizPfad(heute) ? neueTagesnotiz(heute) : null
  if (text !== null && !(await window.dashboard.liesNotiz(pfad))) await window.dashboard.speichereNotiz(pfad, text, null)
}

async function legeAb(gedanke: Gedanke, ziele: readonly Ziel[], heute: string): Promise<Abgelegt> {
  const ziel = zielFuer(gedanke, ziele)
  const basis = { ...gedanke, ziel: ziel.id, zielname: ziel.name, pfad: ziel.pfad }
  let einfuegung: Einfuegung | null = null
  try {
    await sorgeFuer(ziel.pfad, heute)
    const ok = await dokumente.aendere(ziel.pfad, (text) => {
      const neu = fuegeEin(text, platzFuer(gedanke, ziel, heute))
      einfuegung = neu.einfuegung
      return neu.text
    })
    return { ...basis, einfuegung: ok ? einfuegung : null, stand: ok ? 'drin' : 'fehler' }
  } catch {
    return { ...basis, einfuegung: null, stand: 'fehler' }
  }
}

async function bearbeite(id: string, ziele: readonly Ziel[]): Promise<void> {
  const n = alle().find((x) => x.id === id)
  if (!n) return
  aendere(id, { stand: 'laeuft', hinweis: '', ablage: [] })
  const antwort = await window.dashboard
    .sortiere(n.text, [...ziele], n.heute)
    .catch(() => ({ art: 'fehler' as const, text: t('claude.startFehler') }))
  if (antwort.art === 'fehler') return aendere(id, { stand: 'fehler', hinweis: antwort.text })
  const ablage: Abgelegt[] = []
  // Nacheinander, damit die Reihenfolge in den Notizen stimmt
  for (const g of antwort.gedanken) ablage.push(await legeAb(g, ziele, n.heute))
  aendere(id, { stand: 'fertig', ablage })
}

export function sende(text: string, ziele: readonly Ziel[], heute: string): void {
  const n: Nachricht = { id: crypto.randomUUID(), text, zeit: Date.now(), heute, stand: 'laeuft', hinweis: '', ablage: [] }
  setze([...alle(), n])
  void bearbeite(n.id, ziele)
}

/** Wenn Claude fehlt, gleich ohne Umweg */
export function legeInInbox(text: string, ziele: readonly Ziel[], heute: string): void {
  const n: Nachricht = { id: crypto.randomUUID(), text, zeit: Date.now(), heute, stand: 'laeuft', hinweis: '', ablage: [] }
  setze([...alle(), n])
  void legeUngeordnetAb(n.id, ziele)
}

/** Nimmt einen Eintrag aus dem Verlauf, zum Beispiel weil sein Text wieder im Feld steht. */
export const entferne = (id: string): void => setze(alle().filter((n) => n.id !== id))

export const versucheNochmal = (id: string, ziele: readonly Ziel[]): void => void bearbeite(id, ziele)

/** Ohne Claude: jede Zeile als Punkt in den Brain Dump, zum späteren Sortieren */
export async function legeUngeordnetAb(id: string, ziele: readonly Ziel[]): Promise<void> {
  const n = alle().find((x) => x.id === id)
  if (!n) return
  const ablage: Abgelegt[] = []
  for (const zeile of n.text.split('\n').map((z) => z.trim()).filter(Boolean)) {
    ablage.push(await legeAb({ ziel: 'inbox', art: 'idee', text: zeile.replace(/^[-*+]\s+/, ''), datum: '', uhrzeit: '' }, ziele, n.heute))
  }
  aendere(id, { stand: 'fertig', hinweis: '', ablage, ungeordnet: true })
}

async function nimmHeraus(a: Abgelegt): Promise<boolean> {
  const { einfuegung } = a
  if (!einfuegung) return false
  let kopfBleibt = false
  const ok = await dokumente.aendere(a.pfad, (text) => {
    const neu = nimmZurueck(text, einfuegung)
    kopfBleibt = !!neu?.kopfBleibt
    return neu && neu.text
  })
  if (ok && kopfBleibt) uebergibKopf(a, einfuegung)
  return ok
}

/** Ein anderer Eintrag unter derselben Überschrift räumt sie später mit weg. */
function uebergibKopf(a: Abgelegt, { abschnitt, kopf }: Einfuegung): void {
  let gefunden = false
  setze(
    alle().map((n) => ({
      ...n,
      ablage: n.ablage.map((b) => {
        if (gefunden || b === a || b.stand !== 'drin' || b.pfad !== a.pfad || b.einfuegung?.abschnitt !== abschnitt) return b
        gefunden = true
        return { ...b, einfuegung: { ...b.einfuegung, kopf } }
      })
    }))
  )
}

/** false, wenn die Zeile inzwischen geändert wurde. Dann bleibt sie stehen. */
export async function macheRueckgaengig(id: string, nr: number): Promise<boolean> {
  const a = alle().find((x) => x.id === id)?.ablage[nr]
  if (!a || a.stand !== 'drin' || !(await nimmHeraus(a))) return false
  aendereAblage(id, nr, { stand: 'zurueck', einfuegung: null })
  return true
}

/** Legt einen Gedanken woanders ab. Erst wenn er dort steht, verschwindet er am alten Ort. */
export async function verschiebe(id: string, nr: number, zielId: string, ziele: readonly Ziel[]): Promise<boolean> {
  const n = alle().find((x) => x.id === id)
  const a = n?.ablage[nr]
  if (!n || !a) return false
  // Erlebtes und Termine ohne passendes Ziel würden sonst wieder in der Tagesnotiz landen.
  const ziel = ziele.find((z) => z.id === zielId)
  const passt = ziel?.art === 'heute' || (a.art === 'termin' && ziel?.art === 'projekt')
  const text = a.art === 'termin' && !passt ? [a.datum, a.uhrzeit, a.text].filter(Boolean).join(' ') : a.text
  const art = (a.art === 'erlebt' || a.art === 'termin') && !passt ? 'idee' : a.art
  const neu = await legeAb({ ziel: zielId, art, text, datum: a.datum, uhrzeit: a.uhrzeit }, ziele, n.heute)
  if (neu.stand !== 'drin') return false
  const weg = a.stand !== 'drin' || (await nimmHeraus(a))
  aendereAblage(id, nr, neu)
  return weg
}

export const leereVerlauf = (): void => setze(alle().filter((n) => n.stand === 'laeuft'))
