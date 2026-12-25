import { Fragment, useMemo, useState } from 'react'
import type { Aufgabe } from '../../../../shared/aufgaben'
import {
  ausIso,
  baueHeute,
  brauchtHeute,
  isoTag,
  neueTagesnotiz,
  ohneVorsatz,
  type Aufgabengruppe
} from '../../../../shared/heute'
import { aufbau, istTagebuch, tagesdatum, tagesnotizPfad } from '../../../../shared/aufbau'
import { baueProjekte, istAktiv, kurzstand, naechsterSchritt, tagebuchLinks, type Projekt } from '../../../../shared/projekte'
import { vaultTermine } from '../../../../shared/termine'
import { vorTagen } from '../../../../shared/zeit'
import { datumsformat, t } from '../../../../shared/sprache'
import { Abhaken } from '../../bausteine/Abhaken'
import { Gruppe } from '../../bausteine/Gruppe'
import { Inline } from '../../bausteine/Inline'
import { Karte } from '../../bausteine/Karte'
import { KeinVault } from '../../bausteine/KeinVault'
import type { Oeffne } from '../../bausteine/Quelle'
import { Symbol } from '../../bausteine/Symbol'
import type { NotizKontext } from '../../notiz/kontext'
import { zustaende } from '../../../../shared/notizwoerter'
import { useRuhigeSchreibzeile } from '../../zustand/schreibzeile'
import { useHaken, type SetzeHaken } from '../../zustand/haken'
import { linkKlick } from '../../zustand/links'
import { useJetzt, useTexte } from '../../zustand/texte'
import { Tageskarte } from '../notizen/Tageskarte'
import { beginneProjekt } from '../projekte/Projekte'
import { heutekarten, type Reitereigenschaften } from '../verzeichnis'
import { Termine } from './Termine'
import { WeitereAufgaben } from './WeitereAufgaben'
import { Wetterkopf } from './Wetterkopf'

