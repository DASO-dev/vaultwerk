import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { liesKopf, setzeEigenschaft } from '../../../../shared/markdown'
import { anzeigename, dateiart, ordnerVon } from '../../../../shared/pfad'
import { t } from '../../../../shared/sprache'
import { Symbol } from '../../bausteine/Symbol'
import { Ansicht, type EditorGriff } from '../../notiz/Ansicht'
import { bildadresse } from '../../notiz/kontext'
import type { Stand } from '../../zustand/dokument'
import { dokumente, useStand } from '../../zustand/dokumente'
import type { Ort } from '../../zustand/tabs'
import type { Vault } from '../../zustand/vault'
import { Kopfdaten } from './Kopfdaten'
import { Rueckverweise } from './Rueckverweise'
import { Konflikt } from './Konflikt'
import { Staende } from './Staende'

interface Eigenschaften {
  ort: Ort
  vault: Vault
  beiLink: (inhalt: string, neuerTab: boolean) => void
}

/** Merkt sich pro Datei, wo zuletzt gelesen wurde. */
const scrollstellen = new Map<string, number>()

export function Datei({ ort, vault, beiLink, oeffne: zeige }: Eigenschaften & { oeffne: (ort: Ort) => void }) {
  const [fehler, setFehler] = useState('')
  const [stand, setStand] = useState<Stand | null>(null)
  const { pfad } = ort
  const art = dateiart(pfad)
  const eintrag = vault.nachPfad.get(pfad)
  const version = eintrag ? `${eintrag.geaendert}:${eintrag.groesse}` : 'fehlt'
  // Beim Umbenennen bleiben Zeit und Größe gleich. So findet sich der neue Name.
  const letzter = useRef(eintrag)
  if (eintrag) letzter.current = eintrag
  const war = letzter.current
  const jetzt = !eintrag && war && war.groesse > 0 ? vault.eintraege.filter((e) => e.art === war.art && e.geaendert === war.geaendert && e.groesse === war.groesse) : []
  const neuerPfad = jetzt.length === 1 ? jetzt[0]!.pfad : ''
  const inObsidian = art === 'notiz' || art === 'obsidian'

  const oeffne = async (): Promise<void> => {
    setFehler('')
    try {
      if (art === 'notiz') await dokumente.hole(pfad).sichere()
      await window.dashboard.oeffneExtern(pfad)
    } catch {
      setFehler(t('datei.oeffnenFehler'))
    }
  }

  return (
    <article className="datei">
      <header className="dateikopf">
        <span className="leise">{ordnerVon(pfad).replaceAll('/', ' / ') || t('allgemein.hauptordner')}</span>
        {fehler && <span role="alert">{fehler}</span>}
        {stand && !ort.staende && <Speicherstand stand={stand} />}
        {art === 'notiz' && !ort.staende && (
          <button className="nebenknopf" onClick={() => zeige({ pfad, abschnitt: '', staende: true })}>
            {t('staende.titel')}
          </button>
        )}
        {eintrag && (
          <button className="nebenknopf" onClick={() => void oeffne()}>
            {inObsidian ? t('datei.inObsidian') : t('allgemein.oeffnen')}
          </button>
        )}
      </header>
      {art === 'notiz' && ort.staende ? (
        <Staende pfad={pfad} version={version} zurNotiz={() => zeige({ pfad, abschnitt: '' })} />
      ) : art === 'notiz' ? (
        <Notiz
          ort={ort}
          version={version}
          vault={vault}
          beiLink={beiLink}
          beiStand={setStand}
          neuerPfad={neuerPfad}
          zeige={(p) => zeige({ pfad: p, abschnitt: '' })}
        />
      ) : !eintrag ? (
        <Mitteilung text={vault.laedt ? t('allgemein.liestVault') : t('datei.gibtEsNicht')} />
      ) : art === 'bild' ? (
        <div className="bildflaeche">
          <img src={bildadresse(pfad, eintrag.geaendert)} alt={anzeigename(pfad)} />
        </div>
      ) : (
        <Mitteilung
          symbol={art === 'pdf' ? 'pdf' : 'datei'}
          titel={anzeigename(pfad)}
          text={inObsidian ? t('datei.nurObsidian') : t('datei.standardprogramm')}
        />
      )}
    </article>
  )
}

