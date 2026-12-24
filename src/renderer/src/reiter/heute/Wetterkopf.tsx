import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ausIso } from '../../../../shared/heute'
import type { Wetterstand } from '../../../../shared/schnittstelle'
import { datumsformat, t } from '../../../../shared/sprache'
import { beschreibe, type Ort } from '../../../../shared/wetter'
import { Symbol } from '../../bausteine/Symbol'
import { useUmfeld } from '../../zustand/umfeld'

const wochentag = datumsformat({ weekday: 'short' })
const uhrzeit = datumsformat({ weekday: 'short', hour: '2-digit', minute: '2-digit' })
const grad = (n: number): string => `${Math.round(n) || 0}°`

/** Wetter rechts oben auf der Startseite. Ohne Ort nur ein Knopf, dann fragt die App auch nichts ab. */
export function Wetterkopf({ melde }: { melde: (hinweis: string) => void }) {
  const [stand, setStand] = useState<Wetterstand | null>(null)
  const [sucht, setSucht] = useState(false)

  const lies = useCallback((): void => void window.dashboard.liesWetter().then(setStand).catch(() => undefined), [])
  // Der Hauptprozess fragt trotzdem höchstens stündlich im Internet nach.
  useUmfeld(lies, 10 * 60_000)

  if (!stand) return null
  const { ort, wetter } = stand
  const waehle = (neu: Ort | null): void => {
    setSucht(false)
    void window.dashboard
      .waehleOrt(neu)
      .then(setStand)
      .catch(() => melde(t('wetter.ortFehler')))
  }
  const [heute, ...danach] = wetter?.tage ?? []
  const jetzt = wetter && beschreibe(wetter.code, wetter.tag)

  return (
    <>
      {!ort ? (
        <button className="nebenknopf" onClick={() => setSucht(true)}>
          {t('wetter.ortWaehlen')}
        </button>
      ) : (
        <div className="wetter">
          {wetter && jetzt && heute ? (
            <>
              <div className="wetter-jetzt">
                <Symbol name={jetzt.bild} groesse={30} />
                <strong>{grad(wetter.grad)}</strong>
                <span>
                  {jetzt.text}
                  <span className="leise">
                    {t('wetter.spanne', { tief: grad(heute.tief), hoch: grad(heute.hoch) })}
                    {heute.regen !== null && `, ${t('wetter.regen', { n: heute.regen })}`}
                  </span>
                </span>
              </div>
              <ol className="wetter-tage">
                {danach.map((w) => {
                  const b = beschreibe(w.code)
                  return (
                    <li key={w.datum} title={`${b.text}${w.regen === null ? '' : `, ${t('wetter.regen', { n: w.regen })}`}`}>
                      <span className="leise">{wochentag.format(ausIso(w.datum))}</span>
                      <Symbol name={b.bild} groesse={20} />
                      <span className="nur-vorlesen">{b.text}</span>
                      <span>
                        {grad(w.hoch)} <span className="leise">{grad(w.tief)}</span>
                      </span>
                    </li>
                  )
                })}
              </ol>
            </>
          ) : (
            <p className="leise">{t('wetter.nichtErreichbar')}</p>
          )}
          <p className="wetter-ort">
            <button className="quelle" title={t('wetter.ortAendern')} onClick={() => setSucht(true)}>
              {ort.name}
            </button>
            <span className="leise">
              {stand.veraltet && wetter ? `, ${t('wetter.veraltet', { zeit: uhrzeit.format(stand.stand) })}` : `, ${t('wetter.quelle')}`}
            </span>
          </p>
        </div>
      )}
      {sucht && <Ortsuche hatOrt={!!ort} waehle={waehle} schliesse={() => setSucht(false)} />}
    </>
  )
}

interface SuchEigenschaften {
  hatOrt: boolean
  waehle: (ort: Ort | null) => void
  schliesse: () => void
}

export function Ortsuche({ hatOrt, waehle, schliesse }: SuchEigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')
  const [orte, setOrte] = useState<Ort[] | null>(null)
  const [hinweis, setHinweis] = useState('')
  useEffect(() => dialog.current?.showModal(), [])

  const suche = (e: FormEvent): void => {
    e.preventDefault()
    setHinweis('')
    window.dashboard
      .sucheOrte(name)
      .then((o) => {
        setOrte(o)
        if (!o.length) setHinweis(t('wetter.ortUnbekannt'))
      })
      .catch(() => {
        setOrte(null)
        setHinweis(t('wetter.sucheFehler'))
      })
  }

  return (
    <dialog ref={dialog} className="auswahl" onClose={schliesse} aria-labelledby="ort-titel">
      <h2 id="ort-titel">{t('wetter.titel')}</h2>
      <p className="leise">
        {t('wetter.datenschutz')}
      </p>
      <form className="ortsuche" onSubmit={suche}>
        <input
          className="suchfeld"
          type="search"
          aria-label={t('wetter.ort')}
          placeholder={t('wetter.beispiel')}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="knopf" type="submit" disabled={name.trim().length < 2}>
          {t('wetter.suchen')}
        </button>
      </form>
      {hinweis && (
        <p className="abweichung" role="status">
          {hinweis}
        </p>
      )}
      {orte?.map((o) => (
        <button key={`${o.breite} ${o.laenge}`} className="auswahl-ziel" onClick={() => waehle(o)}>
          <strong>{o.name}</strong>
          <span className="leise">{o.region}</span>
        </button>
      ))}
      <div className="ortsuche-ende">
        {hatOrt && (
          <button className="nebenknopf" onClick={() => waehle(null)}>
            {t('wetter.ausschalten')}
          </button>
        )}
        <button className="nebenknopf" onClick={() => dialog.current?.close()}>
          {t('allgemein.abbrechen')}
        </button>
      </div>
    </dialog>
  )
}
