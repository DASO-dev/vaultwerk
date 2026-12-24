import { useEffect, useMemo, useRef, useState } from 'react'
import { ausIso, brauchtHeute, isoTag, ohneVorsatz } from '../../../shared/heute'
import { baueLeiste } from '../../../shared/leiste'
import { istTagebuch } from '../../../shared/aufbau'
import { ausKalender, planeTermine, vaultTermine } from '../../../shared/termine'
import { minuten, tageBis } from '../../../shared/zeit'
import { Abhaken } from '../bausteine/Abhaken'
import { Gruppe } from '../bausteine/Gruppe'
import { Inline } from '../bausteine/Inline'
import { KeinVault } from '../bausteine/KeinVault'
import { useKalender } from '../reiter/heute/Kalenderwahl'
import { useHaken } from '../zustand/haken'
import { linkKlick } from '../zustand/links'
import { useJetzt, useTexte } from '../zustand/texte'
import { useVault } from '../zustand/vault'
import { datumsformat, t } from '../../../shared/sprache'

const brauche = (pfad: string): boolean => brauchtHeute(pfad) || istTagebuch(pfad)
const tagName = datumsformat({ weekday: 'short', day: '2-digit', month: '2-digit' })
/** So viele Termine passen in das kleine Fenster. */
const TERMINE = 4

/** Fenster unter dem Symbol in der Menüleiste */
export function Leiste() {
  const vault = useVault()
  const jetzt = useJetzt(null)
  const heute = isoTag(jetzt)
  const texte = useTexte(vault, brauche)
  const { stand } = useKalender(heute)
  const [hinweis, setHinweis] = useState('')
  const { setze, istFrisch } = useHaken(setHinweis)
  const daten = useMemo(() => texte && baueLeiste(texte, heute), [texte, heute])
  const termine = useMemo(
    () => (texte ? planeTermine(vaultTermine(texte), ausKalender(stand?.termine ?? []), heute).tage : []),
    [texte, stand, heute]
  )
  const inhalt = useRef<HTMLDivElement>(null)
  const fuss = useRef<HTMLElement>(null)

  // Das Fenster wird so hoch wie sein Inhalt, höchstens bis zur Grenze im Hauptprozess.
  useEffect(() => {
    if (!inhalt.current) return
    const beobachter = new ResizeObserver(
      ([e]) => void window.dashboard.meldeHoehe(e!.target.scrollHeight + (fuss.current?.offsetHeight ?? 0))
    )
    beobachter.observe(inhalt.current)
    return () => beobachter.disconnect()
  }, [])

  const m = jetzt.getHours() * 60 + jetzt.getMinutes()
  const kommend = termine
    .flatMap(({ tag, termine: t }) => t.map((termin) => ({ tag, termin })))
    .filter(({ tag, termin }) => tag !== heute || termin.bisTag > heute || !termin.von || minuten(termin.bis || termin.von) > m)
    .slice(0, TERMINE)
  const oeffne = (pfad?: string): void => void window.dashboard.oeffneDashboard(pfad)
  const gruppen = (daten?.gruppen ?? [])
    .map((g) => ({ ...g, aufgaben: g.aufgaben.filter((a) => !a.erledigt || istFrisch(a.pfad, a)) }))
    .filter((g) => g.aufgaben.length)
  const weiter = daten?.weitermachen

  return (
    <main
      className="panel leistenfenster"
      onKeyDown={(e) => e.key === 'Escape' && void window.dashboard.schliessePanel()}
      onClick={linkKlick((inhalt) => {
        const ziel = vault.kontext.aufloesen(inhalt.replace(/[#|].*$/, ''))
        oeffne(ziel.art === 'gefunden' ? ziel.pfad : undefined)
      })}
    >
      <div className="leistenrolle">
        <div ref={inhalt}>
          <header>
            <h1>{t('leiste.heute')}</h1>
            <p className="leise">{daten ? t('heute.offen', { n: daten.offen }) : ''}</p>
          </header>
          {vault.fehler ? (
            <KeinVault vault={vault} />
          ) : (
            <>
              {kommend.length > 0 && (
                <ul className="leistentermine">
                  {kommend.map(({ tag, termin }, i) => {
                    const abstand = tageBis(jetzt, ausIso(tag))
                    const wann = abstand === 0 ? '' : abstand === 1 ? t('termine.morgen') : tagName.format(ausIso(tag))
                    return (
                      <li key={i}>
                        <span className="uhrzeit">{[wann, termin.von].filter(Boolean).join(' ') || t('leiste.heute')}</span>
                        <Inline text={termin.titel} kontext={vault.kontext} />
                      </li>
                    )
                  })}
                </ul>
              )}
              {weiter && (
                <section className="gruppe">
                  <h3>{t('heute.weitermachen')}</h3>
                  <Abhaken erledigt={weiter.erledigt} setze={(an) => setze(weiter.pfad, weiter, an)}>
                    <Inline text={ohneVorsatz(weiter.text)} kontext={vault.kontext} />
                  </Abhaken>
                </section>
              )}
              {gruppen.map((g) => (
                <Gruppe key={g.pfad} gruppe={g} kontext={vault.kontext} oeffne={(pfad) => oeffne(pfad)} setze={setze} />
              ))}
              {daten && !weiter && !gruppen.length && <p className="leise">{t('panel.nichtsOffen')}</p>}
            </>
          )}
          {hinweis && (
            <p className="abweichung" role="status">
              {hinweis}
            </p>
          )}
        </div>
      </div>
      <footer ref={fuss}>
        <button className="knopf" onClick={() => void window.dashboard.oeffneSchnellnotiz()}>
          {t('schnellnotiz.titel')}
        </button>
        <button className="nebenknopf" onClick={() => oeffne()}>
          Vaultwerk
        </button>
      </footer>
    </main>
  )
}
