import type { MouseEvent } from 'react'
import { anzeigename, dateiname } from '../../../shared/pfad'
import type { Dateiart } from '../../../shared/schnittstelle'
import type { Knoten } from '../zustand/baum'
import { Symbol } from './Symbol'
import { t } from '../../../shared/sprache'

const symbole = { notiz: 'notizen', bild: 'bild', pdf: 'pdf', obsidian: 'datei', andere: 'datei' } as const satisfies Record<
  Exclude<Dateiart, 'ordner'>,
  string
>

interface Eigenschaften {
  knoten: Knoten[]
  aktiv: string | undefined
  offen: ReadonlySet<string>
  schalte: (ordner: string) => void
  oeffne: (pfad: string, neuerTab: boolean) => void
  tiefe?: number
}

export function Ordnerbaum({ tiefe = 0, ...e }: Eigenschaften) {
  return (
    <ul className="baum">
      {e.knoten.map(({ eintrag, kinder }) => {
        const { pfad, art } = eintrag
        const auf = e.offen.has(pfad)
        const einzug = { paddingLeft: 8 + tiefe * 14 }
        return (
          <li key={pfad}>
            {art === 'ordner' ? (
              <button className="ast" style={einzug} aria-expanded={auf} title={dateiname(pfad)} onClick={() => e.schalte(pfad)}>
                <Symbol name="rechts" groesse={14} />
                <span>{dateiname(pfad)}</span>
              </button>
            ) : (
              <button
                className="blatt"
                style={einzug}
                aria-current={pfad === e.aktiv ? 'page' : undefined}
                title={dateiname(pfad)}
                onClick={(m: MouseEvent) => e.oeffne(pfad, m.metaKey)}
              >
                <Symbol name={symbole[art]} groesse={15} />
                <span>{anzeigename(pfad)}</span>
              </button>
            )}
            {auf && kinder.length > 0 && <Ordnerbaum {...e} knoten={kinder} tiefe={tiefe + 1} />}
            {auf && !kinder.length && (
              <p className="leise baum-leer" style={{ paddingLeft: 30 + tiefe * 14 }}>
                {t('ordnerbaum.leer')}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
