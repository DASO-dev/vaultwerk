import { useState, type ReactNode } from 'react'
import { alleTexte, t, type Text } from '../../../../shared/sprache'

export interface Angebot {
  id: string
  name: string
  text: string
  /** Kennung aus der Bibliothek, zum Beispiel "code" */
  gruppe: string
  /** Schon installiert, egal woher */
  da: boolean
  symbol?: ReactNode
}

/** Ab so vielen lohnen sich Suche und Gruppen. */
const VIELE = 8
const bekannt = new Set<string>(alleTexte())
const gruppenname = (g: string): string => t((bekannt.has(`gruppe.${g}`) ? `gruppe.${g}` : 'gruppe.sonstiges') as Text)
const normal = (text: string): string => text.normalize('NFC').toLowerCase()

/** Alles aus der Bibliothek, mit Suche und Gruppen. Was schon da ist, bleibt sichtbar, damit klar ist, dass es erkannt wurde. */
export function Bibliotheksliste({ alle, hole }: { alle: readonly Angebot[]; hole: (id: string) => void }) {
  const [suche, setSuche] = useState('')
  const [gruppe, setGruppe] = useState('')
  const gruppen = [...new Set(alle.map((a) => a.gruppe))].sort((a, b) => gruppenname(a).localeCompare(gruppenname(b)))
  const woerter = normal(suche).split(/\s+/).filter(Boolean)
  const gezeigt = alle
    .filter((a) => (!gruppe || a.gruppe === gruppe) && woerter.every((w) => normal(`${a.name} ${a.text}`).includes(w)))
    .sort((a, b) => Number(a.da) - Number(b.da) || a.name.localeCompare(b.name))
  return (
    <>
      {alle.length > VIELE && (
        <div className="bibliothek-filter">
          <input type="search" aria-label={t('bibliothek.suchen')} placeholder={t('bibliothek.suchen')} value={suche} onChange={(e) => setSuche(e.target.value)} />
          <div className="bibliothek-gruppen" role="group" aria-label={t('bibliothek.gruppen')}>
            {['', ...gruppen].map((g) => (
              <button key={g} aria-pressed={g === gruppe} onClick={() => setGruppe(g)}>
                {g ? gruppenname(g) : t('bibliothek.alleGruppen')}
              </button>
            ))}
          </div>
        </div>
      )}
      {!gezeigt.length && <p className="leise">{t('bibliothek.nichtsGefunden')}</p>}
      <ul className="bibliothek-karten">
        {gezeigt.map((a) => (
          <li key={a.id} className="karte" data-da={a.da || undefined}>
            <div>
              <strong>
                {a.symbol}
                {a.name}
              </strong>
              <p className="leise">{a.text}</p>
            </div>
            <div className="bibliothek-fuss">
              <span className="leise">{gruppenname(a.gruppe)}</span>
              {a.da ? (
                <span className="leise">{t('bibliothek.schonDa')}</span>
              ) : (
                <button className="nebenknopf" aria-label={t('bibliothek.holeWas', { name: a.name })} onClick={() => hole(a.id)}>
                  {t('bibliothek.holen')}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
