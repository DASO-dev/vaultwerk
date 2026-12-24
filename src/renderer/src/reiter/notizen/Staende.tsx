import { useCallback, useEffect, useMemo, useState } from 'react'
import { ausIso } from '../../../../shared/heute'
import type { GeleseneNotiz } from '../../../../shared/schnittstelle'
import { staendeVon, type Sicherung } from '../../../../shared/sicherungen'
import { vergleicheZeilen } from '../../../../shared/vergleich'
import { dokumente, useStand } from '../../zustand/dokumente'
import { Fassung, Konflikt } from './Konflikt'
import { datumsformat, t } from '../../../../shared/sprache'

const tagName = datumsformat({ weekday: 'short', day: '2-digit', month: '2-digit' })

/** Frühere Stände einer Notiz ansehen, vergleichen und zurückholen */
export function Staende({ pfad, version, zurNotiz }: { pfad: string; version: string; zurNotiz: () => void }) {
  const [dokument] = useState(() => dokumente.hole(pfad))
  const stand = useStand(dokument)
  const [liste, setListe] = useState<Sicherung[] | null>(null)
  const [wahl, setWahl] = useState('')
  const [frueher, setFrueher] = useState<{ id: string; notiz: GeleseneNotiz | null } | null>(null)
  const [beschaeftigt, setBeschaeftigt] = useState(false)
  const [meldung, setMeldung] = useState('')
  const [fehler, setFehler] = useState('')

  useEffect(() => void dokument.pruefe(), [dokument, version])
  useEffect(() => () => void dokumente.verlasse(dokument), [dokument])

  const lade = useCallback(async (): Promise<void> => {
    try {
      const neu = staendeVon(await window.dashboard.listeSicherungen(), pfad)
      setListe(neu)
      setWahl((alt) => (neu.some((s) => s.id === alt) ? alt : (neu[0]?.id ?? '')))
    } catch {
      setListe([])
      setFehler(t('sicherungen.fehler'))
    }
  }, [pfad])
  useEffect(() => void lade(), [lade])

  useEffect(() => {
    if (!wahl) return
    let gilt = true
    const zeige = (notiz: GeleseneNotiz | null): void => void (gilt && setFrueher({ id: wahl, notiz }))
    window.dashboard.liesSicherung(wahl).then(zeige, () => zeige(null))
    return () => void (gilt = false)
  }, [wahl])

  const weg = stand.zustand === 'weg'
  const alt = frueher?.id === wahl ? frueher.notiz : null
  const [links, rechts] = useMemo(() => vergleicheZeilen(alt?.text ?? '', weg ? '' : stand.text), [alt, weg, stand.text])

  const hole = async (): Promise<void> => {
    if (!alt) return
    setBeschaeftigt(true)
    setMeldung('')
    setFehler('')
    const geklappt = await dokument.ersetze(alt.text).catch(() => false)
    if (geklappt) setMeldung(weg ? t('staende.wiederDa') : t('staende.zurueckgeholt'))
    else setFehler(weg ? t('staende.ordnerFehlt') : t('staende.fehler'))
    await lade()
    setBeschaeftigt(false)
  }

  if (stand.zustand === 'konflikt') return <Konflikt dokument={dokument} stand={stand} />
  const gleich = !!alt && !weg && alt.text === stand.text
  const bereit = !!alt?.schreibbar && !gleich && (weg || (stand.zustand === 'sauber' && stand.schreibbar))
  return (
    <section className="konflikt staende" aria-labelledby="staende-titel">
      <header>
        <div>
          <h2 id="staende-titel">{t('staende.titel')}</h2>
          <p className="leise">
            {t('staende.text')}
          </p>
          {meldung && <p role="status">{meldung}</p>}
          {fehler && <p role="alert">{fehler}</p>}
        </div>
        <button className="nebenknopf" onClick={zurNotiz}>
          {t('staende.zurNotiz')}
        </button>
      </header>
      {liste?.length ? (
        <div className="staende-wahl">
          <div className="staende-liste" role="group" aria-label={t('staende.liste')}>
            {liste.map((s) => (
              <button key={s.id} aria-pressed={s.id === wahl} onClick={() => setWahl(s.id)}>
                <strong>{tagName.format(ausIso(s.tag))}</strong>
                <span className="leise">{s.uhrzeit ? t('staende.ersetztUm', { zeit: s.uhrzeit.slice(0, 5) }) : t('staende.vorAenderung')}</span>
              </button>
            ))}
          </div>
          <div className="fassungen">
            <Fassung
              titel={gleich ? t('staende.keinUnterschied') : t('staende.dieser')}
              zeilen={alt ? links : []}
              knopf={t('staende.zurueckholen')}
              gesperrt={beschaeftigt || !bereit}
              waehle={() => void hole()}
            />
            <Fassung titel={weg ? t('staende.jetztWeg') : t('staende.jetzt')} zeilen={weg ? [] : rechts} />
          </div>
        </div>
      ) : (
        liste && !fehler && <p className="leise">{t('staende.keine')}</p>
      )}
    </section>
  )
}
