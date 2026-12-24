import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { isoTag } from '../../shared/heute'
import { zerlegeWikilink } from '../../shared/links'
import { brauchtEinrichtung } from '../../shared/einrichtung'
import type { Fensterziel, Reiter } from '../../shared/schnittstelle'
import { istReiter } from '../../shared/seitenleiste'
import { Auswahl } from './bausteine/Auswahl'
import { Blitzsuche, merkeGeoeffnet } from './bausteine/Blitzsuche'
import { Einrichtung, HINWEIS, type Schritt } from './bausteine/Einrichtung'
import { Einstellungsfenster } from './bausteine/Einstellungsfenster'
import { Zugriffshinweis } from './bausteine/KeinVault'
import { NeueNotiz } from './bausteine/NeueNotiz'
import { Seitenleiste } from './bausteine/Seitenleiste'
import { Sicherungsliste } from './bausteine/Sicherungsliste'
import { Willkommen } from './bausteine/Willkommen'
import { Vorschau, vorschautage, type Vorschautag } from './bausteine/Vorschau'
import { Entwurfsleiste } from './reiter/erweiterungen/Entwurfsleiste'
import { zeigeThemes } from './reiter/erweiterungen/Erweiterungen'
import { merkeProjekt } from './reiter/projekte/Projekte'
import { findeAnsicht } from './reiter/verzeichnis'
import { dokumente } from './zustand/dokumente'
import { useReiter } from './zustand/ordnung'
import { aktiverTab, leer, ortVon, tabSchritt, type Ort } from './zustand/tabs'
import { useVault } from './zustand/vault'
import { t } from '../../shared/sprache'

interface Rueckfrage {
  pfade: string[]
  abschnitt: string
  neuerTab: boolean
}

/** Schaut beim Öffnen und bei jeder Rückkehr nach, ob die App inzwischen ausgetauscht wurde. */
function useErsetzt(): boolean {
  const [ersetzt, setErsetzt] = useState(false)
  useEffect(() => {
    const pruefe = (): void => void window.dashboard.istErsetzt().then(setErsetzt, () => undefined)
    pruefe()
    window.addEventListener('focus', pruefe)
    const uhr = setInterval(pruefe, 60_000)
    return () => {
      window.removeEventListener('focus', pruefe)
      clearInterval(uhr)
    }
  }, [])
  return ersetzt
}

