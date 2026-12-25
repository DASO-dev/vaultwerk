import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { isoTag } from '../../shared/heute'
import { zerlegeWikilink } from '../../shared/links'
import { brauchtEinrichtung } from '../../shared/einrichtung'
import type { Fensterziel, Reiter } from '../../shared/schnittstelle'
import { istReiter } from '../../shared/seitenleiste'
import { Auswahl } from './bausteine/Auswahl'
import { Blitzsuche, merkeGeoeffnet } from './bausteine/Blitzsuche'
import { Einrichtung, type Schritt } from './bausteine/Einrichtung'
import { HINWEIS } from './zustand/neuladen'
import { Vertrauensfrage } from './bausteine/Vertrauensfrage'
import { Einstellungsfenster } from './bausteine/Einstellungsfenster'
import { Zugriffshinweis } from './bausteine/KeinVault'
import { NeueNotiz } from './bausteine/NeueNotiz'
import { schreibeGleich } from './notiz/Ansicht'
import { Seitenleiste } from './bausteine/Seitenleiste'
import { Sicherungsliste } from './bausteine/Sicherungsliste'
import { Willkommen } from './bausteine/Willkommen'
import { Vorschau, vorschautage, type Vorschautag } from './bausteine/Vorschau'
import { Entwurfsleiste } from './reiter/erweiterungen/Entwurfsleiste'
import { zeigeThemes } from './reiter/erweiterungen/Erweiterungen'
import { merkeProjekt } from './reiter/projekte/Projekte'
import { findeAnsicht } from './reiter/verzeichnis'
import { dokumente, useHaengende } from './zustand/dokumente'
import { useReiter } from './zustand/ordnung'
import { aktiverTab, alsText, ausText, ortVon, tabSchritt, type Ort } from './zustand/tabs'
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

const [REITER, TABS, ORDNER] = ['reiter', 'tabs', 'offene-ordner']

function liesOffene(): ReadonlySet<string> {
  try {
    const wert: unknown = JSON.parse(localStorage.getItem(ORDNER) ?? '[]')
    return new Set(Array.isArray(wert) ? wert.filter((p): p is string => typeof p === 'string') : [])
  } catch {
    return new Set()
  }
}

