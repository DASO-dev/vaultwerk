import { useCallback, useEffect, useState } from 'react'
import { erscheinungen } from '../../../../shared/schnittstelle'
import { t } from '../../../../shared/sprache'
import { ausgangstheme, istStandardLayout, mitgelieferteThemes, neueKennung, STANDARD_THEME, type Theme } from '../../../../shared/themes'
import { setzeEntwurf, useAussehen, useEntwurf } from '../../zustand/theme'
import { useBibliothek } from './bibliothek'
import { Themedesigner } from './Themedesigner'
import { Thememuster } from './Thememuster'

export function Themes({ melde }: { melde: (hinweis: string) => void }) {
  const aussehen = useAussehen()
  const [eigene, setEigene] = useState<Theme[]>([])
  const entwurf = useEntwurf()
  const bibliothek = useBibliothek()
  const lies = useCallback((): Promise<void> => window.dashboard.listeThemes().then(setEigene, () => undefined), [])
  useEffect(() => void lies(), [lies])

  const versuche = (arbeit: Promise<unknown>): Promise<void> => arbeit.then(() => lies()).catch(() => melde(t('themes.fehler')))
  const aktiv = aussehen.theme?.id ?? STANDARD_THEME
  const mitgeliefert = mitgelieferteThemes()
  const gestalte = (vorlage: Theme): void => setzeEntwurf({ ...vorlage, id: 'neu', author: '', version: '1.0.0', name: '' })

  if (entwurf) {
    return (
      <Themedesigner
        theme={entwurf}
        abbrechen={() => setzeEntwurf(null)}
        speichern={async (fertig) => {
          const id = fertig.id === 'neu' ? neueKennung(fertig.name, new Set([...eigene, ...mitgeliefert].map((x) => x.id))) : fertig.id
          try {
            await window.dashboard.sichereTheme({ ...fertig, id })
            await window.dashboard.waehleTheme(id)
            await lies()
            setzeEntwurf(null)
          } catch {
            melde(t('themes.fehler'))
          }
        }}
      />
    )
  }

  const kachel = (theme: Theme | null) => {
    const id = theme?.id ?? STANDARD_THEME
    const eigenes = !!theme && eigene.some((x) => x.id === id)
    return (
      <li key={id} className="themekachel" data-aktiv={id === aktiv || undefined}>
        <button aria-pressed={id === aktiv} onClick={() => void versuche(window.dashboard.waehleTheme(id))}>
          <Thememuster theme={theme ?? ausgangstheme()} />
          <strong>{theme?.name ?? 'Vaultwerk'}</strong>
          <span className="leise">{!theme ? t('erweiterungen.mitgeliefert') : theme.author ? t('themes.von', { name: theme.author }) : t('themes.deins')}</span>
        </button>
        <div className="themekachel-knoepfe">
          {eigenes ? (
            <>
              <button className="mehr" onClick={() => setzeEntwurf(theme)}>
                {t('themes.bearbeiten')}
              </button>
              <button className="mehr" onClick={() => void versuche(window.dashboard.exportiereTheme(id).then((ja) => ja && melde(t('themes.exportiert'))))}>
                {t('themes.exportieren')}
              </button>
              <Loeschknopf loesche={() => void versuche(window.dashboard.loescheTheme(id))} />
            </>
          ) : (
            <button className="mehr" onClick={() => gestalte(theme ?? ausgangstheme())}>
              {t('themes.kopieren')}
            </button>
          )}
        </div>
      </li>
    )
  }

  const weitere = (bibliothek?.themes ?? []).filter((x) => ![...mitgeliefert, ...eigene].some((y) => y.id === x.id))
  const ausBibliothek = (x: Theme) => (
    <li key={x.id} className="themekachel">
      <button onClick={() => void versuche(window.dashboard.sichereTheme(x).then(() => window.dashboard.waehleTheme(x.id)))}>
        <Thememuster theme={x} />
        <strong>{x.name}</strong>
        <span className="leise">{x.author && t('themes.von', { name: x.author })}</span>
      </button>
    </li>
  )
  const gruppe = (titel: string, liste: readonly (Theme | null)[]) =>
    liste.length > 0 && (
      <section className="themegruppe">
        {titel && <h2>{titel}</h2>}
        <ul className="themeliste">{liste.map((x) => (x && weitere.includes(x) ? ausBibliothek(x) : kachel(x)))}</ul>
      </section>
    )

  return (
    <section aria-label={t('themes.titel')}>
      <p className="leise">{t('themes.text')}</p>
      <div className="themes-kopf">
        <div className="umschalter" role="radiogroup" aria-label={t('themes.erscheinung')}>
          {erscheinungen.map((e) => (
            <button key={e} role="radio" aria-checked={aussehen.erscheinung === e} onClick={() => void window.dashboard.setzeErscheinung(e)}>
              {t(`themes.${e}`)}
            </button>
          ))}
        </div>
        <button className="nebenknopf" onClick={() => gestalte(aussehen.theme ?? ausgangstheme())}>
          {t('themes.eigenes')}
        </button>
        <button
          className="nebenknopf"
          onClick={() =>
            void versuche(
              window.dashboard.importiereTheme().then(async ({ id, fehler }) => {
                if (fehler) melde(fehler)
                if (id) await window.dashboard.waehleTheme(id)
              })
            )
          }
        >
          {t('themes.importieren')}
        </button>
      </div>
      {gruppe('', [null])}
      {gruppe(t('themes.deine'), eigene)}
      {gruppe(t('themes.designs'), mitgeliefert.filter((x) => !istStandardLayout(x.layout)))}
      {gruppe(t('themes.farben'), mitgeliefert.filter((x) => istStandardLayout(x.layout)))}
      {gruppe(t('bibliothek.titel'), weitere)}
    </section>
  )
}

/** Erst beim zweiten Klick, denn das Theme ist danach weg. */
export function Loeschknopf({ loesche }: { loesche: () => void }) {
  const [sicher, setSicher] = useState(false)
  return (
    <button className="mehr" data-sicher={sicher || undefined} onClick={() => (sicher ? loesche() : setSicher(true))} onBlur={() => setSicher(false)}>
      {sicher ? t('themes.wirklichLoeschen') : t('themes.loeschen')}
    </button>
  )
}
