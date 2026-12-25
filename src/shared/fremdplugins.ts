import { PLUGIN_ID, type Plugin, type Pluginfeld } from './plugins'
import { sprache } from './sprache'

/** Was ein installiertes Plugin mit Notizen darf. Internet gibt es für Plugins nie, danach lässt sich nicht fragen. */
export const rechte = ['notes.read', 'notes.write'] as const
export type Recht = (typeof rechte)[number]

export type Uebersetzt = string | Record<string, string>

/** Inhalt von plugin.json. Englische Namen, weil auch andere Plugins schreiben. */
export interface Manifest {
  id: string
  name: Uebersetzt
  description: Uebersetzt
  version: string
  author: string
  icon: string
  /** Gruppe in der Bibliothek, zum Beispiel "focus" */
  category: string
  /** Kleinste Version von Vaultwerk, mit der es läuft */
  minApp: string
  permissions: Recht[]
  settings: { id: string; type: 'text' | 'date' | 'switch'; name: Uebersetzt; hint?: Uebersetzt; default?: string }[]
}

export interface Plugindatei {
  pfad: string
  /** base64, weil Bilder und Schriften dabei sein können */
  inhalt: string
}

/** Ein Plugin, das jemand hinzufügen will: gelesen, geprüft, aber noch nicht installiert */
export interface Pluginpaket {
  manifest: Manifest
  dateien: Plugindatei[]
}

export type Pluginquelle = 'bibliothek' | 'ordner' | 'link'

export interface InstalliertesPlugin {
  manifest: Manifest
  quelle: Pluginquelle
}

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/
const FELD = /^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/

export function liesText(wert: unknown, laenge: number): Uebersetzt | null {
  const zeile = (x: unknown): string => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, laenge) : '')
  if (typeof wert === 'string') return zeile(wert) || null
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return null
  const paare = Object.entries(wert).flatMap(([k, v]): [string, string][] => (/^[a-z]{2}$/.test(k) && zeile(v) ? [[k, zeile(v)]] : []))
  return paare.length ? Object.fromEntries(paare) : null
}
export const uebersetzt = (wert: Uebersetzt): string => (typeof wert === 'string' ? wert : (wert[sprache()] ?? wert['en'] ?? Object.values(wert)[0] ?? ''))

/** null, wenn die Datei nicht vollständig oder nicht erlaubt ist. Unbekannte Rechte machen sie ungültig, nicht unsichtbar. */
export function liesManifest(roh: unknown): Manifest | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null
  const r = roh as Record<string, unknown>
  const name = liesText(r['name'], 40)
  const description = liesText(r['description'], 300)
  if (typeof r['id'] !== 'string' || !PLUGIN_ID.test(r['id']) || !name || !description) return null
  if (typeof r['version'] !== 'string' || !VERSION.test(r['version'])) return null
  const verlangt = r['permissions'] ?? []
  if (!Array.isArray(verlangt) || verlangt.some((x) => !rechte.includes(x as Recht))) return null
  const felder = r['settings'] ?? []
  if (!Array.isArray(felder) || felder.length > 20) return null
  const settings = (felder as Record<string, unknown>[]).flatMap((f): Manifest['settings'] => {
    const n = liesText(f?.['name'], 60)
    const hint = liesText(f?.['hint'], 200)
    if (!n || typeof f['id'] !== 'string' || !FELD.test(f['id']) || !['text', 'date', 'switch'].includes(String(f['type']))) return []
    return [{ id: f['id'], type: f['type'] as 'text', name: n, ...(hint ? { hint } : {}), ...(typeof f['default'] === 'string' ? { default: f['default'].slice(0, 500) } : {}) }]
  })
  if (settings.length !== felder.length) return null
  return {
    id: r['id'],
    name,
    description,
    version: r['version'],
    author: typeof r['author'] === 'string' ? r['author'].replace(/\s+/g, ' ').trim().slice(0, 60) : '',
    icon: typeof r['icon'] === 'string' ? r['icon'].slice(0, 30) : 'plugin',
    category: typeof r['category'] === 'string' && /^[a-z]{1,20}$/.test(r['category']) ? r['category'] : '',
    minApp: typeof r['minApp'] === 'string' && VERSION.test(r['minApp']) ? r['minApp'] : '1.0.0',
    // Immer in derselben Reihenfolge, damit sich zwei Fassungen vergleichen lassen
    permissions: rechte.filter((x) => verlangt.includes(x)),
    settings
  }
}

const feldart = { text: 'text', date: 'datum', switch: 'schalter' } as const

/** So steht ein installiertes Plugin neben den mitgelieferten. In jedem Vault beginnt es ausgeschaltet. */
export const alsPlugin = (m: Manifest): Plugin => ({
  id: m.id,
  name: () => uebersetzt(m.name),
  beschreibung: () => uebersetzt(m.description),
  symbol: m.icon,
  anfangsAn: false,
  fremd: true,
  felder: m.settings.map((s): Pluginfeld => ({ id: s.id, art: feldart[s.type], name: uebersetzt(s.name), ...(s.hint ? { hinweis: uebersetzt(s.hint) } : {}), ...(s.default ? { vorgabe: s.default } : {}) }))
})

/** Ist a neuer als b? */
export function istNeuer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number)) as [number[], number[]]
  const i = x.findIndex((n, k) => n !== (y[k] ?? 0))
  return i >= 0 && x[i]! > (y[i] ?? 0)
}

/** Nur harmlose Dateiarten. Der Typ bestimmt, wie das Plugin sie laden darf. */
export const plugintypen: Record<string, string> = {
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  woff2: 'font/woff2',
  md: 'text/plain',
  txt: 'text/plain'
}
export const PLUGINDATEIEN = 100
export const PLUGINGROESSE = 5_000_000

/** Relativer Pfad ohne Tricks und mit erlaubter Endung */
export const istPluginpfad = (pfad: string): boolean =>
  pfad.length <= 200 && /^[\w][\w.-]*(?:\/[\w][\w.-]*)*$/.test(pfad) && !pfad.includes('..') && (pfad.split('.').at(-1)!.toLowerCase() in plugintypen)

/** Welche Rechte in der neuen Fassung dazukommen */
export const neueRechte = (alt: readonly Recht[], neu: readonly Recht[]): Recht[] => neu.filter((r) => !alt.includes(r))
