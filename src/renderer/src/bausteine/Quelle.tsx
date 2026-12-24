import { t } from '../../../shared/sprache'

export type Oeffne = (pfad: string, neuerTab: boolean) => void

/** Name einer Notiz, ein Klick öffnet sie */
export function Quelle({ name, pfad, oeffne }: { name: string; pfad: string; oeffne: Oeffne }) {
  return (
    <button className="quelle" title={t('heute.notizOeffnen')} onClick={(e) => oeffne(pfad, e.metaKey)}>
      {name}
    </button>
  )
}
