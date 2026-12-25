import { useEffect, useState } from 'react'
import type { Ablageergebnis, Ablagestand } from '../../../shared/schnittstelle'
import { Schalter, Zeile } from './Einstellungszeile'
import { t } from '../../../shared/sprache'

const TITEL = t('stand.titel')

const text: Record<Ablagestand, string> = {
  neu: t('stand.aus'),
  an: t('stand.an'),
  aus: t('stand.pausiert'),
  abgelaufen: t('stand.abgelaufen')
}

const antwort: Record<Ablageergebnis, string> = {
  an: t('stand.eingerichtet'),
  zugang: t('stand.ungueltig'),
  rechte: t('stand.rechte'),
  netz: t('stand.keinNetz'),
  leer: t('stand.keinProjekt'),
  konto: t('stand.erstGithub')
}

const ANLEITUNG = 'https://github.com/DASO-dev/vaultwerk/blob/main/docs/iphone.md#5-add-the-project-status-optional'
const NEUER_ZUGANG = 'https://github.com/settings/personal-access-tokens/new'

/** Legt den Projektstand verschlüsselt bei GitHub ab, damit ihn die Seite auf dem iPhone laden kann. */
export function Standzeile() {
  const [stand, setStand] = useState<Ablagestand | null>(null)
  const [richtetEin, setRichtetEin] = useState(false)
  const [zugang, setZugang] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [hinweis, setHinweis] = useState('')
  useEffect(() => void window.dashboard.liesStandablage().then(setStand), [])
  if (!stand) return null

  const verbinde = async (): Promise<void> => {
    setLaeuft(true)
    setHinweis('')
    const ergebnis = await window.dashboard.verbindeStandablage(zugang).catch(() => 'netz' as const)
    setHinweis(antwort[ergebnis])
    setLaeuft(false)
    if (ergebnis === 'an') {
      setRichtetEin(false)
      setZugang('')
    }
    setStand(await window.dashboard.liesStandablage())
  }

  return (
    <>
      {stand === 'an' || stand === 'aus' ? (
        <Schalter titel={TITEL} text={text[stand]} an={stand === 'an'} setze={(an) => void window.dashboard.setzeStandablage(an).then(setStand)} />
      ) : (
        <Zeile titel={TITEL} text={text[stand]}>
          {!richtetEin && (
            <button className="nebenknopf" onClick={() => setRichtetEin(true)}>
              {stand === 'abgelaufen' ? t('stand.erneuern') : t('allgemein.einrichten')}
            </button>
          )}
        </Zeile>
      )}
      {richtetEin && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void verbinde()
          }}
        >
          <ol>
            <li>
              {t('stand.schritt0')}
              <button type="button" className="nebenknopf" onClick={() => void window.dashboard.oeffneWebseite(ANLEITUNG)}>
                {t('push.anleitung')}
              </button>
            </li>
            <li>
              {t('stand.schritt1')}
              <button type="button" className="nebenknopf" onClick={() => void window.dashboard.oeffneWebseite(NEUER_ZUGANG)}>
                {t('stand.githubOeffnen')}
              </button>
            </li>
            <li>
              <label htmlFor="standzugang">{t('stand.schritt2')}</label>
              <input id="standzugang" type="password" value={zugang} onChange={(e) => setZugang(e.target.value)} autoComplete="off" spellCheck={false} />
            </li>
          </ol>
          <div className="push-knoepfe">
            <button className="knopf" disabled={laeuft || !zugang.trim()}>
              {laeuft ? t('stand.prueft') : t('allgemein.verbinden')}
            </button>
            <button
              type="button"
              className="nebenknopf"
              onClick={() => {
                setRichtetEin(false)
                setZugang('')
                setHinweis('')
              }}
            >
              {t('allgemein.abbrechen')}
            </button>
          </div>
        </form>
      )}
      <p className="leise push-hinweis" role="status">
        {hinweis}
      </p>
    </>
  )
}
