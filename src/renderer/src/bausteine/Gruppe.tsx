import { Fragment, useCallback, useState } from 'react'
import type { Aufgabe } from '../../../shared/aufgaben'
import type { Aufgabengruppe } from '../../../shared/heute'
import { t } from '../../../shared/sprache'
import type { NotizKontext } from '../notiz/kontext'
import type { SetzeHaken } from '../zustand/haken'
import { Laufzeile } from '../reiter/projekte/Claudelauf'
import { Abhaken } from './Abhaken'
import { Aufgabenwahl, type Claudezugang } from './Aufgabenwahl'
import { Inline } from './Inline'
import { Quelle, type Oeffne } from './Quelle'

/** So viele Aufgaben zeigt eine Gruppe, der Rest ist aufklappbar. */
const KURZ = 5

const kennung = (a: Aufgabe): string => `${a.pfad} ${a.zeile} ${a.kern}`

interface Eigenschaften {
  gruppe: Aufgabengruppe
  kontext: NotizKontext
  oeffne: Oeffne
  setze: SetzeHaken
  /** Nur in Projekten mit Code-Ordner */
  claude?: Claudezugang | undefined
  /** Zeigt auch lange Listen ganz, zum Beispiel nach dem Hinzufügen am Ende */
  ganz?: boolean
}

export function Gruppe({ gruppe, kontext, oeffne, setze, claude, ganz = false }: Eigenschaften) {
  const [alle, setAlle] = useState(false)
  /** Angeklickte Aufgaben. Gemerkt wird der Wortlaut, die Notiz kann sich jederzeit ändern. */
  const [auswahl, setAuswahl] = useState<ReadonlySet<string>>(new Set())
  const schliesse = useCallback(() => setAuswahl(new Set()), [])
  const { aufgaben } = gruppe
  const offene = aufgaben.filter((a) => !a.erledigt)
  const gewaehlt = claude ? offene.filter((a) => auswahl.has(kennung(a))) : []
  const schalte = (a: Aufgabe): void => {
    const neu = new Set(gewaehlt.map(kennung))
    if (!neu.delete(kennung(a))) neu.add(kennung(a))
    setAuswahl(neu)
  }
  const kurz = !alle && !ganz && aufgaben.length > KURZ + 1
  return (
    <div className="gruppe">
      <h3>
        <Quelle name={gruppe.name} pfad={gruppe.pfad} oeffne={oeffne} />
      </h3>
      {(kurz ? aufgaben.slice(0, KURZ) : aufgaben).map((a) => {
        const id = kennung(a)
        const lauf = claude && !a.erledigt ? claude.lauf(a) : undefined
        return (
          <Fragment key={id}>
            <Abhaken
              erledigt={a.erledigt}
              setze={(an) => setze(a.pfad, a, an)}
              {...(claude ? { wahl: { offen: auswahl.has(id), schalte: () => schalte(a) } } : {})}
            >
              <Inline text={a.text} kontext={kontext} />
            </Abhaken>
            {lauf && <Laufzeile lauf={lauf} />}
          </Fragment>
        )
      })}
      {kurz && (
        <button className="mehr" onClick={() => setAlle(true)}>
          {t('heute.weitere', { n: aufgaben.length - KURZ })}
        </button>
      )}
      {claude && gewaehlt.length > 0 && (
        <Aufgabenwahl
          gewaehlt={gewaehlt}
          offen={offene.length}
          claude={claude}
          schliesse={schliesse}
          waehleAlle={() => {
            setAlle(true)
            setAuswahl(new Set(offene.map(kennung)))
          }}
          erledige={async (liste) => {
            for (const a of liste) await setze(a.pfad, a, true)
          }}
        />
      )}
    </div>
  )
}
