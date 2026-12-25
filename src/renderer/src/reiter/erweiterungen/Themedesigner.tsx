import { useId, useState } from 'react'
import { t, type Text } from '../../../../shared/sprache'
import { ausAkzent, bausteine, bausteinnamen, farbnamen, liesLayout, schlechtLesbar, type Baustein, type Farbname, type Theme } from '../../../../shared/themes'
import { aendereEntwurf, useAussehen } from '../../zustand/theme'
import { Thememuster } from './Thememuster'

interface Eigenschaften {
  theme: Theme
  abbrechen: () => void
  speichern: (theme: Theme) => Promise<void>
}

const beschriftung: Record<Farbname, Text> = {
  accent: 'themes.accent',
  text: 'themes.textfarbe',
  background: 'themes.background',
  glow1: 'themes.glow1',
  glow2: 'themes.glow2',
  card: 'themes.card',
  project: 'themes.project',
  area: 'themes.area',
  knowledge: 'themes.knowledge'
}

/** Eigenes Theme mit Vorschau: Die ganze App zeigt sofort, was man einstellt. */
export function Themedesigner({ theme, abbrechen, speichern }: Eigenschaften) {
  const [speichert, setSpeichert] = useState(false)
  /** Ohne Änderung geht Abbrechen gleich, sonst braucht es einen zweiten Klick. */
  const [anfang] = useState(() => (theme.name ? '' : JSON.stringify(theme)))
  const [fragt, setFragt] = useState(false)
  const id = useId()
  const { erscheinung } = useAussehen()
  const systemDunkel = matchMedia('(prefers-color-scheme: dark)').matches
  const seite = erscheinung === 'system' ? (systemDunkel ? 'dark' : 'light') : erscheinung

  const setzeFarbe = (name: Farbname, wert: string): void => aendereEntwurf((alt) => ({ ...alt, [seite]: { ...alt[seite], [name]: wert } }))
  const setzeBaustein = (b: Baustein, wert: string): void =>
    aendereEntwurf((alt) => ({ ...alt, layout: liesLayout({ ...alt.layout, [b]: wert }) }))
  const probleme = schlechtLesbar(theme)
  /** Dock und schmale Leiste zeigen keine Namen, dort muss etwas anderes stehen. */
  const ohneNamen = theme.layout.menu === 'dock' || theme.layout.menu === 'icons'

  return (
    <section className="themedesigner">
      <div className="karte">
        <div className="designer-zeile">
          <label htmlFor={`${id}-name`}>{t('themes.name')}</label>
          <input id={`${id}-name`} type="text" autoFocus maxLength={40} placeholder={t('themes.meinTheme')} value={theme.name} onChange={(e) => aendereEntwurf((alt) => ({ ...alt, name: e.target.value }))} />
        </div>
        <div className="designer-aufbau">
          <Thememuster theme={theme} />
          <div>
            {bausteinnamen.map((b) => (
              <div key={b} className="designer-baustein">
                <span id={`${id}-${b}`}>{t(`themes.${b}`)}</span>
                <div className="umschalter" role="radiogroup" aria-labelledby={`${id}-${b}`}>
                  {bausteine[b].map((wert) => (
                    <button
                      key={wert}
                      role="radio"
                      aria-checked={theme.layout[b] === wert}
                      disabled={wert === 'none' && ohneNamen}
                      title={wert === 'none' && ohneNamen ? t('themes.symboleNoetig') : undefined}
                      onClick={() => setzeBaustein(b, wert)}
                    >
                      {t(`themes.${b}_${wert}` as Text)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="designer-zeile">
          <span id={`${id}-seite`}>{t('themes.farbenFuer')}</span>
          <div className="umschalter" role="radiogroup" aria-labelledby={`${id}-seite`}>
            {(['light', 'dark'] as const).map((e) => (
              <button key={e} role="radio" aria-checked={seite === e} onClick={() => void window.dashboard.setzeErscheinung(e)}>
                {t(`themes.${e}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="designer-farben">
          {farbnamen.map((n) => (
            <label key={n}>
              <input type="color" value={theme[seite][n]} onChange={(e) => setzeFarbe(n, e.target.value)} />
              {t(beschriftung[n])}
            </label>
          ))}
        </div>
        <button className="nebenknopf" onClick={() => aendereEntwurf((alt) => ausAkzent(alt[seite].accent, alt))}>
          {t('themes.ableiten')}
        </button>
        <div className="designer-regler">
          <label>
            {t('themes.radius')}
            <input type="range" min={0} max={28} value={theme.radius} onChange={(e) => aendereEntwurf((alt) => ({ ...alt, radius: Number(e.target.value) }))} />
          </label>
          <label>
            {t('themes.glass')}
            <input type="range" min={0} max={100} value={theme.glass} onChange={(e) => aendereEntwurf((alt) => ({ ...alt, glass: Number(e.target.value) }))} />
          </label>
        </div>
        {probleme.map((p) => (
          <p key={`${p.erscheinung}${p.was}`} className="abweichung">
            {t(p.was === 'text' ? 'themes.schlechtText' : 'themes.schlechtAkzent', { erscheinung: t(`themes.${p.erscheinung}`) })}
          </p>
        ))}
      </div>
      <div className="designer-ende">
        <button className="nebenknopf" onBlur={() => setFragt(false)} onClick={() => (fragt || JSON.stringify(theme) === anfang ? abbrechen() : setFragt(true))}>
          {fragt ? t('themes.wirklichVerwerfen') : t('allgemein.abbrechen')}
        </button>
        <button
          className="knopf"
          disabled={speichert}
          onClick={() => {
            setSpeichert(true)
            void speichern({ ...theme, name: theme.name.trim() || t('themes.meinTheme') }).finally(() => setSpeichert(false))
          }}
        >
          {t('themes.speichern')}
        </button>
      </div>
    </section>
  )
}
