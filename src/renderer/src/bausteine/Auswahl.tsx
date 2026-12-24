import { useEffect, useMemo, useRef } from 'react'
import { anzeigename, dateiname, ordnerVon } from '../../../shared/pfad'
import { t } from '../../../shared/sprache'

interface Eigenschaften {
  pfade: string[]
  waehle: (pfad: string) => void
  abbrechen: () => void
}

/** Rückfrage, wenn ein Link auf mehrere Dateien passt */
export function Auswahl({ pfade, waehle, abbrechen }: Eigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sortiert = useMemo(() => [...pfade].sort((a, b) => a.localeCompare(b, 'de')), [pfade])
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog ref={dialog} className="auswahl" onClose={abbrechen} aria-labelledby="auswahl-titel">
      <h2 id="auswahl-titel">{t('linkwahl.titel')}</h2>
      <p className="leise">{t('linkwahl.text')}</p>
      {sortiert.map((p) => (
        <button key={p} className="auswahl-ziel" onClick={() => waehle(p)}>
          <strong>{anzeigename(dateiname(p))}</strong>
          <span className="leise">{ordnerVon(p) || t('allgemein.hauptordner')}</span>
        </button>
      ))}
      <button className="nebenknopf" onClick={() => dialog.current?.close()}>
        {t('allgemein.abbrechen')}
      </button>
    </dialog>
  )
}
