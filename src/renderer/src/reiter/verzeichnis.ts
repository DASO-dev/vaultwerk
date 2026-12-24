import type { ComponentType } from 'react'
import type { Reiter } from '../../../shared/schnittstelle'
import { findePlugin } from '../../../shared/plugins'
import { pluginreiter, pluginVon } from '../../../shared/seitenleiste'
import { fremdansicht } from './Fremdansicht'
import type { Oeffne } from '../bausteine/Quelle'
import type { NotizKontext } from '../notiz/kontext'
import type { BeiLink } from '../zustand/links'
import type { Vault } from '../zustand/vault'
import type { NotizenZustand } from './notizen/Notizen'

/** Was die App jedem Reiter mitgibt */
export interface Reitereigenschaften {
  vault: Vault
  /** Nur für die Vorschau: fester Zeitpunkt, sonst null */
  zeit: Date | null
  /** Öffnet eine Notiz */
  oeffne: Oeffne
  /** Folgt einem Wikilink aus einem Text */
  beiLink: BeiLink
  /** Zeigt kurz einen Satz am unteren Rand */
  melde: (hinweis: string) => void
  zuReiter: (reiter: Reiter) => void
  /** Reiter, die gerade in der Seitenleiste stehen */
  sichtbar: readonly Reiter[]
  /** Öffnet die Seite eines Projekts, pfad ist seine Notiz */
  zuProjekt: (pfad: string) => void
  notizen: NotizenZustand
}

export interface Heutekarteneigenschaften {
  /** Alle Notizen, die die Startseite liest */
  texte: ReadonlyMap<string, string>
  jetzt: Date
  kontext: NotizKontext
  /** Öffnet den Reiter des Plugins */
  zumReiter: () => void
}

/** Das meldet jeder Reiter in seiner Datei reiter.tsx an, ein Plugin in ansicht.tsx. */
export interface Reiteransicht {
  Ansicht: ComponentType<Reitereigenschaften>
  /** Füllt die ganze Fläche und scrollt selbst */
  voll?: boolean
  /** Nur für Plugins: eine Karte auf der Startseite */
  Heutekarte?: ComponentType<Heutekarteneigenschaften>
}

type Datei = { default: Reiteransicht }
const ordnername = (pfad: string): string => pfad.split('/').at(-2)!
const ansichten = new Map<string, Reiteransicht>([
  ...Object.entries(import.meta.glob<Datei>('./*/reiter.tsx', { eager: true })).map(([p, d]): [string, Reiteransicht] => [ordnername(p), d.default]),
  ...Object.entries(import.meta.glob<Datei>('../../../plugins/*/ansicht.tsx', { eager: true })).map(([p, d]): [string, Reiteransicht] => [pluginreiter(ordnername(p)), d.default])
])

export function findeAnsicht(reiter: Reiter): Reiteransicht | undefined {
  const id = pluginVon(reiter)
  if (id && !ansichten.has(reiter) && findePlugin(id)?.fremd) ansichten.set(reiter, fremdansicht(id))
  return ansichten.get(reiter)
}

/** Karten auf der Startseite, in der Reihenfolge der Seitenleiste */
export const heutekarten = (sichtbar: readonly Reiter[]): { reiter: Reiter; Karte: ComponentType<Heutekarteneigenschaften> }[] =>
  sichtbar.flatMap((reiter) => {
    const Karte = pluginVon(reiter) && ansichten.get(reiter)?.Heutekarte
    return Karte ? [{ reiter, Karte }] : []
  })
