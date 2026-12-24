import { useMemo, useState } from 'react'
import { vergleicheZeilen, type Vergleichszeile } from '../../../../shared/vergleich'
import type { Dokument, Stand } from '../../zustand/dokument'
import { t } from '../../../../shared/sprache'

export function Konflikt({ dokument, stand }: { dokument: Dokument; stand: Stand }) {
  const [beschaeftigt, setBeschaeftigt] = useState(false)
  const [fehler, setFehler] = useState(false)
  const { text, fremd } = stand
  const [meine, andere] = useMemo(() => vergleicheZeilen(text, fremd?.text ?? ''), [text, fremd])

  const waehle = (wahl: () => Promise<void>): void => {
    setBeschaeftigt(true)
    setFehler(false)
    wahl()
      .catch(() => setFehler(true))
      .finally(() => setBeschaeftigt(false))
  }

  return (
    <section className="konflikt" aria-labelledby="konflikt-titel">
      <header>
        <h2 id="konflikt-titel">
          {fremd ? t('konflikt.geaendert') : t('konflikt.geloescht')}
        </h2>
        <p className="leise">
          {t('konflikt.text')}
        </p>
        {fehler && <p role="alert">{t('konflikt.fehler')}</p>}
      </header>
      <div className="fassungen">
        <Fassung
          titel={t('konflikt.deine')}
          zeilen={meine}
          knopf={fremd ? t('konflikt.meineBehalten') : t('konflikt.wiederherstellen')}
          gesperrt={beschaeftigt}
          waehle={() => waehle(() => dokument.nimmMeine())}
        />
        <Fassung
          titel={fremd ? t('konflikt.andere') : t('konflikt.andereWeg')}
          zeilen={fremd ? andere : []}
          knopf={fremd ? t('konflikt.dieseNehmen') : t('konflikt.geloeschtLassen')}
          gesperrt={beschaeftigt}
          waehle={() => waehle(() => dokument.nimmFremde())}
        />
      </div>
    </section>
  )
}

interface FassungEigenschaften {
  titel: string
  zeilen: Vergleichszeile[]
  /** Ohne Knopf ist die Fassung nur zum Vergleichen da */
  knopf?: string
  gesperrt?: boolean
  waehle?: () => void
}

export function Fassung({ titel, zeilen, knopf, gesperrt, waehle }: FassungEigenschaften) {
  return (
    <div className="fassung">
      <div className="fassung-kopf">
        <h3>{titel}</h3>
        {knopf && (
          <button className="nebenknopf" disabled={gesperrt} onClick={waehle}>
            {knopf}
          </button>
        )}
      </div>
      <div
        className="fassung-text"
        tabIndex={0}
        role="region"
        aria-label={titel}
        ref={(e) => e?.querySelector('mark')?.scrollIntoView({ block: 'center' })}
      >
        {zeilen.map((z, i) => (z.anders ? <mark key={i}>{z.text || ' '}</mark> : <div key={i}>{z.text || ' '}</div>))}
      </div>
    </div>
  )
}
