import { useState } from 'react'
import { t } from '../../../../shared/sprache'
import type { Reitereigenschaften } from '../verzeichnis'
import { Plugins } from './Plugins'
import { merkeSkillprojekt, Skills } from './Skills'
import { Entwurfsleiste } from './Entwurfsleiste'
import { Themes } from './Themes'

const bereiche = ['plugins', 'themes', 'skills'] as const
type Bereich = (typeof bereiche)[number]
const GEMERKT = 'erweiterungen'

/** Öffnet beim nächsten Anzeigen gleich die Skills dieses Projekts */
export function zeigeSkills(projekt: string): void {
  sessionStorage.setItem(GEMERKT, 'skills')
  merkeSkillprojekt(projekt)
}

/** Öffnet beim nächsten Anzeigen gleich den Designer mit dem angefangenen Design */
export const zeigeThemes = (): void => sessionStorage.setItem(GEMERKT, 'themes')

/** Alles, womit sich die App erweitern lässt */
export function Erweiterungen({ vault, melde }: Reitereigenschaften) {
  const [bereich, setBereich] = useState<Bereich>(() => bereiche.find((b) => b === sessionStorage.getItem(GEMERKT)) ?? 'plugins')
  const name = { plugins: t('erweiterungen.plugins'), themes: t('themes.titel'), skills: t('skills.titel') }
  const zeige = (b: Bereich): void => {
    sessionStorage.setItem(GEMERKT, b)
    setBereich(b)
  }
  return (
    <>
    {bereich !== 'themes' && <Entwurfsleiste zumDesigner={() => zeige('themes')} />}
    <div className="heute erweiterungen">
      <header className="projektkopf-zeile">
        <h1>{t('leiste.erweiterungen')}</h1>
        <div className="umschalter" role="group" aria-label={t('erweiterungen.bereich')}>
          {bereiche.map((b) => (
            <button
              key={b}
              aria-pressed={b === bereich}
              onClick={() => zeige(b)}
            >
              {name[b]}
            </button>
          ))}
        </div>
      </header>
      {bereich === 'plugins' ? <Plugins vault={vault} melde={melde} /> : bereich === 'themes' ? <Themes melde={melde} /> : <Skills vault={vault} melde={melde} />}
    </div>
    </>
  )
}
