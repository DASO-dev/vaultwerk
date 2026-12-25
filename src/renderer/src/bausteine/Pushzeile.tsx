import { useEffect, useState } from 'react'
import type { Pushergebnis, Pushstand } from '../../../shared/schnittstelle'
import { Schalter, Zeile } from './Einstellungszeile'
import { Githubzeile } from './Githubzeile'
import { Standzeile } from './Standzeile'
import { t } from '../../../shared/sprache'

const TITEL = t('push.titel')
/** Vorher braucht es eigene Repositories bei GitHub. Das steht dort Schritt für Schritt. */
const ANLEITUNG = 'https://github.com/DASO-dev/vaultwerk/blob/main/docs/iphone.md'

const text: Record<Pushstand, string> = {
  neu: t('push.aus'),
  aus: t('push.pausiert'),
  an: t('push.an'),
  verloren: t('push.verloren')
}

const antwort: Record<Pushergebnis, string> = {
  an: t('push.probe'),
  code: t('push.codeFalsch'),
  netz: t('push.keinNetz'),
  abgelehnt: t('push.abgelehnt'),
  verloren: t('push.codeAlt')
}

export function Pushzeile({ stand, setze }: { stand: Pushstand; setze: (neu: Pushstand) => void }) {
  const [richtetEin, setRichtetEin] = useState(false)
  const [code, setCode] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [hinweis, setHinweis] = useState('')
  /** null, solange nicht nachgesehen ist */
  const [konto, setKonto] = useState<string | null>(null)
  useEffect(() => void window.dashboard.liesGithub().then(setKonto), [])
  const verbunden = stand === 'an' || stand === 'aus'

  const probiere = async (ruf: () => Promise<Pushergebnis>): Promise<void> => {
    setLaeuft(true)
    setHinweis('')
    const ergebnis = await ruf().catch(() => 'netz' as const)
    setHinweis(antwort[ergebnis])
    setLaeuft(false)
    if (ergebnis === 'an') {
      setRichtetEin(false)
      setCode('')
    }
    setze(await window.dashboard.liesPush())
  }

  return (
    <div className="pushzeile">
      {konto !== null && <Githubzeile konto={konto} verbunden={verbunden} setze={setKonto} />}
      {verbunden ? (
        <Schalter titel={TITEL} text={text[stand]} an={stand === 'an'} setze={(an) => void window.dashboard.setzePush(an).then(setze)} />
      ) : (
        <Zeile titel={TITEL} text={text[stand]}>
          {!richtetEin && (
            <button className="nebenknopf" disabled={!konto} title={konto ? undefined : t('push.erstGithub')} onClick={() => setRichtetEin(true)}>
              {stand === 'verloren' ? t('push.neuVerbinden') : t('allgemein.einrichten')}
            </button>
          )}
        </Zeile>
      )}
      {verbunden && !richtetEin && (
        <div className="push-knoepfe">
          <button className="nebenknopf" disabled={laeuft} onClick={() => void probiere(window.dashboard.probierePush)}>
            {t('push.probeSchicken')}
          </button>
          <button className="nebenknopf" onClick={() => setRichtetEin(true)}>
            {t('push.anderes')}
          </button>
        </div>
      )}
      {richtetEin && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void probiere(() => window.dashboard.verbindePush(code))
          }}
        >
          <ol>
            <li>
              {t('push.schritt0')}
              <button type="button" className="nebenknopf" onClick={() => void window.dashboard.oeffneWebseite(ANLEITUNG)}>
                {t('push.anleitung')}
              </button>
            </li>
            <li>
              {t('push.schritt1')}
              <button
                type="button"
                className="nebenknopf"
                onClick={() => void window.dashboard.kopierePushlink().then(() => setHinweis(t('push.linkKopiert')))}
              >
                {t('push.linkKopieren')}
              </button>
            </li>
            <li>{t('push.schritt2')}</li>
            <li>{t('push.schritt3')}</li>
            <li>
              <label htmlFor="pushcode">{t('push.schritt4')}</label>
              <input id="pushcode" value={code} onChange={(e) => setCode(e.target.value)} placeholder="push1." autoComplete="off" spellCheck={false} />
            </li>
          </ol>
          <div className="push-knoepfe">
            <button className="knopf" disabled={laeuft || !code.trim()}>
              {laeuft ? t('push.schicktProbe') : t('allgemein.verbinden')}
            </button>
            <button
              type="button"
              className="nebenknopf"
              onClick={() => {
                setRichtetEin(false)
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
      {stand === 'an' && !richtetEin && <Standzeile />}
    </div>
  )
}