export function App() {
  const [gewaehlt, setReiter] = useState<Reiter>('heute')
  const [testkopie, setTestkopie] = useState(false)
  const [tag, setTag] = useState<Vorschautag>('heute')
  const [tabs, sende] = useReducer(tabSchritt, leer)
  const [offen, setOffen] = useState<ReadonlySet<string>>(new Set())
  const [frage, setFrage] = useState<Rueckfrage | null>(null)
  const [hinweis, setHinweis] = useState('')
  /** Zählt Klicks auf Mitteilungen, damit die Projektseite auch dann wechselt, wenn sie schon offen ist */
  const [aufruf, setAufruf] = useState(0)
  /** Ordnerbaum: offen, wenn er bewusst aufgerufen wird, sonst nur die Notiz */
  const [baumOffen, setBaumOffen] = useState(true)
  const [dialog, setDialog] = useState<'suche' | 'einstellungen' | 'sicherungen' | 'neueNotiz' | null>(null)
  const vault = useVault()
  const { sichtbar } = useReiter(vault)
  // Ist „Heute“ ausgeblendet oder fehlt der Ordner, beginnt es mit dem ersten Reiter, den es gibt.
  const reiter = sichtbar.includes(gewaehlt) ? gewaehlt : sichtbar[0]!
  const ansicht = findeAnsicht(reiter)
  /** Neue Version auf GitHub, leer ohne */
  const [neu, setNeu] = useState('')
  useEffect(() => {
    const schaue = (): void => void window.dashboard.schaueNachNeuem().then(setNeu, () => undefined)
    schaue()
    const uhr = setInterval(schaue, 6 * 60 * 60_000)
    return () => clearInterval(uhr)
  }, [])
  const ersetzt = useErsetzt()
  const [einrichten, setEinrichten] = useState<{ schritt: Schritt; erstesMal: boolean } | null>(null)

  const waehleReiter = useCallback((ziel: Reiter): void => {
    if (ziel === 'notizen') setBaumOffen(true)
    setReiter(ziel)
  }, [])

  const stand = useRef({ reiter, aktiv: tabs.aktiv })
  stand.current = { reiter, aktiv: tabs.aktiv }

  useEffect(() => {
    void window.dashboard.istTestkopie().then(setTestkopie)
    const sichere = (): void => void dokumente.sichereAlle()
    // Wer zu Obsidian wechselt, soll dort sofort den neuesten Stand sehen.
    window.addEventListener('blur', sichere)
    const abmelden = window.dashboard.beiSchliessen(() => dokumente.sichereAlle())
    return () => {
      window.removeEventListener('blur', sichere)
      abmelden()
    }
  }, [])

  useEffect(() => {
    return window.dashboard.beiBefehl((befehl) => {
      if (istReiter(befehl)) return waehleReiter(befehl)
      if (befehl === 'sichern') return void dokumente.sichereAlle()
      // Über einem offenen Fenster wie der PDF-Vorschau geht kein zweites auf.
      if (befehl === 'suche' || befehl === 'einstellungen' || befehl === 'neueNotiz') {
        if (!document.querySelector('dialog[open]')) setDialog(befehl)
        return
      }
      if (stand.current.reiter !== 'notizen') return
      if (befehl === 'zurueck' || befehl === 'vor') sende({ art: befehl })
      if (befehl === 'tabSchliessen' && stand.current.aktiv !== null) {
        sende({ art: 'schliesse', id: stand.current.aktiv })
      }
    })
  }, [])

  useEffect(() => {
    if (!hinweis) return
    const uhr = setTimeout(() => setHinweis(''), 4000)
    return () => clearTimeout(uhr)
  }, [hinweis])

  const oeffne = useCallback((ort: Ort, neuerTab: boolean): void => {
    sende({ art: 'oeffne', ort, neuerTab })
    // Wer von einem Dashboard kommt, will die Notiz sehen und nicht die Ordner.
    if (stand.current.reiter !== 'notizen') setBaumOffen(false)
    setReiter('notizen')
  }, [])

  useEffect(() => window.dashboard.beiHinweis(setHinweis), [])

  // Aufträge aus der Menüleiste und aus Mitteilungen
  useEffect(() => {
    const zeige = (ziel: Fensterziel | null): void => {
      if (!ziel) return
      if (!ziel.projekt) return oeffne({ pfad: ziel.pfad, abschnitt: '' }, false)
      merkeProjekt(ziel.pfad)
      setAufruf((n) => n + 1)
      setReiter('projekte')
    }
    void window.dashboard.holeZiel().then(zeige)
    return window.dashboard.beiZiel(zeige)
  }, [oeffne])

  /** null, solange noch nicht feststeht, ob es der erste Start ist */
  const [willkommen, setWillkommen] = useState<boolean | null>(null)
  useEffect(() => void window.dashboard.istBegruesst().then((ja) => setWillkommen(!ja), () => setWillkommen(false)), [])

  // Ein Vault ohne die nötigen Ordner wird beim Öffnen einmal eingerichtet. Erst wenn alles gelesen ist, steht das fest.
  const fremd = !window.dashboard.eingerichtet && !vault.laedt && !vault.fehler && brauchtEinrichtung((p) => vault.nachPfad.has(p))
  useEffect(() => {
    // Erst die Begrüßung, dann der Vault
    if (fremd && willkommen === false) setEinrichten({ schritt: 'ordner', erstesMal: true })
  }, [fremd, willkommen])
  useEffect(() => {
    const text = sessionStorage.getItem(HINWEIS)
    if (!text) return
    setHinweis(text)
    // Im Entwicklungsmodus läuft dieser Effekt doppelt.
    const uhr = setTimeout(() => sessionStorage.removeItem(HINWEIS), 500)
    return () => clearTimeout(uhr)
  }, [])

  const tab = aktiverTab(tabs)
  const offenerPfad = tab && ortVon(tab).pfad
  useEffect(() => {
    if (offenerPfad) merkeGeoeffnet(offenerPfad)
  }, [offenerPfad])
  const folgeLink = (inhalt: string, neuerTab: boolean): void => {
    const { ziel, abschnitt } = zerlegeWikilink(inhalt)
    if (!ziel) {
      // [[#Abschnitt]] meint die geöffnete Notiz.
      if (reiter === 'notizen' && tab) oeffne({ pfad: ortVon(tab).pfad, abschnitt }, neuerTab)
      return
    }
    const treffer = vault.kontext.aufloesen(ziel)
    if (treffer.art === 'gefunden') oeffne({ pfad: treffer.pfad, abschnitt }, neuerTab)
    else if (treffer.art === 'mehrdeutig') setFrage({ pfade: treffer.pfade, abschnitt, neuerTab })
    else setHinweis(t('app.linkFehlt', { ziel }))
  }

  // Beim allerersten Start gibt es noch nichts zu zeigen. Eine leere App hinter der Begrüßung sähe kaputt aus.
  if (!window.dashboard.hatVault) {
    return (
      <div className="fenster">
        <aside className="leiste" />
        <main className="buehne">
          <div className="ziehflaeche" />
        </main>
        <Willkommen vault={vault} schliesse={() => undefined} />
      </div>
    )
  }

  return (
    <div className="fenster">
      <Seitenleiste
        reiter={reiter}
        sichtbar={sichtbar}
        melde={setHinweis}
        waehle={waehleReiter}
        suche={() => setDialog('suche')}
        einstellungen={() => setDialog('einstellungen')}
      >
        {testkopie && <Vorschau tag={tag} waehle={setTag} />}
      </Seitenleiste>
      <main className="buehne">
        <div className="ziehflaeche" />
        <div className={ansicht?.voll ? 'inhalt voll' : 'inhalt'} key={reiter}>
          {ansicht && (
            <ansicht.Ansicht
              key={`${tag} ${aufruf}`}
              vault={vault}
              zeit={testkopie ? vorschautage[tag].zeit : null}
              oeffne={(pfad, neuerTab) => oeffne({ pfad, abschnitt: '' }, neuerTab)}
              beiLink={folgeLink}
              melde={setHinweis}
              zuReiter={waehleReiter}
              sichtbar={sichtbar}
              zuProjekt={(pfad) => {
                merkeProjekt(pfad)
                setReiter('projekte')
              }}
              notizen={{ tabs, sende, offen, setOffen, baumOffen, setBaumOffen, neueNotiz: () => setDialog('neueNotiz') }}
            />
          )}
        </div>
        <Zugriffshinweis vault={vault} />
        {reiter !== 'erweiterungen' && (
          <Entwurfsleiste
            zumDesigner={() => {
              zeigeThemes()
              setReiter('erweiterungen')
            }}
          />
        )}
      {neu && !ersetzt && !hinweis && (
        <div className="hinweis neustart" role="status">
          {t('neuheit.da', { version: neu })}
          <button onClick={() => void window.dashboard.oeffneVersionen()}>{t('allgemein.ansehen')}</button>
          <button
            onClick={() => {
              void window.dashboard.spaeterNeu(neu)
              setNeu('')
            }}
          >
            {t('allgemein.spaeter')}
          </button>
        </div>
      )}
      {ersetzt && !hinweis && (
        <div className="hinweis neustart" role="status">
          {t('app.neueVersion')}
          <button onClick={() => void window.dashboard.starteNeu()}>{t('app.neuStarten')}</button>
        </div>
      )}
        {hinweis && (
          <p className="hinweis" role="status">
            {hinweis}
          </p>
        )}
      </main>
      {dialog === 'suche' && <Blitzsuche vault={vault} oeffne={oeffne} schliesse={() => setDialog(null)} />}
      {dialog === 'neueNotiz' && (
        <NeueNotiz
          vault={vault}
          neben={reiter === 'notizen' && offenerPfad ? offenerPfad : ''}
          fertig={(pfad) => oeffne({ pfad, abschnitt: '' }, false)}
          schliesse={() => setDialog((alt) => (alt === 'neueNotiz' ? null : alt))}
        />
      )}
      {dialog === 'einstellungen' && (
        <Einstellungsfenster
          vault={vault}
          heute={isoTag(new Date())}
          melde={setHinweis}
          zeigeWillkommen={() => {
            setDialog(null)
            setWillkommen(true)
          }}
          zeigeSicherungen={() => setDialog('sicherungen')}
          richteEin={(schritt) => {
            setDialog(null)
            setEinrichten({ schritt, erstesMal: false })
          }}
          schliesse={() => setDialog((alt) => (alt === 'einstellungen' ? null : alt))}
        />
      )}
      {dialog === 'sicherungen' && (
        <Sicherungsliste
          vault={vault}
          waehle={(pfad) => {
            setDialog(null)
            oeffne({ pfad, abschnitt: '', staende: true }, false)
          }}
          schliesse={() => setDialog((alt) => (alt === 'sicherungen' ? null : alt))}
        />
      )}
      {willkommen && <Willkommen vault={vault} schliesse={() => setWillkommen(false)} />}
      {einrichten && <Einrichtung key={`${einrichten.schritt} ${einrichten.erstesMal}`} vault={vault} name={vault.name} {...einrichten} start={einrichten.schritt} schliesse={() => setEinrichten(null)} />}
      {frage && (
        <Auswahl
          pfade={frage.pfade}
          waehle={(pfad) => {
            oeffne({ pfad, abschnitt: frage.abschnitt }, frage.neuerTab)
            setFrage(null)
          }}
          abbrechen={() => setFrage(null)}
        />
      )}
    </div>
  )
}
