import { useEffect, useRef, useState } from 'react'
import type { Aufgabe } from '../../../shared/aufgaben'
import type { Lauf } from '../../../shared/claudelauf'
import { Symbol } from './Symbol'
import { t } from '../../../shared/sprache'

/** Was eine Aufgabe braucht, damit sie sich an Claude Code schicken lässt */
export interface Claudezugang {
  /** Wortlaut aus der Notiz */
  ordner: string
  /** Arbeitet Claude in diesem Projekt gerade? Dann kommen neue Aufgaben in die Warteschlange. */
  besetzt: boolean
  lauf: (aufgabe: Aufgabe) => Lauf | undefined
  /** false, wenn es nicht geklappt hat */
  sende: (aufgabe: Aufgabe, zusatz: string) => Promise<boolean>
}

export const istBeiClaude = (lauf: Lauf | undefined): boolean => lauf?.stand === 'laeuft' || lauf?.stand === 'wartet'

interface Eigenschaften {
  /** Angeklickte Aufgaben in der Reihenfolge der Notiz: Spätere Schritte bauen oft auf früheren auf. */
  gewaehlt: Aufgabe[]
  /** So viele offene Aufgaben gibt es in der Liste. */
  offen: number
  claude: Claudezugang
  erledige: (aufgaben: Aufgabe[]) => Promise<void>
  waehleAlle: () => void
  schliesse: () => void
}

/** Steht unter der Liste, sobald eine Aufgabe angeklickt ist: abhaken oder an Claude Code schicken, auch mehrere zusammen. */
export function Aufgabenwahl({ gewaehlt, offen, claude, erledige, waehleAlle, schliesse }: Eigenschaften) {
  const kasten = useRef<HTMLDivElement>(null)
  const [zusatz, setZusatz] = useState('')
  const [beschaeftigt, setBeschaeftigt] = useState(false)
  // In Klammern: scrollIntoView gibt etwas zurück, das React sonst für die Aufräumfunktion hält.
  useEffect(() => {
    void kasten.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [])
  useEffect(() => {
    // Klicks in derselben Liste ändern die Auswahl, erst ein Klick woanders verwirft sie.
    // Steht eine Rückfrage davor, gehören Klicks und Escape ihr. Auswahl und Text sollen danach noch da sein.
    const gefragt = (): boolean => !!document.querySelector('dialog[open]')
    const daneben = (e: PointerEvent): void => {
      if (!gefragt() && !kasten.current?.parentElement?.contains(e.target as Element)) schliesse()
    }
    const taste = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !gefragt()) schliesse()
    }
    window.addEventListener('pointerdown', daneben)
    window.addEventListener('keydown', taste)
    return () => {
      window.removeEventListener('pointerdown', daneben)
      window.removeEventListener('keydown', taste)
    }
  }, [schliesse])

  const sendbar = gewaehlt.filter((a) => !istBeiClaude(claude.lauf(a)))
  const mehrere = gewaehlt.length > 1
  const frei = sendbar.length > 0 && !beschaeftigt
  const sende = async (): Promise<void> => {
    if (!frei) return
    setBeschaeftigt(true)
    for (const a of sendbar) {
      if (!(await claude.sende(a, zusatz))) return setBeschaeftigt(false)
    }
    schliesse()
  }
  return (
    <div ref={kasten} className="aufgabenwahl" role="group" aria-label={t('auswahl.titel')}>
      <div className="aufgabenwahl-knoepfe">
        <button className="knopf" disabled={!frei} onClick={() => void sende()}>
          <Symbol name="hoch" groesse={15} /> {sendbar.length > 1 ? t('auswahl.mehrereSenden', { n: sendbar.length }) : t('auswahl.senden')}
        </button>
        <button
          className="nebenknopf"
          disabled={beschaeftigt}
          onClick={() => {
            setBeschaeftigt(true)
            void erledige(gewaehlt).then(schliesse)
          }}
        >
          <Symbol name="haken" groesse={14} /> {mehrere ? t('auswahl.mehrereErledigt', { n: gewaehlt.length }) : t('auswahl.erledigt')}
        </button>
        {gewaehlt.length < offen && (
          <button className="nebenknopf" onClick={waehleAlle}>
            {t('auswahl.alle', { n: offen })}
          </button>
        )}
      </div>
      {!sendbar.length ? (
        <p className="leise">
          {mehrere
            ? t('auswahl.schonBeiClaude')
            : claude.lauf(gewaehlt[0]!)?.stand === 'wartet'
              ? t('auswahl.wartetSchon')
              : t('auswahl.arbeitetSchon')}
        </p>
      ) : (
        <>
          <textarea
            rows={2}
            placeholder={sendbar.length > 1 ? t('auswahl.zusatzAlle') : t('auswahl.zusatzEine')}
            aria-label={t('auswahl.zusatz')}
            value={zusatz}
            onChange={(e) => setZusatz(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              void sende()
            }}
          />
          <p className="leise">
            {sendbar.length > 1
              ? t('auswahl.nacheinander')
              : claude.besetzt
                ? t('auswahl.danach')
                : offen > 1 && t('auswahl.weitere')}{' '}
            {t('auswahl.wasClaudeDarf', { ordner: claude.ordner })}
          </p>
        </>
      )}
    </div>
  )
}