const langesDatum = datumsformat({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const kurzerTag = datumsformat({ day: 'numeric', month: 'long' })
const langerTag = datumsformat({ weekday: 'long', day: '2-digit', month: '2-digit' })

/** So viele Projekte zeigt die Startseite, der Rest ist aufklappbar. */
const PROJEKTE = 6

const brauchtStart = (pfad: string): boolean => brauchtHeute(pfad) || istTagebuch(pfad)

export function Heute({ vault, zeit, oeffne, zuProjekt, zuReiter, sichtbar: sichtbareReiter, beiLink, melde }: Reitereigenschaften) {
  const jetzt = useJetzt(zeit)
  const heute = isoTag(jetzt)
  const { kontext } = vault
  const texte = useTexte(vault, brauchtStart)
  const daten = useMemo(() => texte && baueHeute(texte, heute), [texte, heute])
  const alle = useMemo(() => (texte ? baueProjekte(texte, kontext.aufloesen) : []), [texte, kontext])
  const projekte = useMemo(() => alle.filter(istAktiv), [alle])
  const fristen = useMemo(() => (texte ? vaultTermine(texte).filter((x) => x.frist && x.bisTag < heute) : []), [texte, heute])
  const spaet = useMemo(() => new Set((daten?.ueberfaellig ?? []).flatMap((g) => g.aufgaben.map((a) => `${a.pfad}:${a.zeile}`))), [daten])
  const andere = useMemo(() => alle.filter((p) => !istAktiv(p) && !(zustaende as readonly string[]).includes(p.status)), [alle])
  const { setze, istFrisch } = useHaken(melde)
  const seite = useRuhigeSchreibzeile(!vault.fehler)

  if (vault.fehler) return <KeinVault vault={vault} />

  const sichtbar = (gruppen: Aufgabengruppe[]): Aufgabengruppe[] =>
    gruppen
      .map((g) => ({ ...g, aufgaben: g.aufgaben.filter((a) => !a.erledigt || istFrisch(a.pfad, a)) }))
      .filter((g) => g.aufgaben.length)
  const weiter = daten?.weitermachen
  // Was oben groß steht, kommt in der Liste nicht noch einmal.
  const ohneWeiter = (g: Aufgabengruppe): Aufgabengruppe => (g.pfad === weiter?.pfad ? { ...g, aufgaben: g.aufgaben.filter((a) => a.zeile !== weiter.zeile) } : g)
  const gruppen = sichtbar((daten?.gruppen ?? []).map(ohneWeiter))
  const aeltere = sichtbar((daten?.aeltere ?? []).map(ohneWeiter))
  const ueberfaellig = sichtbar((daten?.ueberfaellig ?? []).map(ohneWeiter))
  const zaehle = (liste: Aufgabengruppe[]): number =>
    liste.reduce((summe, g) => summe + g.aufgaben.filter((a) => !a.erledigt).length, 0)

  return (
    <div ref={seite} className="heute startseite" onClick={linkKlick(beiLink)}>
      <header className="startkopf">
        <div>
          <h1>{t('heute.titel')}</h1>
          <p className="leise">{langesDatum.format(jetzt)}</p>
        </div>
        <Wetterkopf melde={melde} />
      </header>

      {daten && texte && (
        <div className="spalten">
          <div className="spalte">
            <Weitermachen aufgabe={daten.weitermachen} hatTage={[...texte.keys()].some(tagesdatum)} kontext={kontext} oeffne={oeffne} setze={setze} />
            <Karte titel={t('heute.aufgaben')} zusatz={t('heute.offen', { n: zaehle([...ueberfaellig, ...gruppen, ...aeltere]) + Number(!!weiter) })}>
              {ueberfaellig.length + fristen.length > 0 && (
                <section className="ueberfaellig">
                  <h3>{t('heute.ueberfaellig')}</h3>
                  {fristen.map((f) => (
                    <p key={f.pfad}>
                      <button className="quelle" onClick={() => zuProjekt(f.pfad)}>
                        {f.quelle}
                      </button>{' '}
                      {t('heute.fristWar', { tag: kurzerTag.format(ausIso(f.bisTag)) })}
                    </p>
                  ))}
                  {ueberfaellig.map((g) => (
                    <Gruppe key={g.pfad} gruppe={g} kontext={kontext} oeffne={oeffne} setze={setze} />
                  ))}
                </section>
              )}
              {gruppen.map((g) => (
                <Gruppe key={g.pfad} gruppe={g} kontext={kontext} oeffne={oeffne} setze={setze} />
              ))}
              {!gruppen.length && !ueberfaellig.length && <p className="leise">{t('heute.nichtsOffen')}</p>}
              {aeltere.length > 0 && (
                <details className="gruppe aeltere">
                  <summary>{t('heute.aeltere', { n: zaehle(aeltere) })}</summary>
                  {aeltere.map((g) => (
                    <Gruppe key={g.pfad} gruppe={g} kontext={kontext} oeffne={oeffne} setze={setze} />
                  ))}
                </details>
              )}
              <WeitereAufgaben vault={vault} schonDa={spaet} auf={!gruppen.length && !ueberfaellig.length && !weiter} oeffne={oeffne} setze={setze} istFrisch={istFrisch} />
            </Karte>
            {tagesnotizPfad(heute) && (
            <Tageskarte
              key={heute}
              titel={t('heute.tagesnotiz')}
              pfad={tagesnotizPfad(heute)}
              vorlage={() => neueTagesnotiz(heute, tagebuchLinks(vault.nachPfad.keys(), heute))}
              fehlt={t('heute.tagesnotizFehlt')}
              knopf={t('heute.tagesnotizAnlegen')}
              vault={vault}
              beiLink={beiLink}
              melde={melde}
            />
            )}
          </div>

          <div className="spalte">
            <Termine texte={texte} jetzt={jetzt} kontext={kontext} oeffne={oeffne} melde={melde} />
            {heutekarten(sichtbareReiter).map(({ reiter, Karte }) => (
              <Karte key={reiter} texte={texte} jetzt={jetzt} kontext={kontext} zumReiter={() => zuReiter(reiter)} />
            ))}
            <Projektzeilen
              projekte={projekte}
              andere={andere}
              jetzt={jetzt}
              kontext={kontext}
              zuProjekt={zuProjekt}
              {...(!alle.length && sichtbareReiter.includes('projekte')
                ? {
                    beginne: () => {
                      beginneProjekt()
                      zuReiter('projekte')
                    }
                  }
                : {})}
            />
          </div>
        </div>
      )}
    </div>
  )
}

interface ProjektEigenschaften {
  projekte: Projekt[]
  /** Mit einem Status, den die App nicht kennt, zum Beispiel "geplant" */
  andere: Projekt[]
  jetzt: Date
  kontext: NotizKontext
  zuProjekt: (pfad: string) => void
  /** Nur solange es noch gar kein Projekt gibt */
  beginne?: () => void
}

function Projektzeilen({ projekte, andere, jetzt, kontext, zuProjekt, beginne }: ProjektEigenschaften) {
  const [alle, setAlle] = useState(false)
  const kurz = !alle && projekte.length > PROJEKTE
  return (
    <Karte titel={t('heute.projekte')} zusatz={t('heute.projekteAktiv', { n: projekte.length })}>
      <ul className="projektstaende">
        {(kurz ? projekte.slice(0, PROJEKTE) : projekte).map((p) => {
          const schritt = naechsterSchritt(p)
          const zuletzt = p.verlauf[0]?.datum
          return (
            <li key={p.pfad}>
              <div>
                <button className="projektlink" onClick={() => zuProjekt(p.pfad)}>
                  {p.name}
                </button>
                <p className="projektschritt leise">
                  {schritt ? <Inline text={schritt} kontext={kontext} /> : t('heute.keinSchritt')}
                </p>
              </div>
              <div className="projektzahl">
                <span>{kurzstand(p)}</span>
                {zuletzt && <span className="leise">{vorTagen(ausIso(zuletzt), jetzt)}</span>}
              </div>
            </li>
          )
        })}
      </ul>
      {beginne ? (
        <div className="notiz-fehlt">
          <p className="leise">{t('heute.erstesProjekt')}</p>
          <button className="nebenknopf" onClick={beginne}>
            {t('neu.titel')}
          </button>
        </div>
      ) : (
        !projekte.length && <p className="leise">{t('heute.keinProjekt')}</p>
      )}
      {kurz && (
        <button className="mehr" onClick={() => setAlle(true)}>
          {t('heute.weitere', { n: projekte.length - PROJEKTE })}
        </button>
      )}
      {andere.length > 0 && (
        <p className="leise projekte-andere">
          {t('heute.andererStatus')}{' '}
          {andere.map((p, i) => (
            <Fragment key={p.pfad}>
              {i > 0 && ', '}
              <button className="quelle" onClick={() => zuProjekt(p.pfad)}>
                {p.name}
              </button>{' '}
              ({p.status})
            </Fragment>
          ))}
        </p>
      )}
    </Karte>
  )
}

function Weitermachen({ aufgabe, hatTage, kontext, oeffne, setze }: { aufgabe: Aufgabe | null; hatTage: boolean; kontext: NotizKontext; oeffne: Oeffne; setze: SetzeHaken }) {
  if (!aufgabe) {
    return (
      <Karte titel={t('heute.weitermachen')}>
        <p className="leise">{hatTage ? t('heute.nichtsOffenInNotizen') : t(aufbau().tagesnotizen ? 'heute.ohneTagesnotizen' : 'heute.ohneOrdner')}</p>
      </Karte>
    )
  }
  const datum = tagesdatum(aufgabe.pfad)
  // Die Karte heißt schon so, der Vorsatz aus der Notiz wäre doppelt.
  const text = ohneVorsatz(aufgabe.text)
  return (
    <Karte titel={t('heute.weitermachen')} zusatz={datum && t('heute.tagesnotizVom', { tag: langerTag.format(ausIso(datum)) })}>
      <div className="weiter-text">
        <Abhaken key={`${aufgabe.pfad} ${aufgabe.kern}`} erledigt={aufgabe.erledigt} setze={(an) => setze(aufgabe.pfad, aufgabe, an)}>
          <Inline text={text} kontext={kontext} />
        </Abhaken>
      </div>
      {aufgabe.zusatz.map((z, i) => (
        <p className="leise" key={i}>
          <Inline text={z} kontext={kontext} />
        </p>
      ))}
      <button className="knopf" onClick={(e) => oeffne(aufgabe.pfad, e.metaKey)}>
        {t('heute.notizOeffnen')}
        <Symbol name="pfeil" groesse={16} />
      </button>
    </Karte>
  )
}
