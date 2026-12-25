import { useEffect, useRef, useSyncExternalStore } from 'react'
import { t } from '../../../shared/sprache'
import { beiFrage, offeneFrage } from '../zustand/vertrauen'

/** Fragt einmal pro Ordner, bevor Claude dort arbeitet. Esc und „Abbrechen“ heißen Nein. */
export function Vertrauensfrage() {
  const offen = useSyncExternalStore(beiFrage, offeneFrage)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (offen) dialog.current?.showModal()
  }, [offen])
  if (!offen) return null
  const { ordner, herkunft, anweisungen } = offen.frage
  return (
    <dialog key={ordner} ref={dialog} className="auswahl vertrauensfrage" onClose={() => offen.antworte(false)} aria-labelledby="vertrauen-titel">
      <h2 id="vertrauen-titel">{t('vertrauen.titel')}</h2>
      <p className="vertrauen-ordner">{ordner}</p>
      {herkunft && <p className="leise">{t('vertrauen.herkunft', { ort: herkunft })}</p>}
      <p>{t('vertrauen.text')}</p>
      <ul>
        <li>{t('vertrauen.liest')}</li>
        <li>{t('vertrauen.tests')}</li>
        {anweisungen && <li>{t('vertrauen.anweisungen')}</li>}
      </ul>
      <p className="leise">{t('vertrauen.rat')}</p>
      <div className="designer-ende">
        <button className="nebenknopf" autoFocus onClick={() => offen.antworte(false)}>
          {t('allgemein.abbrechen')}
        </button>
        <button className="knopf" onClick={() => offen.antworte(true)}>
          {t('vertrauen.ja')}
        </button>
      </div>
    </dialog>
  )
}