export function App() {
  // Nach einem Neuladen, zum Beispiel wegen eines Plugins, geht es dort weiter. Nach einem Neustart beginnt der Tag mit Heute.
  const [gewaehlt, setReiter] = useState<Reiter>(() => (sessionStorage.getItem(REITER) ?? 'heute') as Reiter)
  const [testkopie, setTestkopie] = useState(false)
  const haengende = useHaengende()
  const [tag, setTag] = useState<Vorschautag>('heute')
  const [tabs, sende] = useReducer(tabSchritt, null, () => ausText(localStorage.getItem(TABS)))
  const [offen, setOffen] = useState<ReadonlySet<string>>(liesOffene)
  const [frage, setFrage] = useState<Rueckfrage | null>(null)
  const [hinweis, setHinweis] = useState('')
  /** Ziel eines Links, das es noch nicht gibt. Der Hinweis bietet an, es anzulegen. */
  const [fehlend, setFehlend] = useState('')
  /** Zählt Klicks auf Mitteilungen, damit die Projektseite auch dann wechselt, wenn sie schon offen ist */
  const [aufruf, setAufruf] = useState(0)
  /** Ordnerbaum: offen, wenn er bewusst aufgerufen wird, sonst nur die Notiz */
  const [baumOffen, setBaumOffen] = useState(true)
  const [neuerName, setNeuerName] = useState('')
  const [dialog, setDialog] = useState<'suche' | 'einstellungen' | 'sicherungen' | 'neueNotiz' | null>(null)
  const vault = useVault()
  const { sichtbar } = useReiter(vault)
  // Ist „Heute“ ausgeblendet oder fehlt der Ordner, beginnt es mit dem ersten Reiter, den es gibt.
  const reiter = sichtbar.includes(gewaehlt) ? gewaehlt : sichtbar[0]!
  const ansicht = findeAnsicht(reiter)
  useEffect(() => sessionStorage.setItem(REITER, gewaehlt), [gewaehlt])
  useEffect(() => localStorage.setItem(TABS, alsText(tabs)), [tabs])
  useEffect(() => localStorage.setItem(ORDNER, JSON.stringify([...offen])), [offen])
  const gelesen = !vault.laedt && !vault.fehler
  useEffect(() => {
    if (gelesen) sende({ art: 'raeume', gibt: (pfad) => vault.nachPfad.has(pfad) })
    // Nur einmal nach dem Start. Später sagt der Tab selbst, dass es die Notiz nicht mehr gibt.
  }, [gelesen])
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

  const zurueck = useRef<(() => void) | null>(null)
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
      if (befehl === 'zurueck') return zurueck.current?.()
      if (befehl === 'vor') sende({ art: befehl })
      if (befehl === 'tabSchliessen' && stand.current.aktiv !== null) {
        sende({ art: 'schliesse', id: stand.current.aktiv })
      }
    })
  }, [])

  useEffect(() => {
    if (!hinweis) return
    const uhr = setTimeout(() => {
      setHinweis('')
      setFehlend('')
    }, fehlend ? 8000 : 4000)
    return () => clearTimeout(uhr)
  }, [hinweis, fehlend])

  /** Reiter, von dem aus die Notiz geöffnet wurde. „Zurück“ führt am Anfang des Verlaufs dorthin. */
  const [herkunft, setHerkunft] = useState<{ reiter: Reiter; pfad: string } | null>(null)
  const oeffne = useCallback((ort: Ort, neuerTab: boolean): void => {
    sende({ art: 'oeffne', ort, neuerTab })
    if (stand.current.reiter !== 'notizen') setHerkunft({ reiter: stand.current.reiter, pfad: ort.pfad })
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
  // Von der Notiz, die ein Dashboard geöffnet hat, geht es zuerst dorthin zurück und erst danach im Verlauf weiter.
  zurueck.current =
    herkunft && herkunft.pfad === offenerPfad && sichtbar.includes(herkunft.reiter)
      ? () => {
          setHerkunft(null)
          waehleReiter(herkunft.reiter)
        }
      : tab && tab.stelle > 0
        ? () => sende({ art: 'zurueck' })
        : null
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
    else {
      setHinweis(t('app.linkFehlt', { ziel }))
      setFehlend(ziel)
    }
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
              notizen={{ zurueck: zurueck.current, tabs, sende, offen, setOffen, baumOffen, setBaumOffen, neueNotiz: () => setDialog('neueNotiz') }}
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
        {haengende.length > 0 && !(reiter === 'notizen' && offenerPfad === haengende[0]) && (
          <button className="haengt" onClick={() => oeffne({ pfad: haengende[0]!, abschnitt: '' }, false)}>
            {t('konflikt.haengt', { n: haengende.length })}
          </button>
        )}
        {hinweis && (
          <p className={fehlend ? 'hinweis neustart' : 'hinweis'} role="status">
            {hinweis}
            {fehlend && hinweis === t('app.linkFehlt', { ziel: fehlend }) && (
              <button
                onClick={() => {
                  setHinweis('')
                  setNeuerName(fehlend)
                  setFehlend('')
                  setDialog('neueNotiz')
                }}
              >
                {t('neueNotiz.anlegen')}
              </button>
            )}
          </p>
        )}
      </main>
      {dialog === 'suche' && <Blitzsuche vault={vault} oeffne={oeffne} schliesse={() => setDialog(null)} />}
      {dialog === 'neueNotiz' && (
        <NeueNotiz
          vault={vault}
          vorschlag={neuerName}
          neben={reiter === 'notizen' && offenerPfad ? offenerPfad : ''}
          fertig={(pfad) => {
            schreibeGleich()
            oeffne({ pfad, abschnitt: '' }, false)
          }}
          schliesse={() => {
            setNeuerName('')
            setDialog((alt) => (alt === 'neueNotiz' ? null : alt))
          }}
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
      <Vertrauensfrage />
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
