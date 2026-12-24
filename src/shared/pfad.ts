import type { Dateiart } from './schnittstelle'

/** Vergleichsform für Namen: Umlaute vereinheitlicht, Groß- und Kleinschreibung egal. */
export const normal = (text: string): string => text.normalize('NFC').toLowerCase()

export const dateiname = (pfad: string): string => pfad.slice(pfad.lastIndexOf('/') + 1)
export const ordnerVon = (pfad: string): string => pfad.slice(0, Math.max(0, pfad.lastIndexOf('/')))

export function endung(pfad: string): string {
  const name = dateiname(pfad)
  const punkt = name.lastIndexOf('.')
  return punkt > 0 ? name.slice(punkt + 1).toLowerCase() : ''
}

const bilder = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'])

export function dateiart(pfad: string): Dateiart {
  const e = endung(pfad)
  if (e === 'md') return pfad.toLowerCase().endsWith('.excalidraw.md') ? 'obsidian' : 'notiz'
  if (e === 'base' || e === 'canvas' || e === 'excalidraw') return 'obsidian'
  if (e === 'pdf') return 'pdf'
  return bilder.has(e) ? 'bild' : 'andere'
}

export const anzeigename = (pfad: string): string => dateiname(pfad).replace(/\.md$/i, '')
