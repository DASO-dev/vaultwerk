import { useCallback, useState } from 'react'
import { ausIso } from '../../../../shared/heute'
import type { Kalenderstand } from '../../../../shared/schnittstelle'
import { t } from '../../../../shared/sprache'
import { meldeUmfeld, useUmfeld } from '../../zustand/umfeld'

interface Kalenderzustand {
  stand: Kalenderstand | null
  lies: () => Promise<void>
}

/** Liest den Kalender beim Öffnen, beim Zurückkehren ins Fenster und alle fünf Minuten. */
export function useKalender(heute: string): Kalenderzustand {
  const [stand, setStand] = useState<Kalenderstand | null>(null)
  const lies = useCallback(async (): Promise<void> => {
    const von = ausIso(heute)
    const bis = ausIso(heute)
    bis.setDate(bis.getDate() + 8)
    const neu = await window.dashboard.liesKalender(von.getTime() / 1000, bis.getTime() / 1000).catch(() => null)
    // Scheitert eine Abfrage, bleibt der letzte Stand stehen.
    if (neu) setStand(neu)
  }, [heute])
  const los = useCallback((): void => void lies(), [lies])
  useUmfeld(los, 5 * 60_000)
  return { stand, lies }
}

interface Eigenschaften extends Kalenderzustand {
  /** In den Einstellungen steht die Liste immer offen. */
  offen?: boolean
  melde: (hinweis: string) => void
}

/** Verbinden, Freigabe und Auswahl der Kalender */
export function Kalenderfuss({ stand, lies, offen = false, melde }: Eigenschaften) {
  const [wartet, setWartet] = useState(false)
  if (!stand) return null

  const verbinde = async (): Promise<void> => {
    setWartet(true)
    await window.dashboard.verbindeKalender().catch(() => melde(t('kalender.verbindenFehler')))
    await lies()
    meldeUmfeld()
    setWartet(false)
  }
  const liste = stand.kalender.map((k) => (
    <label key={k.id}>
      <input
        type="checkbox"
        checked={k.an}
        onChange={(e) =>
          void window.dashboard
            .zeigeKalender(k.id, e.target.checked)
            .then(lies)
            .then(meldeUmfeld)
            .catch(() => melde(t('kalender.auswahlFehler')))
        }
      />
      {k.name} <span className="leise">{k.konto}</span>
    </label>
  ))

  if (stand.status === 'offen') {
    return (
      <div className="kalender-fuss">
        <p className="leise">
          {wartet ? t('kalender.fragt') : t('kalender.fehlt')}
        </p>
        <button className="nebenknopf" disabled={wartet} onClick={() => void verbinde()}>
          {t('kalender.verbinden')}
        </button>
      </div>
    )
  }
  if (stand.status === 'verweigert') {
    return (
      <div className="kalender-fuss">
        <p className="leise">{t('kalender.verweigert')}</p>
        <button className="nebenknopf" onClick={() => void window.dashboard.oeffneKalenderrechte()}>
          {t('kalender.einstellungen')}
        </button>
      </div>
    )
  }
  if (!liste.length) return offen ? <p className="leise">{t('kalender.gibtEsNicht')}</p> : null
  if (offen) return <div className="kalenderwahl">{liste}</div>
  return (
    <details className="aeltere kalenderwahl">
      <summary>
        {t('kalender.auswahl', { an: stand.kalender.filter((k) => k.an).length, alle: stand.kalender.length })}
      </summary>
      {liste}
    </details>
  )
}
