import { useEffect, useRef, useState } from 'react'
import { neueRechte, uebersetzt } from '../../../../shared/fremdplugins'
import type { Pluginangebot } from '../../../../shared/schnittstelle'
import { t } from '../../../../shared/sprache'
import { neuLaden } from '../../zustand/neuladen'

/** Zeigt vor dem Installieren, was das Plugin darf und was nie */
export function Pluginfenster({ angebot, schliesse, melde }: { angebot: Pluginangebot; schliesse: () => void; melde: (hinweis: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [laeuft, setLaeuft] = useState(false)
  useEffect(() => dialog.current?.showModal(), [])
  const { manifest: m, bisher } = angebot
  const name = uebersetzt(m.name)
  const neu = bisher ? neueRechte(bisher.rechte, m.permissions) : []
  const nie = [
    m.permissions.length === 0 ? t('fremd.nie_lesen') : !m.permissions.includes('notes.write') ? t('fremd.nie_schreiben') : t('fremd.nie_loeschen'),
    t('fremd.nie_netz'),
    t('fremd.nie_dateien')
  ]
  const installiere = async (): Promise<void> => {
    setLaeuft(true)
    let fehler = ''
    try {
      await neuLaden(async () => (fehler = await window.dashboard.installierePlugin(angebot.nr)))
    } catch {
      fehler = t('erweiterungen.schaltFehler')
    }
    if (!fehler) return // Das Fenster lädt gleich neu.
    melde(fehler)
    dialog.current?.close()
  }
  return (
    <dialog ref={dialog} className="auswahl pluginfenster" onClose={schliesse} aria-labelledby="pluginfenster-titel">
      <h2 id="pluginfenster-titel">{t(bisher ? 'fremd.titelNeu' : 'fremd.titel', { name })}</h2>
      <p className="leise">{[t('fremd.version', { version: m.version }), m.author && t('themes.von', { name: m.author })].filter(Boolean).join(', ')}</p>
      <p>{uebersetzt(m.description)}</p>
      <h3>{t('fremd.darf')}</h3>
      <ul>
        {m.permissions.map((r) => (
          <li key={r}>
            {t(`fremd.recht_${r}`)}
            {neu.includes(r) && <strong className="abweichung"> {t('fremd.neuesRecht')}</strong>}
          </li>
        ))}
        <li>{t('fremd.recht_eigenes')}</li>
      </ul>
      <h3>{t('fremd.darfNicht')}</h3>
      <ul>
        {nie.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <div className="designer-ende">
        <button className="nebenknopf" onClick={() => dialog.current?.close()}>
          {t('allgemein.abbrechen')}
        </button>
        <button className="knopf" disabled={laeuft} onClick={() => void installiere()}>
          {t(bisher ? 'fremd.aktualisieren' : 'fremd.installieren')}
        </button>
      </div>
    </dialog>
  )
}
