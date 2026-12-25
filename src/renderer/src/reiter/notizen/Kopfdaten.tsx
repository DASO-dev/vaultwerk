import { useEffect, useRef, useState } from 'react'
import type { Eigenschaft } from '../../../../shared/markdown'
import { t } from '../../../../shared/sprache'

interface Eigenschaften {
  liste: Eigenschaft[]
  schreibbar: boolean
  setze: (nummer: number, name: string, wert: string) => void
}

export function Kopfdaten({ liste, schreibbar, setze }: Eigenschaften) {
  return (
    <dl className="kopfdaten">
      {liste.map((e, i) => (
        <div key={`${e.name}${i}`}>
          <dt>{e.name}</dt>
          <dd>
            <Feld eigenschaft={e} schreibbar={schreibbar && e.aenderbar} setze={(wert) => setze(i, e.name, wert)} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Feld({ eigenschaft, schreibbar, setze }: { eigenschaft: Eigenschaft; schreibbar: boolean; setze: (w: string) => void }) {
  const { name, wert } = eigenschaft
  const text = Array.isArray(wert) ? wert.join(', ') : wert
  const [bearbeitet, setBearbeitet] = useState(false)
  const [eingabe, setEingabe] = useState(text)
  const verworfen = useRef(false)
  const beginn = useRef(text)
  useEffect(() => {
    if (!bearbeitet) setEingabe(text)
  }, [text, bearbeitet])

  const anzeige = Array.isArray(wert)
    ? wert.map((w, i) => (
        <span className="marke" key={i}>
          {w}
        </span>
      ))
    : wert || <span className="leise">{t('kopfdaten.leer')}</span>

  if (!schreibbar) return <span className="feld-fest" title={eigenschaft.aenderbar ? undefined : t('kopfdaten.inObsidian')}>{anzeige}</span>
  if (!bearbeitet) {
    return (
      <button
        className="feld"
        aria-label={t('kopfdaten.bearbeiten', { name, wert: text || t('kopfdaten.leer') })}
        onClick={() => {
          verworfen.current = false
          beginn.current = text
          setEingabe(text)
          setBearbeitet(true)
        }}
      >
        {anzeige}
      </button>
    )
  }
  return (
    <input
      className="feld"
      autoFocus
      aria-label={name}
      value={eingabe}
      placeholder={Array.isArray(wert) ? t('kopfdaten.komma') : ''}
      onChange={(e) => setEingabe(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') verworfen.current = true
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      onBlur={() => {
        // Ohne eigene Änderung nichts schreiben, sonst ginge zurück, was inzwischen ein anderes Programm geändert hat.
        if (!verworfen.current && eingabe !== beginn.current) setze(eingabe)
        setBearbeitet(false)
      }}
    />
  )
}
