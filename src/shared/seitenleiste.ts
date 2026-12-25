import { aufbau } from './aufbau'
import { findePlugin, PLUGIN_ID, plugins, aktivePlugins, istGeholt } from './plugins'
import { t } from './sprache'
import { kernreiter, type Kernreiter, type Pluginreiter, type Reiter } from './schnittstelle'

/** Alles, was links steht: die Reiter und die zwei Fenster, die sich darüberlegen */
export type Leisteneintrag = Reiter | 'suche' | 'einstellungen'

const VORSATZ = 'plugin:'
export const pluginreiter = (id: string): Pluginreiter => `${VORSATZ}${id}`
/** Kennung des Plugins, zu dem ein Reiter gehört. Leer bei den festen Reitern */
export const pluginVon = (e: string): string => (e.startsWith(VORSATZ) ? e.slice(VORSATZ.length) : '')

/** Feste Reiter und die aller Plugins, auch der ausgeschalteten */
export const reiterListe = (): Reiter[] => {
  const [heute, ...rest] = kernreiter
  // Mitgelieferte stehen gleich unter „Heute“, installierte hinter den festen Reitern.
  const von = (fremd: boolean): Reiter[] => plugins().filter((p) => !!p.fremd === fremd).map((p) => pluginreiter(p.id))
  const [notizen, erweiterungen] = [rest.at(-2)!, rest.at(-1)!]
  return [heute, 'alle', ...von(false), ...rest.slice(1, -2), ...von(true), notizen, erweiterungen]
}
export const eintragListe = (): Leisteneintrag[] => [...reiterListe(), 'suche', 'einstellungen']

export interface Ordnung {
  oben: Leisteneintrag[]
  unten: Leisteneintrag[]
}
export type Zone = keyof Ordnung

export const eintragName = (eintrag: Leisteneintrag): string =>
  pluginVon(eintrag) ? (findePlugin(pluginVon(eintrag))?.name() ?? pluginVon(eintrag)) : t(`leiste.${eintrag as Exclude<Leisteneintrag, Pluginreiter>}`)
export const eintragSymbol = (eintrag: Leisteneintrag): string =>
  pluginVon(eintrag) ? (findePlugin(pluginVon(eintrag))?.symbol ?? 'plugin') : eintrag === 'einstellungen' ? 'regler' : eintrag

export const standardOrdnung = (): Ordnung => ({
  oben: reiterListe().filter((r) => r !== 'notizen' && r !== 'erweiterungen'),
  unten: ['suche', 'erweiterungen', 'einstellungen', 'notizen']
})

export const istReiter = (e: string): e is Reiter => (kernreiter as readonly string[]).includes(e) || PLUGIN_ID.test(pluginVon(e))

/**
 * Liest eine gemerkte Ordnung. Unbekanntes und Doppeltes fällt weg, Fehlendes kommt an seinen üblichen Platz. So
 * taucht auch ein Reiter auf, den es beim Merken noch gar nicht gab. Plugins, die gerade fehlen, behalten ihren Platz.
 */
export function liesOrdnung(roh: unknown): Ordnung {
  const { oben, unten } = (roh ?? {}) as Partial<Record<Zone, unknown>>
  const gesehen = new Set<Leisteneintrag>()
  const nimm = (liste: unknown): Leisteneintrag[] =>
    (Array.isArray(liste) ? liste : [])
      // Bis Version 1.25.0 war Ausbildung ein fester Reiter.
      .map((e: unknown) => (e === 'ausbildung' ? pluginreiter(e) : e))
      .filter((e): e is Leisteneintrag => {
        if (typeof e !== 'string' || !(istReiter(e) || e === 'suche' || e === 'einstellungen') || gesehen.has(e)) return false
        gesehen.add(e)
        return true
      })
  const ordnung: Ordnung = { oben: nimm(oben), unten: nimm(unten) }
  const standard = standardOrdnung()
  for (const zone of ['oben', 'unten'] as const) {
    ordnung[zone].push(...standard[zone].filter((e) => !gesehen.has(e)))
  }
  return ordnung
}

/** Welche Ordner ein Reiter braucht, einer davon reicht. Ohne sie bliebe er leer. */
export function reiterOrdner(reiter: Reiter): string[] | null {
  const { inbox, projekte, bereiche, ressourcen, tagesnotizen, weitere } = aufbau()
  const plugin = pluginVon(reiter)
  if (plugin && istGeholt(plugin)) return null
  if (plugin) return findePlugin(plugin)?.ordner?.().filter(Boolean) ?? null
  const alle: Partial<Record<Kernreiter, string[]>> = {
    heute: [tagesnotizen, projekte, inbox],
    projekte: [projekte, ...weitere.map((w) => w.notiz)],
    dump: [inbox],
    graph: [projekte, bereiche, ressourcen, ...weitere.map((w) => w.notiz)]
  }
  return alle[reiter as Kernreiter]?.filter(Boolean) ?? null
}

/** Reiter, für die es im Vault die Ordner gibt. Die Notizen gehen immer. */
let mehrere = false
/** Der Reiter „Alle Vaults“ erscheint erst ab dem zweiten Vault. */
export const setzeMehrereVaults = (ja: boolean): void => void (mehrere = ja)

export const moeglicheReiter = (hatOrdner: (pfad: string) => boolean): Reiter[] =>
  reiterListe().filter((r) => (r !== 'alle' || mehrere) && (!pluginVon(r) || aktivePlugins().some((p) => p.id === pluginVon(r))) && (reiterOrdner(r)?.some(hatOrdner) ?? true))

