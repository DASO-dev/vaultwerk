import type { Aufgabengruppe, Notiz } from './heute'
import { jahrPasst } from './jahr'
import type { Termin } from './termine'
import { sprache } from './sprache'

/** Eine Einstellung, die ein Plugin anbietet. Die App zeichnet das Feld und merkt sich den Wert. */
export interface Pluginfeld {
  id: string
  /** datum: JJJJ-MM-TT oder leer. schalter: "ja" oder leer */
  art: 'text' | 'datum' | 'schalter'
  name: string
  hinweis?: string
  vorgabe?: string
}

/** Was jedes Plugin über sich sagt, egal ob es mitgeliefert oder nachträglich installiert ist. */
export interface Plugin {
  /** Kleinbuchstaben, Ziffern und Bindestriche. Bei mitgelieferten Plugins heißt der Ordner genauso. */
  id: string
  name: () => string
  beschreibung: () => string
  /** Name aus bausteine/Symbol.tsx */
  symbol: string
  felder?: readonly Pluginfeld[]
  /** In welchen Sprachen der App es das Plugin gibt. Fehlt es, gilt es für alle. */
  sprachen?: readonly string[]
  /** Ordner im Vault, von denen es einen braucht. Ohne sie bleibt der Reiter weg. */
  ordner?: () => string[]
  /** Gilt, solange niemand etwas gewählt hat. Mitgelieferte sind an, sobald ihr Ordner da ist. */
  anfangsAn?: boolean
  /**
   * Mitgeliefert, steht aber in der Bibliothek und lässt sich holen und entfernen. Für Plugins, die nur wenige brauchen,
   * die aber mehr können müssen als ein abgeschottetes. Der Wert ist die Gruppe in der Bibliothek.
   */
  bibliothek?: string
  /** Nachträglich installiert. Läuft abgeschottet, siehe src/main/pluginraum.ts */
  fremd?: boolean

  // Ab hier nur für mitgelieferte Plugins. Installierte laufen abgeschottet und haben diese Haken nicht.

  /** Notizen, die das Plugin zusätzlich für die Startseite braucht */
  brauchtHeute?: (pfad: string) => boolean
  /** Eigene Aufgaben auf der Startseite. heute ist JJJJ-MM-TT. */
  gruppen?: (notizen: readonly Notiz[], heute: string) => Aufgabengruppe[]
  /** Eigene Termine auf der Startseite */
  termine?: (notizen: readonly Notiz[]) => Termin[]
}

export interface Pluginstand {
  /** Fehlt, solange niemand etwas gewählt hat */
  an?: boolean
  /** Aus der Bibliothek geholt und wieder entfernt. Die Einstellungen bleiben, falls es zurückkommt. */
  weg?: true
  werte?: Record<string, string>
}
export type Pluginstaende = Record<string, Pluginstand>

export const PLUGIN_ID = /^[a-z][a-z0-9-]{1,39}$/

const alle = new Map<string, Plugin>()
let staende: Pluginstaende = {}

export function registriere(plugin: Plugin): void {
  if (!PLUGIN_ID.test(plugin.id)) throw new Error(`Ungültige Kennung: ${plugin.id}`)
  alle.set(plugin.id, plugin)
}

export const meldeAb = (id: string): boolean => alle.delete(id)
/** Gibt es die Kennung schon, auch wenn das Plugin in dieser Sprache nicht erscheint? */
export const istVergeben = (id: string): boolean => alle.has(id)

/** Gilt für den offenen Vault. Hauptprozess und jedes Fenster setzen ihn beim Start. */
export function setzePluginstaende(neu: Pluginstaende): void {
  staende = neu
}
export const pluginstaende = (): Pluginstaende => staende

/** Alles, was es in der Sprache der App gibt, auch Ausgeschaltetes */
export const plugins = (): Plugin[] => [...alle.values()].filter((p) => p.sprachen?.includes(sprache()) ?? true)
/** Von Hand eingeschaltet, zum Beispiel aus der Bibliothek geholt. Dann zeigt es sich auch ohne seinen Ordner und hilft weiter. */
export const istGeholt = (id: string): boolean => staende[id]?.an === true && !staende[id].weg
/**
 * Was auf der Seite der Plugins steht. Mitgelieferte sind auf bestimmte Unterlagen zugeschnitten. Ohne deren Ordner
 * erscheinen sie erst, wenn jemand sie aus der Bibliothek holt.
 */
export const passendePlugins = (hatOrdner: (pfad: string) => boolean): Plugin[] =>
  plugins().filter((p) => p.fremd || (!staende[p.id]?.weg && (!p.ordner || istGeholt(p.id) || p.ordner().some(hatOrdner))))
/** Mitgelieferte Plugins, die in der Bibliothek stehen */
export const bibliotheksplugins = (): Plugin[] => plugins().filter((p) => p.bibliothek)
export const findePlugin = (id: string): Plugin | undefined => plugins().find((p) => p.id === id)
export const istAn = (p: Plugin): boolean => !staende[p.id]?.weg && (staende[p.id]?.an ?? p.anfangsAn ?? true)
export const aktivePlugins = (): Plugin[] => plugins().filter(istAn)

/** Wert einer Einstellung, sonst die Vorgabe des Plugins */
export const pluginwert = (id: string, feld: string): string =>
  staende[id]?.werte?.[feld] ?? alle.get(id)?.felder?.find((f) => f.id === feld)?.vorgabe ?? ''

/** Passt der Wert zum Feld? Ein ungültiges Datum wäre später schwer zu finden. */
export function passtZuFeld(feld: Pluginfeld, wert: unknown): wert is string {
  if (typeof wert !== 'string' || wert.length > 500 || /[\r\n]/.test(wert)) return false
  if (feld.art === 'schalter') return wert === '' || wert === 'ja'
  if (feld.art === 'text' || !wert) return true
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(wert)
  const d = t && new Date(Number(t[1]), Number(t[2]) - 1, Number(t[3]))
  return !!d && jahrPasst(wert) && d.getMonth() === Number(t![2]) - 1 && d.getDate() === Number(t![3])
}

/** Liest gemerkte Zustände. Unbekannte Plugins bleiben stehen, damit nach einem erneuten Installieren alles beim Alten ist. */
export function liesPluginstaende(roh: unknown): Pluginstaende {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return {}
  return Object.fromEntries(
    Object.entries(roh as Record<string, unknown>).flatMap(([id, wert]): [string, Pluginstand][] => {
      if (!PLUGIN_ID.test(id) || !wert || typeof wert !== 'object') return []
      const { an, weg, werte } = wert as { an?: unknown; weg?: unknown; werte?: unknown }
      const paare = werte && typeof werte === 'object' ? Object.entries(werte).filter((p): p is [string, string] => typeof p[1] === 'string') : []
      return [[id, { ...(typeof an === 'boolean' ? { an } : {}), ...(weg === true ? { weg: true as const } : {}), ...(paare.length ? { werte: Object.fromEntries(paare) } : {}) }]]
    })
  )
}
