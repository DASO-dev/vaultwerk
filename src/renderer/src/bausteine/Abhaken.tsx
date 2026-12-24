import { useEffect, useState, type ReactNode } from 'react'
import { Symbol } from './Symbol'

interface Eigenschaften {
  children: ReactNode
  erledigt: boolean
  /** Schreibt in die Notiz. false, wenn es nicht geklappt hat. */
  setze: (erledigt: boolean) => Promise<boolean>
  /** Gibt es mehr Möglichkeiten als Abhaken, wählt der Klick eine offene Aufgabe erst einmal aus. */
  wahl?: { offen: boolean; schalte: () => void }
}

export function Abhaken({ children, erledigt, setze, wahl }: Eigenschaften) {
  // Sofort zeigen, was geklickt wurde. Danach gilt wieder, was in der Notiz steht.
  const [geklickt, setGeklickt] = useState<boolean | null>(null)
  useEffect(() => setGeklickt(null), [erledigt])
  return (
    <label className="abhaken" data-gewaehlt={(wahl?.offen && !erledigt) || undefined}>
      <input
        type="checkbox"
        checked={geklickt ?? erledigt}
        aria-expanded={wahl && !erledigt ? wahl.offen : undefined}
        onChange={(e) => {
          const an = e.target.checked
          if (an && wahl) return wahl.schalte()
          setGeklickt(an)
          void setze(an).then((ok) => {
            if (!ok) setGeklickt(null)
          })
        }}
      />
      <span className="kreis">
        <Symbol name="haken" groesse={13} />
      </span>
      <span className="abhaken-text">{children}</span>
    </label>
  )
}
