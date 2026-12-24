import { useState } from 'react'
import { meldungenSeite } from '../../../shared/github'
import { Zeile } from './Einstellungszeile'
import { t } from '../../../shared/sprache'

interface Eigenschaften {
  konto: string
  /** Schon ein iPhone verbunden? Dann hängt es an der Seite des bisherigen Kontos. */
  verbunden: boolean
  setze: (konto: string) => void
}

/** Eigenes GitHub-Konto für „Meldungen“ auf dem iPhone. Ohne geht alles andere trotzdem. */
export function Githubzeile({ konto, verbunden, setze }: Eigenschaften) {
  const [aendert, setAendert] = useState(false)
  const [eingabe, setEingabe] = useState('')
  const [hinweis, setHinweis] = useState('')
  const offen = aendert || !konto

  const sichere = async (): Promise<void> => {
    const neu = await window.dashboard.setzeGithub(eingabe).catch(() => '')
    if (!neu) return setHinweis(t('github.ungueltig'))
    setHinweis(verbunden && neu !== konto ? t('github.gespeichert') : '')
    setAendert(false)
    setEingabe('')
    setze(neu)
  }
  return (
    <>
      <Zeile
        titel={t('github.titel')}
        text={konto ? t('github.kontoUndSeite', { konto, seite: meldungenSeite(konto).replace('https://', '') }) : t('github.text')}
      >
        {!offen && (
          <button className="nebenknopf" onClick={() => setAendert(true)}>
            {t('allgemein.aendern')}
          </button>
        )}
      </Zeile>
      {offen && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void sichere()
          }}
        >
          <input aria-label={t('github.name')} placeholder={t('github.deinName')} value={eingabe} autoComplete="off" spellCheck={false} onChange={(e) => setEingabe(e.target.value)} />
          <div className="push-knoepfe">
            <button className="nebenknopf" disabled={!eingabe.trim()}>
              {t('allgemein.speichern')}
            </button>
            {konto && (
              <button type="button" className="nebenknopf" onClick={() => setAendert(false)}>
                {t('allgemein.abbrechen')}
              </button>
            )}
          </div>
        </form>
      )}
      <p className="leise push-hinweis" role="status">
        {hinweis}
      </p>
    </>
  )
}
