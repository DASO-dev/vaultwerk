import { dateiname, ordnerVon } from '../../../shared/pfad'
import type { Eintrag } from '../../../shared/schnittstelle'

export interface Knoten {
  eintrag: Eintrag
  kinder: Knoten[]
}

const vergleich = new Intl.Collator('de', { numeric: true }).compare

/** Ordner zuerst, dann Dateien, jeweils alphabetisch mit Zahlen in richtiger Reihenfolge. */
export function baueBaum(eintraege: readonly Eintrag[]): Knoten[] {
  const wurzel: Knoten[] = []
  const nachPfad = new Map<string, Knoten>(eintraege.map((e) => [e.pfad, { eintrag: e, kinder: [] }]))
  for (const [pfad, knoten] of nachPfad) (nachPfad.get(ordnerVon(pfad))?.kinder ?? wurzel).push(knoten)

  const sortiere = (liste: Knoten[]): Knoten[] => {
    liste.sort(
      (a, b) =>
        Number(b.eintrag.art === 'ordner') - Number(a.eintrag.art === 'ordner') ||
        vergleich(dateiname(a.eintrag.pfad), dateiname(b.eintrag.pfad))
    )
    for (const k of liste) sortiere(k.kinder)
    return liste
  }
  return sortiere(wurzel)
}
