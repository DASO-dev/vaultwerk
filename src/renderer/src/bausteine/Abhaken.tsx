import { useEffect, useState, type ReactNode } from 'react'
import { t } from '../../../shared/sprache'
import { Symbol } from './Symbol'

interface Eigenschaften {
  children: ReactNode
  erledigt: boolean
  /** Schreibt in die Notiz. false, wenn es nicht geklappt hat. */
  setze: (erledigt: boolean) => Promise<boolean>
  /** Gibt es mehr Möglichkeiten als Abhaken, wählt ein Klick auf den Text eine offene Aufgabe aus. Der Kreis hakt immer ab. */
  wahl?: { offen: boolean; schalte: () => void }
}

export function Abhaken({ children, erledigt, setze, wahl }: Eigenschaften) {
  // Sofort zeigen, was geklickt wurde. Danach gilt wieder, was in der Notiz steht.
  const [geklickt, setGeklickt] = useState<boolean | null>(null)
  useEffect(() => setGeklickt(null), [erledigt])
  return (
    <label className="abhaken" data-gewaehlt={(wahl?.offen && !erledigt) || undefined} data-wahl={(wahl && !erledigt) || undefined}>
      <input
        type="checkbox"
        checked={geklickt ?? erledigt}
        onChange={(e) => {
          const an = e.target.checked
          setGeklickt(an)
          void setze(an).then((ok) => {
            if (!ok) setGeklickt(null)
          })
        }}
      />
      <span className="kreis">
        <Symbol name="haken" groesse={13} />
      </span>
      {wahl && !erledigt ? (
        <span
          className="abhaken-text"
          role="button"
          tabIndex={0}
          aria-expanded={wahl.offen}
          title={t('auswahl.titel')}
          onClick={(e) => {
            // Ein Link im Text öffnet weiter seine Notiz.
            if (e.target instanceof Element && e.target.closest('a, [data-ziel], [data-url]')) return
            e.preventDefault()
            wahl.schalte()
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            wahl.schalte()
          }}
        >
          {children}
        </span>
      ) : (
        <span className="abhaken-text">{children}</span>
      )}
    </label>
  )
}
