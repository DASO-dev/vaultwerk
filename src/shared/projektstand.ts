import { istAbgeschlossen, naechsterSchritt, type Projekt } from './projekte'

/** Kurzfassung eines Projekts fürs iPhone */
export interface Stand {
  name: string
  status: string
  etappen: number
  fertig: number
  offen: number
  naechstes: string
}

export const kuerze = (text: string, laenge: number): string => (text.length > laenge ? `${text.slice(0, laenge - 1).trimEnd()}…` : text)
/** Ohne Zeichen aus Markdown und mit lesbaren Links */
export const schlicht = (text: string): string => text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/[*_`#]/g, '')

/** Alle laufenden Projekte in der Reihenfolge der App */
export const baueStaende = (projekte: readonly Projekt[]): Stand[] =>
  projekte
    .filter((p) => !istAbgeschlossen(p))
    .map((p) => ({
      name: p.name,
      status: p.status,
      etappen: p.etappen.length,
      fertig: p.etappen.filter((e) => e.fertig).length,
      offen: p.kaestchen.offen - p.spaeter.filter((a) => !a.erledigt).length,
      naechstes: kuerze(schlicht(naechsterSchritt(p)), 120)
    }))
