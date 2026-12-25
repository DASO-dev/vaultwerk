import { Facet } from '@codemirror/state'
import type { Aufloesung } from '../../../shared/links'

/** Was die Darstellung über den Rest des Vaults wissen muss. */
export interface NotizKontext {
  aufloesen: (ziel: string) => Aufloesung
  /** Änderungszeit, damit geänderte Bilder neu geladen werden */
  stand: (pfad: string) => number
  /** Alle verlinkbaren Dateien */
  dateien: () => string[]
}

export const notizKontext = Facet.define<NotizKontext, NotizKontext>({
  combine: (werte) => werte[0] ?? { aufloesen: () => ({ art: 'fehlt' }), stand: () => 0, dateien: () => [] }
})

/** Die Notiz selbst, für Links wie "../Work/Tools.md" */
export const notizpfad = Facet.define<string, string>({ combine: (werte) => werte[0] ?? '' })

export const bildadresse = (pfad: string, stand: number): string =>
  `vault://datei/${pfad.split('/').map(encodeURIComponent).join('/')}?v=${Math.round(stand)}`