export function Speicherstand({ stand }: { stand: Stand }) {
  if (stand.zustand === 'fehler' && stand.schreibbar) {
    return (
      <span className="speicherstand warnung" role="alert">
        {t('speicher.nicht')}
      </span>
    )
  }
  if (stand.zustand === 'geaendert') return <span className="speicherstand leise">{t('speicher.laeuft')}</span>
  if (stand.zustand === 'sauber') {
    return <span className="speicherstand leise">{t(stand.schreibbar ? 'speicher.fertig' : 'speicher.nurLesbar')}</span>
  }
  return null
}

function Mitteilung({ symbol, titel, text }: { symbol?: 'pdf' | 'datei'; titel?: string; text: string }) {
  return (
    <div className="platzhalter">
      {symbol && <Symbol name={symbol} groesse={44} />}
      {titel && <h2>{titel}</h2>}
      <p className="leise">{text}</p>
    </div>
  )
}

interface NotizEigenschaften extends Eigenschaften {
  version: string
  beiStand: (stand: Stand) => void
  /** Teil der Startseite: ohne Eigenschaften und ohne eigenes Scrollen */
  eingebettet?: boolean
  /** So heißt die Notiz jetzt, wenn sie woanders umbenannt wurde */
  neuerPfad?: string
  zeige?: (pfad: string) => void
}

export function Notiz({ ort, version, vault, beiLink, beiStand, eingebettet = false, neuerPfad = '', zeige }: NotizEigenschaften) {
  const { pfad, abschnitt, sprung, suche } = ort
  const [dokument] = useState(() => dokumente.hole(pfad))
  const stand = useStand(dokument)
  const rolle = useRef<HTMLDivElement>(null)
  const griff = useRef<EditorGriff | null>(null)

  useEffect(() => void dokument.pruefe(), [dokument, version])
  useEffect(() => () => void dokumente.verlasse(dokument), [dokument])
  useEffect(() => beiStand(stand), [stand, beiStand])

  const zeigtText = stand.zustand === 'sauber' || stand.zustand === 'geaendert' || (stand.zustand === 'fehler' && stand.schreibbar)
  useLayoutEffect(() => {
    const flaeche = rolle.current
    if (!zeigtText || !flaeche || eingebettet) return
    if (!abschnitt) flaeche.scrollTop = scrollstellen.get(pfad) ?? 0
    const merke = (): void => void scrollstellen.set(pfad, flaeche.scrollTop)
    flaeche.addEventListener('scroll', merke, { passive: true })
    return () => flaeche.removeEventListener('scroll', merke)
    // Der Abschnitt zählt nur beim ersten Öffnen.
  }, [zeigtText, pfad])

  const eigenschaften = useMemo(() => liesKopf(stand.text).eigenschaften, [stand.text])

  if (stand.zustand === 'konflikt') return <Konflikt dokument={dokument} stand={stand} />
  if (stand.zustand === 'weg') {
    if (!neuerPfad || !zeige) return <Mitteilung text={t('datei.notizWeg')} />
    return (
      <div className="platzhalter">
        <p className="leise">{t('datei.umbenannt', { name: anzeigename(neuerPfad) })}</p>
        <button className="nebenknopf" onClick={() => zeige(neuerPfad)}>
          {t('allgemein.oeffnen')}
        </button>
      </div>
    )
  }
  if (stand.zustand === 'laedt') return null
  if (!zeigtText) return <Mitteilung text={t('datei.lesenFehler')} />
  return (
    <div className={eingebettet ? 'notiz-eingebettet' : 'notizflaeche'} ref={rolle}>
      <div className="notizblatt">
        {!eingebettet && eigenschaften.length > 0 && (
          <Kopfdaten
            liste={eigenschaften}
            schreibbar={stand.schreibbar}
            setze={(nummer, name, wert) => {
              const aenderung = griff.current && setzeEigenschaft(griff.current.text(), nummer, name, wert)
              if (aenderung) griff.current?.aendere(aenderung)
            }}
          />
        )}
        <Ansicht
          pfad={dokument.pfad}
          text={stand.text}
          schreibbar={stand.schreibbar}
          abschnitt={abschnitt}
          sprung={sprung}
          suche={suche}
          allein={!eingebettet}
          kontext={vault.kontext}
          griff={griff}
          beiAenderung={(text) => dokument.tippe(text)}
          beiLink={beiLink}
        />
        {!eingebettet && zeige && <Rueckverweise pfad={pfad} vault={vault} zeige={zeige} />}
      </div>
    </div>
  )
}