export const nurSichtbare = (ordnung: Ordnung, reiter: readonly Reiter[]): Ordnung => {
  const zeige = (e: Leisteneintrag): boolean => !istReiter(e) || reiter.includes(e)
  return { oben: ordnung.oben.filter(zeige), unten: ordnung.unten.filter(zeige) }
}

/** Setzt ausgeblendete Einträge nach dem Umsortieren wieder hinter ihren alten Nachbarn. */
export function mitVersteckten(alt: Ordnung, neu: Ordnung): Ordnung {
  const ergebnis: Ordnung = { oben: [...neu.oben], unten: [...neu.unten] }
  const zoneVon = (e: Leisteneintrag): Zone | undefined => (['oben', 'unten'] as const).find((z) => ergebnis[z].includes(e))
  for (const zone of ['oben', 'unten'] as const) {
    alt[zone].forEach((e, i) => {
      if (zoneVon(e)) return
      const davor = alt[zone].slice(0, i).reverse().find(zoneVon)
      const ziel = (davor && zoneVon(davor)) ?? zone
      ergebnis[ziel].splice(davor ? ergebnis[ziel].indexOf(davor) + 1 : 0, 0, e)
    })
  }
  return ergebnis
}

/** Setzt einen Eintrag an eine Stelle. Die Stelle zählt ohne den Eintrag selbst. */
export function verschiebe(ordnung: Ordnung, eintrag: Leisteneintrag, zone: Zone, stelle: number): Ordnung {
  const neu: Ordnung = { oben: ordnung.oben.filter((e) => e !== eintrag), unten: ordnung.unten.filter((e) => e !== eintrag) }
  neu[zone].splice(Math.max(0, Math.min(neu[zone].length, stelle)), 0, eintrag)
  return neu
}

/** Einen Schritt nach oben (-1) oder unten (1), am Rand geht es in den anderen Block. */
export function ruecke(ordnung: Ordnung, eintrag: Leisteneintrag, schritt: -1 | 1): Ordnung {
  const zone: Zone = ordnung.oben.includes(eintrag) ? 'oben' : 'unten'
  const stelle = ordnung[zone].indexOf(eintrag) + schritt
  if (stelle >= 0 && stelle < ordnung[zone].length) return verschiebe(ordnung, eintrag, zone, stelle)
  if (zone === 'oben' && schritt === 1) return verschiebe(ordnung, eintrag, 'unten', 0)
  if (zone === 'unten' && schritt === -1) return verschiebe(ordnung, eintrag, 'oben', ordnung.oben.length)
  return ordnung
}

/** Reiter in der Reihenfolge von oben nach unten. Danach richten sich Cmd + 1, 2, 3 und so weiter. */
export const reiterFolge = (ordnung: Ordnung): Reiter[] => [...ordnung.oben, ...ordnung.unten].filter(istReiter)

export interface Kasten {
  id: Leisteneintrag
  zone: Zone
  /** Oberkante und Höhe beim Beginn des Ziehens */
  y: number
  h: number
}

/** Wo der gezogene Eintrag landen würde, wenn seine Mitte auf dieser Höhe liegt */
export function zielBei(kaesten: readonly Kasten[], eintrag: Leisteneintrag, mitte: number): { zone: Zone; stelle: number } {
  const andere = kaesten.filter((k) => k.id !== eintrag)
  const oben = andere.filter((k) => k.zone === 'oben')
  const unten = andere.filter((k) => k.zone === 'unten')
  const alleOben = kaesten.filter((k) => k.zone === 'oben')
  const alleUnten = kaesten.filter((k) => k.zone === 'unten')
  const ende = Math.max(-Infinity, ...alleOben.map((k) => k.y + k.h))
  const anfang = Math.min(Infinity, ...alleUnten.map((k) => k.y))
  // Die Mitte der Lücke trennt die Blöcke. Ist einer leer, entscheidet der Abstand zum anderen.
  const grenze = Number.isFinite(ende) && Number.isFinite(anfang) ? (ende + anfang) / 2 : Number.isFinite(ende) ? ende + 60 : anfang - 60
  const zone: Zone = mitte < grenze ? 'oben' : 'unten'
  const reihe = zone === 'oben' ? oben : unten
  return { zone, stelle: reihe.filter((k) => k.y + k.h / 2 < mitte).length }
}

/** Neue Oberkanten nach dem Umsortieren. Der obere Block wächst nach unten, der untere hängt am unteren Rand. */
export function neueLagen(kaesten: readonly Kasten[], ordnung: Ordnung, abstand: number): Map<Leisteneintrag, number> {
  const nach = new Map(kaesten.map((k) => [k.id, k]))
  const lagen = new Map<Leisteneintrag, number>()
  const start = Math.min(...kaesten.filter((k) => k.zone === 'oben').map((k) => k.y))
  let y = Number.isFinite(start) ? start : 0
  for (const e of ordnung.oben) {
    lagen.set(e, y)
    y += nach.get(e)!.h + abstand
  }
  const ende = Math.max(...kaesten.filter((k) => k.zone === 'unten').map((k) => k.y + k.h))
  let u = Number.isFinite(ende) ? ende : y
  for (const e of [...ordnung.unten].reverse()) {
    u -= nach.get(e)!.h
    lagen.set(e, u)
    u -= abstand
  }
  return lagen
}
