import { useEffect, useRef, useState } from 'react'
import { einzeilig, fuegeEin, SCHRITTE } from '../../../shared/einsortieren'
import { dokumente } from '../zustand/dokumente'
import { Symbol } from './Symbol'
import { t } from '../../../shared/sprache'

interface Eigenschaften {
  /** Projektnotiz, in die geschrieben wird */
  pfad: string
  melde: (hinweis: string) => void
  beiNeuer: () => void
}

/** Schreibt eine Aufgabe unter „Nächste Schritte“. Nach dem Hinzufügen bleibt das Feld für die nächste offen. */
export function Aufgabeneingabe({ pfad, melde, beiNeuer }: Eigenschaften) {
  const [offen, setOffen] = useState(false)
  const [text, setText] = useState('')
  const [schreibt, setSchreibt] = useState(false)
  const knopf = useRef<HTMLButtonElement>(null)
  const warOffen = useRef(false)
  useEffect(() => {
    // Nach dem Schließen geht es mit der Tastatur am Knopf weiter.
    if (!offen && warOffen.current) knopf.current?.focus()
    warOffen.current = offen
  }, [offen])

  const schliesse = (): void => {
    setOffen(false)
    setText('')
  }
  const fuegeHinzu = async (): Promise<void> => {
    const aufgabe = einzeilig(text)
    if (!aufgabe || schreibt) return
    setSchreibt(true)
    const ok = await dokumente
      .aendere(pfad, (t) => fuegeEin(t, { abschnitte: [SCHRITTE], zeile: `- [ ] ${aufgabe}` }).text)
      .catch(() => false)
    setSchreibt(false)
    if (!ok) return melde(t('aufgabe.fehler'))
    setText('')
    beiNeuer()
  }

  if (!offen) {
    return (
      <button ref={knopf} className="nebenknopf aufgabe-neu" onClick={() => setOffen(true)}>
        <Symbol name="plus" groesse={14} />
        {t('aufgabe.hinzufuegen')}
      </button>
    )
  }
  return (
    <form
      className="aufgabe-eingabe"
      onSubmit={(e) => {
        e.preventDefault()
        void fuegeHinzu()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        schliesse()
      }}
    >
      <input autoFocus aria-label={t('aufgabe.neu')} placeholder={t('aufgabe.was')} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="knopf" disabled={!text.trim() || schreibt}>
        {t('aufgabe.dazu')}
      </button>
      <button type="button" className="nebenknopf" onClick={schliesse}>
        {t('allgemein.fertig')}
      </button>
    </form>
  )
}
