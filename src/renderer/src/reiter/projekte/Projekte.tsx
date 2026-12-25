import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Aufgabe } from '../../../../shared/aufgaben'
import { aufbau, istTagebuch, tagesnotizPfad, tagebuch } from '../../../../shared/aufbau'
import { ausIso, ergaenzeLink, isoTag } from '../../../../shared/heute'
import {
  baueProjekte,
  brauchtProjekte,
  fertigeEtappen,
  istAbgeschlossen,
  kurzstand,
  statusname,
  neuerTagebucheintrag,
  tagebuchLink,
  tagebuchPfad,
  type Projekt,
  type Verlaufseintrag
} from '../../../../shared/projekte'
import { trageEin, verbindeCode } from '../../../../shared/markdown'
import { anzeigename } from '../../../../shared/pfad'
import type { Gitstand, Programm, Projektordner } from '../../../../shared/schnittstelle'
import { kurzerTag, vorTagen } from '../../../../shared/zeit'
import type { Claudezugang } from '../../bausteine/Aufgabenwahl'
import { Aufgabeneingabe } from '../../bausteine/Aufgabeneingabe'
import { Gruppe } from '../../bausteine/Gruppe'
import { Inline } from '../../bausteine/Inline'
import { Karte } from '../../bausteine/Karte'
import { KeinVault } from '../../bausteine/KeinVault'
import { Quelle, type Oeffne } from '../../bausteine/Quelle'
import { Symbol } from '../../bausteine/Symbol'
import type { NotizKontext } from '../../notiz/kontext'
import { dokumente } from '../../zustand/dokumente'
import { useHaken } from '../../zustand/haken'
import { mitVertrauen } from '../../zustand/vertrauen'
import { useLaeufe } from '../../zustand/laeufe'
import { linkKlick } from '../../zustand/links'
import { useLayout } from '../../zustand/theme'
import { useJetzt, useTexte } from '../../zustand/texte'
import { zeigeSkills } from '../erweiterungen/Erweiterungen'
import type { Reitereigenschaften } from '../verzeichnis'
import { useChats } from '../../zustand/chats'
import { Chat } from './Chat'
import './chat.css'
import type { Lauf } from '../../../../shared/claudelauf'
import { Claudekarte } from './Claudelauf'
import { NeuesProjekt } from './NeuesProjekt'
import { Tageskarte } from '../notizen/Tageskarte'
import { Vorlagenbau, type Bauart } from './Vorlagenbau'
import { t } from '../../../../shared/sprache'
import { wort, zustaende } from '../../../../shared/notizwoerter'
import { vaultTermine, type Termin } from '../../../../shared/termine'


/** Merkt sich über den Neustart hinweg, welches Projekt offen war. */
const GEMERKT = 'projekt'
export const merkeProjekt = (pfad: string): void => {
  localStorage.setItem(GEMERKT, pfad)
  // Wer ein bestimmtes Projekt aufruft, will es sehen und nicht das angefangene neue.
  angefangen = { neu: null, bau: null }
}

/** Angefangenes neues Projekt oder neue Vorlage. Übersteht einen Wechsel des Reiters, aber keinen Neustart. */
let angefangen: { neu: string | null; bau: Bauart | null } = { neu: null, bau: null }

/** Beim nächsten Anzeigen steht gleich das Formular für ein neues Projekt da. */
export const beginneProjekt = (): void => {
  angefangen = { neu: '', bau: null }
}

/** Merkt sich, ob die Liste links eingeklappt ist. */
const EINGEKLAPPT = 'projektliste-zu'

const ANSICHT = 'projektansicht'
type Projektansicht = 'uebersicht' | 'chat'

const schmal = matchMedia('(max-width: 1000px)')

/** Kleines Fenster und daneben noch das breite Menü links */
function useEng(): boolean {
  const { menu } = useLayout()
  const klein = useSyncExternalStore((h) => {
    schmal.addEventListener('change', h)
    return () => schmal.removeEventListener('change', h)
  }, () => schmal.matches)
  return klein && menu === 'left'
}

/** Ab so vielen Projekten gibt es ein Suchfeld. */
const SUCHE_AB = 8

type Eigenschaften = Pick<Reitereigenschaften, 'vault' | 'zeit' | 'oeffne' | 'beiLink' | 'melde' | 'zuReiter'>

export function Projekte({ vault, zeit, oeffne, beiLink, melde, zuReiter }: Eigenschaften) {
  const texte = useTexte(vault, brauchtProjekte)
  const { kontext } = vault
  const projekte = useMemo(() => texte && baueProjekte(texte, kontext.aufloesen), [texte, kontext])
  const [gewaehlt, setGewaehlt] = useState(() => localStorage.getItem(GEMERKT))
  const [suche, setSuche] = useState('')
  const laeufe = useLaeufe()
  const [zuGewaehlt, setZu] = useState(() => localStorage.getItem(EINGEKLAPPT) === 'ja')
  // Neben dem Menü bleibt im kleinen Fenster kaum Platz fürs Projekt. Dort ist die Liste nur auf Wunsch offen.
  const eng = useEng()
  const [trotzdem, setTrotzdem] = useState(false)
  const zu = eng ? !trotzdem : zuGewaehlt
  /** Pfad der angelegten Notiz, leer solange noch Fragen offen sind, null ohne neues Projekt */
  const [neu, setNeuRoh] = useState(angefangen.neu)
  const [bau, setBauRoh] = useState(angefangen.bau)
  const setNeu = (wert: string | null): void => {
    angefangen = { ...angefangen, neu: wert }
    setNeuRoh(wert)
  }
  const setBau = (wert: Bauart | null): void => {
    angefangen = { ...angefangen, bau: wert }
    setBauRoh(wert)
  }
  const [ansicht, setAnsichtRoh] = useState<Projektansicht>(() => (sessionStorage.getItem(ANSICHT) === 'chat' ? 'chat' : 'uebersicht'))
  const setAnsicht = (neu: Projektansicht): void => {
    sessionStorage.setItem(ANSICHT, neu)
    setAnsichtRoh(neu)
  }
  const mitChat = ansicht === 'chat'
  const chats = useChats()
  const alleTermine = useMemo(() => (texte ? vaultTermine(texte) : []), [texte])

  if (vault.fehler) return <KeinVault vault={vault} />
  if (!projekte) return null

  const waehle = (pfad: string): void => {
    setGewaehlt(pfad)
    merkeProjekt(pfad)
  }
  const klappe = (): void => {
    // Ein Filter, den man nicht sieht, würde nur verwirren.
    setSuche('')
    if (eng) return setTrotzdem(zu)
    setZu(!zu)
    localStorage.setItem(EINGEKLAPPT, zu ? 'nein' : 'ja')
  }
  // Nach dem Anlegen dauert es einen Moment, bis die neue Notiz gelesen ist.
  const legtAn = !!bau || neu !== null && !projekte.some((p) => p.pfad === neu)
  const projekt = projekte.find((p) => p.pfad === gewaehlt) ?? projekte[0]
  const gesucht = suche.trim().toLowerCase()
  const treffer = projekte.filter((p) => `${p.name} ${p.typ}`.toLowerCase().includes(gesucht))
  const fertige = treffer.filter(istAbgeschlossen)
  const zeile = (p: Projekt) => (
    <li key={p.pfad}>
      <button
        className="projektzeile"
        aria-current={p === projekt && !legtAn ? 'page' : undefined}
        onClick={() => {
          setNeu(null)
          setBau(null)
          waehle(p.pfad)
        }}
      >
        <span className="projektname">{p.name}</span>
        {(laeufe.some((l) => l.projekt === p.pfad && l.stand === 'laeuft') || chats.some((c) => c.projekt === p.pfad && c.laeuft)) && <span className="arbeitet">{t('projekte.claudeArbeitet')}</span>}
        <span className="leise">{[p.typ, p.status !== 'aktiv' && statusname(p), kurzstand(p)].filter(Boolean).join(', ')}</span>
      </button>
    </li>
  )

  return (
    <div className="notizen projekte" data-zu={zu || undefined}>
      <nav className="baumleiste" aria-label={t('leiste.projekte')}>
        <div className="listenkopf">
          <button
            className="neuknopf"
            aria-label={t('neu.titel')}
            title={zu ? t('neu.titel') : undefined}
            aria-current={legtAn ? 'page' : undefined}
            onClick={() => {
              setBau(null)
              setNeu('')
            }}
          >
            <Symbol name="plus" />
            {!zu && t('neu.titel')}
          </button>
          <button
            className="symbolknopf"
            aria-expanded={!zu}
            aria-label={t('projekte.liste')}
            title={zu ? t('projekte.ausklappen') : t('projekte.einklappen')}
            onClick={klappe}
          >
            <Symbol name="spalte" />
          </button>
        </div>
        {!zu && (
          <>
            {projekte.length >= SUCHE_AB && (
              <input
                className="suchfeld"
                type="search"
                placeholder={t('projekte.suchen')}
                aria-label={t('projekte.suchen')}
                value={suche}
                onChange={(e) => setSuche(e.target.value)}
              />
            )}
            <ul className="projektliste">{treffer.filter((p) => !istAbgeschlossen(p)).map(zeile)}</ul>
            {fertige.length > 0 && (
              <details className="aeltere" open={!!gesucht || (projekt && istAbgeschlossen(projekt))}>
                <summary>{t('projekte.abgeschlossen', { n: fertige.length })}</summary>
                <ul className="projektliste">{fertige.map(zeile)}</ul>
              </details>
            )}
            {!treffer.length && <p className="leise">{gesucht ? t('allgemein.nichtsGefunden') : t('projekte.keine')}</p>}
          </>
        )}
      </nav>
      <div className={mitChat && !legtAn ? 'projektflaeche mit-chat' : 'projektflaeche'} key={legtAn ? 'neu' : projekt?.pfad}>
        {bau ? (
          <Vorlagenbau
            key={bau.art === 'projekt' ? bau.pfad : 'fragen'}
            vault={vault}
            bau={bau}
            setzeBau={setBau}
            fertig={() => {
              setBau(null)
              setNeu('')
              melde(t('projekte.vorlageAngelegt'))
            }}
            abbrechen={() => setBau(null)}
          />
        ) : legtAn ? (
          <NeuesProjekt
            baueVorlage={setBau}
            vault={vault}
            zeit={zeit}
            abbrechen={() => setNeu(null)}
            fertig={(pfad) => {
              waehle(pfad)
              setNeu(pfad)
            }}
          />
        ) : projekt ? (
          <Dashboard ansicht={ansicht} setzeAnsicht={setAnsicht} alsVorlage={() => setBau({ art: 'projekt', pfad: projekt.pfad })} projekt={projekt} termine={alleTermine.filter((x) => x.pfad === projekt.pfad || (!!projekt.ordner && x.pfad.startsWith(`${projekt.ordner}/`)))} vault={vault} zeit={zeit} oeffne={oeffne} beiLink={beiLink} melde={melde} zuReiter={zuReiter} />
        ) : (
          <div className="platzhalter">
            <p>{t('projekte.ordnerLeer', { ordner: aufbau().projekte })}</p>
            <p className="leise platzhalter-hilfe">{t('projekte.leerHilfe')}</p>
            <div className="schnellstart">
              <button className="knopf" onClick={() => setNeu('')}>
                {t('neu.titel')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Git-Stand beim Öffnen, beim Zurückkehren ins Fenster, jede Minute und wenn Claude anfängt oder fertig ist */
function useOrdner(projekt: Projekt, laeuft: boolean): Projektordner | null {
  const [ordner, setOrdner] = useState<Projektordner | null>(null)
  const { pfad, hatCode } = projekt
  useEffect(() => {
    if (!hatCode) return setOrdner(null)
    let veraltet = false
    const lies = (): void =>
      void window.dashboard
        .liesProjektordner(pfad)
        .catch(() => null)
        .then((o) => !veraltet && setOrdner(o))
    lies()
    const uhr = setInterval(lies, 60_000)
    window.addEventListener('focus', lies)
    return () => {
      veraltet = true
      clearInterval(uhr)
      window.removeEventListener('focus', lies)
    }
  }, [pfad, hatCode, laeuft])
  return ordner
}

interface Seiteneigenschaften extends Eigenschaften {
  projekt: Projekt
  /** Aus der Projektnotiz und ihrem Tagebuch */
  termine: Termin[]
  ansicht: Projektansicht
  setzeAnsicht: (ansicht: Projektansicht) => void
  alsVorlage: () => void
}

function Dashboard({ projekt, termine, vault, zeit, oeffne, beiLink, melde, zuReiter, alsVorlage, ansicht, setzeAnsicht }: Seiteneigenschaften) {
  const heute = isoTag(useJetzt(zeit))
  const alleLaeufe = useLaeufe()
  const laeufe = useMemo(() => alleLaeufe.filter((l) => l.projekt === projekt.pfad), [alleLaeufe, projekt.pfad])
  const arbeitet = laeufe.find((l) => l.stand === 'laeuft')
  const ordner = useOrdner(projekt, !!arbeitet)
  const { setze, istFrisch } = useHaken(melde)
  const { kontext } = vault
  const { name, pfad, etappen, kaestchen } = projekt
  const da = !!ordner?.gefunden
  const starte = (programm: Programm): void =>
    void window.dashboard
      .starteProgramm(pfad, programm)
      .catch(() => melde(t('projekte.oeffnenFehler')))

  const setzeZustand = async (neu: string): Promise<void> => {
    const z = zustaende.find((x) => x === neu)
    if (z && !(await dokumente.aendere(pfad, (x) => trageEin(x, 'status', wort(`notiz.${z}`))))) melde(t('projekte.eintragenFehler'))
  }

  /** Erst mit einem Code-Ordner lassen sich Aufgaben an Claude senden. */
  const verbindeOrdner = async (): Promise<void> => {
    const { code, fehler } = await window.dashboard.waehleCodeordner().catch(() => ({ code: '', fehler: t('projekte.ordnerFehler') }))
    if (fehler) return melde(fehler)
    if (code && !(await dokumente.aendere(pfad, (t) => verbindeCode(t, code)))) melde(t('projekte.eintragenFehler'))
  }

  const claude: Claudezugang | undefined = da
    ? {
        ordner: ordner.code,
        besetzt: laeufe.some((l) => l.stand === 'laeuft' || l.stand === 'wartet'),
        lauf: (a) => laeufe.find((l) => l.quelle === a.pfad && l.kern === a.kern),
        sende: async (a, zusatz) => {
          const e = await mitVertrauen(() => window.dashboard.sendeAnClaude(pfad, a.pfad, a.zeile, a.kern, zusatz))
            .catch(() => ({ art: 'fehler' as const, text: t('claude.startFehler') }))
          if (e.art === 'fehler') melde(e.text)
          return e.art === 'gesendet'
        }
      }
    : undefined

  // Wer gerade den letzten Punkt abhakt, soll ihn noch zurücknehmen können.
  const frisch = (a: Aufgabe): boolean => istFrisch(a.pfad, a)
  const sichtbar = (liste: Aufgabe[]): Aufgabe[] => liste.filter((a) => !a.erledigt || frisch(a))
  const aktuell = etappen.find((e) => !e.fertig || e.aufgaben.some(frisch))
  const [neueDabei, setNeueDabei] = useState(false)
  const gruppe = (titel: string, quelle: string, aufgaben: Aufgabe[], ganz = false) => (
    <Gruppe ganz={ganz} gruppe={{ name: titel, pfad: quelle, aufgaben }} kontext={kontext} oeffne={oeffne} setze={setze} claude={claude} />
  )
  const alleAufgaben = [...etappen.flatMap((e) => e.aufgaben), ...projekt.schritte, ...projekt.spaeter, ...projekt.offen, ...projekt.ausNotizen]
  const schritte = sichtbar(projekt.schritte)
  const spaeter = sichtbar(projekt.spaeter)
  const offen = sichtbar(projekt.offen)
  const ausNotizen = sichtbar(projekt.ausNotizen)
  /** Übrige Notizen im Projektordner, zuletzt geänderte zuerst */
  const notizen = projekt.ordner
    ? vault.eintraege
        .filter((e) => e.art === 'notiz' && e.pfad !== pfad && e.pfad.startsWith(`${projekt.ordner}/`) && !istTagebuch(e.pfad))
        .sort((a, b) => b.geaendert - a.geaendert)
    : []
  const heutigerEintrag = projekt.tagebuch && tagebuchPfad(projekt, heute)
  /** Die allgemeine Tagesnotiz verweist auf das Tagebuch. Gibt es sie noch nicht, kommt der Link beim Anlegen dazu. */
  const verlinke = async (eintrag: string): Promise<void> => {
    const tagesnotiz = tagesnotizPfad(heute)
    if (!vault.nachPfad.has(tagesnotiz)) return
    const ok = await dokumente.aendere(tagesnotiz, (text) => ergaenzeLink(text, tagebuchLink(eintrag)))
    if (!ok) melde(t('projekte.linkFehler'))
  }
  const verlauf = projekt.verlauf.filter((v) => v.pfad !== heutigerEintrag)

  const istOffen = (l: Lauf): boolean => alleAufgaben.some((a) => a.pfad === l.quelle && a.kern === l.kern && !a.erledigt)
  // Was läuft, fragt oder noch niemand angesehen hat, steht oben. Danach rückt die Karte wieder nach unten.
  const obenan = laeufe.some((l) => ['laeuft', 'wartet', 'frage'].includes(l.stand) || (l.stand !== 'fertig' ? istOffen(l) && l === laeufe[0] : istOffen(l)))
  const claudekarte = (
    <Claudekarte
      laeufe={laeufe}
      kontext={kontext}
      melde={melde}
      istOffen={istOffen}
      hakeAb={(l) => {
        const a = alleAufgaben.find((x) => x.pfad === l.quelle && x.kern === l.kern && !x.erledigt)
        if (a) void setze(a.pfad, a, true)
      }}
    />
  )

  const umschalter = (
    <div className="umschalter" role="group" aria-label={t('chat.ansicht')}>
      {(['uebersicht', 'chat'] as const).map((a) => (
        <button key={a} aria-pressed={ansicht === a} onClick={() => setzeAnsicht(a)}>
          {a === 'chat' ? t('chat.titel') : t('chat.uebersicht')}
        </button>
      ))}
    </div>
  )

  if (ansicht === 'chat') {
    return (
      <div className="heute projekt mit-chat" onClick={linkKlick(beiLink)}>
        <header className="projektkopf-zeile">
          <h1>{name}</h1>
          {umschalter}
        </header>
        {/* Erst wenn feststeht, ob es den Code-Ordner gibt, ist klar, was Claude hier darf. */}
        {(!projekt.hatCode || ordner) && <Chat projekt={projekt} mitCode={da} kontext={kontext} melde={melde} />}
      </div>
    )
  }

  return (
    <div className="heute projekt" onClick={linkKlick(beiLink)}>
      <header>
        <div className="projektkopf-zeile">
          <div className="seitenkopf">
            <h1>{name}</h1>
            <p className="leise projektstatus">
              {projekt.typ}
              <select aria-label={t('projekte.zustand')} title={t('projekte.zustandText')} value={projekt.status || 'aktiv'} onChange={(e) => void setzeZustand(e.target.value)}>
                {projekt.status && !(zustaende as readonly string[]).includes(projekt.status) && <option value={projekt.status}>{projekt.status}</option>}
                {zustaende.map((z) => (
                  <option key={z} value={z}>
                    {t(`status.${z}`)}
                  </option>
                ))}
              </select>
            </p>
          </div>
          {umschalter}
        </div>
        {projekt.ziel ? (
          <p className="projektziel">
            <Inline text={projekt.ziel} kontext={kontext} />
          </p>
        ) : (
          <p className="leise">{t('projekte.ohneZiel')}</p>
        )}
        <div className="schnellstart">
          {da && (
            <button className="knopf" onClick={() => starte('claude')}>
              Claude Code
            </button>
          )}
          <button className="nebenknopf" onClick={(e) => oeffne(pfad, e.metaKey)}>
            {t('notizansicht.notiz')}
          </button>
          {(da || !projekt.hatCode) && (
            <button className="nebenknopf" onClick={() => starte('finder')}>
              {t('projekte.imFinder')}
            </button>
          )}
          {!da && (!projekt.hatCode || ordner) && (
            <button className="nebenknopf" title={t('projekte.codeHinweis')} onClick={() => void verbindeOrdner()}>
              {projekt.hatCode ? t('projekte.codeAendern') : t('projekte.codeVerbinden')}
            </button>
          )}
          <button className="nebenknopf" title={t('projekte.alsVorlageHinweis')} onClick={alsVorlage}>
            {t('projekte.alsVorlage')}
          </button>
          {da && ordner.vsCode && (
            <button className="nebenknopf" onClick={() => starte('vscode')}>
              VS Code
            </button>
          )}
        </div>
      </header>

      <div className="spalten">
        <div className="spalte">
          {etappen.length > 0 && (
            <Karte titel={t('projekte.fortschritt')} zusatz={t('projekte.etappenFertig', { fertig: fertigeEtappen(projekt), n: etappen.length })}>
              <div className="fortschritt" aria-hidden="true">
                {etappen.map((e) => (
                  <span key={e.titel} data-stand={e.fertig ? 'fertig' : e === aktuell ? 'aktuell' : undefined} title={e.titel} />
                ))}
              </div>
              <details className="alle-etappen">
                <summary>{t('projekte.alleEtappen')}</summary>
                <ol>
                  {etappen.map((e) => (
                    <li key={e.titel} className={e.fertig ? 'leise' : undefined}>
                      <span>{e.titel}</span>
                      <span className="leise">
                        {e.fertig
                          ? t('projekte.fertig')
                          : e.aufgaben.length
                            ? t('projekte.von', { fertig: e.aufgaben.filter((a) => a.erledigt).length, alle: e.aufgaben.length })
                            : t('projekte.nochLeer')}
                      </span>
                    </li>
                  ))}
                </ol>
              </details>
            </Karte>
          )}

          {obenan && claudekarte}

          {aktuell && (
            <Karte titel={t('projekte.aktuelleEtappe')} zusatz={zaehle(aktuell.aufgaben)}>
              {aktuell.aufgaben.length ? (
                gruppe(aktuell.titel, pfad, sichtbar(aktuell.aufgaben))
              ) : (
                <p className="leise">{t('projekte.ohneSchritte', { titel: aktuell.titel })}</p>
              )}
              {aktuell.fertigWenn && (
                <p className="fertig-wenn">
                  <strong>{t('projekte.fertigWenn')}</strong> <Inline text={aktuell.fertigWenn} kontext={kontext} />
                </p>
              )}
            </Karte>
          )}

          <Karte
            titel={t('projekte.naechsteSchritte')}
            zusatz={
              !etappen.length &&
              kaestchen.erledigt + kaestchen.offen > 0 &&
              t('projekte.ganzeNotiz', { erledigt: kaestchen.erledigt, offen: kaestchen.offen })
            }
          >
            {schritte.length ? (
              gruppe(t('projekte.ausNotiz'), pfad, schritte, neueDabei)
            ) : (
              <p className="leise">{etappen.length ? t('projekte.keineAusserhalb') : t('projekte.keineAufgaben')}</p>
            )}
            <Aufgabeneingabe pfad={pfad} melde={melde} beiNeuer={() => setNeueDabei(true)} />
          </Karte>

          {spaeter.length + projekt.ideen.length > 0 && (
            <Karte titel={t('projekte.ideenUndSpaeter')}>
              {spaeter.length > 0 && gruppe(t('projekte.fuerSpaeter'), pfad, spaeter)}
              {projekt.ideen.length > 0 && (
                <div className="gruppe">
                  <h3>
                    <Quelle name={t('projekte.ideen')} pfad={pfad} oeffne={oeffne} />
                  </h3>
                  <Punkte liste={projekt.ideen} kontext={kontext} />
                </div>
              )}
            </Karte>
          )}

          {!obenan && claudekarte}

          {heutigerEintrag && (
            <Tageskarte
              key={heutigerEintrag}
              titel={t('projekte.tagebuch')}
              pfad={heutigerEintrag}
              vorlage={() => neuerTagebucheintrag(projekt, heute)}
              fehlt={t('projekte.keinEintrag')}
              knopf={t('projekte.eintragHeute')}
              beiAngelegt={() => void verlinke(heutigerEintrag)}
              vault={vault}
              beiLink={beiLink}
              melde={melde}
            />
          )}
          {ausNotizen.length > 0 && (
            <Karte titel={t('projekte.ausDenNotizen')} zusatz={t('heute.offen', { n: ausNotizen.filter((a) => !a.erledigt).length })}>
              {[...new Set(ausNotizen.map((a) => a.pfad))].slice(0, QUELLEN).map((q) => (
                <Fragment key={q}>{gruppe(anzeigename(q), q, ausNotizen.filter((a) => a.pfad === q))}</Fragment>
              ))}
            </Karte>
          )}
          {offen.length > 0 && (
            <Karte titel={t('projekte.offenImTagebuch')} zusatz={t('heute.offen', { n: offen.filter((a) => !a.erledigt).length })}>
              {[...new Set(offen.map((a) => a.pfad))].map((q) => (
                <Fragment key={q}>{gruppe(kurzerTag(ausIso(tagebuch(q)?.datum ?? heute)), q, offen.filter((a) => a.pfad === q))}</Fragment>
              ))}
            </Karte>
          )}
          <Verlauf eintraege={verlauf} kontext={kontext} oeffne={oeffne} />
        </div>

        <div className="spalte">
          {ordner && (
            <Karte titel={t('projekte.code')} zusatz={ordner.code}>
              {!da ? (
                <p className="abweichung">{t('projekte.ordnerWeg')}</p>
              ) : ordner.git ? (
                <Git stand={ordner.git} />
              ) : (
                <p className="leise">{t(ordner.gitFehlt ? 'projekte.gitFehlt' : 'projekte.keinGit')}</p>
              )}
              {da && (
                <Skillzeile
                  pfad={pfad}
                  oeffne={() => {
                    zeigeSkills(pfad)
                    zuReiter('erweiterungen')
                  }}
                />
              )}
            </Karte>
          )}
          {notizen.length > 0 && <Notizkarte pfade={notizen.map((n) => n.pfad)} oeffne={oeffne} />}
          <Projekttermine termine={termine} heute={heute} oeffne={oeffne} kontext={kontext} />
          {projekt.eckdaten.length > 0 && (
            <Karte titel={t('projekte.eckdaten')}>
              <Punkte liste={projekt.eckdaten} kontext={kontext} />
            </Karte>
          )}
          <Karte titel={t('projekte.entscheidungen')} zusatz={projekt.entscheidungen.length > 0 && t('projekte.neuesteZuerst')}>
            {projekt.entscheidungen.length ? (
              <Punkte liste={projekt.entscheidungen} kontext={kontext} mitTag />
            ) : (
              <p className="leise">{t('projekte.keineEntscheidungen')}</p>
            )}
          </Karte>
        </div>
      </div>
    </div>
  )
}

function Projekttermine({ termine, heute, oeffne, kontext }: { termine: Termin[]; heute: string; oeffne: Oeffne; kontext: NotizKontext }) {
  const kommend = termine.filter((x) => x.bisTag >= heute).sort((a, b) => a.tag.localeCompare(b.tag) || a.von.localeCompare(b.von))
  if (!kommend.length) return null
  return (
    <Karte titel={t('termine.titel')}>
      <ul className="punkte-liste">
        {kommend.slice(0, KURZ * 2).map((x, i) => (
          <li key={i}>
            <Quelle name={kurzerTag(ausIso(x.tag))} pfad={x.pfad} oeffne={oeffne} />
            {x.bisTag !== x.tag && ` ${t('zeit.bis', { bis: kurzerTag(ausIso(x.bisTag)) })}`}
            {x.von && ` ${x.bis ? t('zeit.spanne', { von: x.von, bis: x.bis }) : x.von}`} <Inline text={x.titel} kontext={kontext} />
          </li>
        ))}
      </ul>
    </Karte>
  )
}

/** Wie viele Skills Claude in diesem Projekt verwenden darf */
function Skillzeile({ pfad, oeffne }: { pfad: string; oeffne: () => void }) {
  const [zahl, setZahl] = useState<number | null>(null)
  useEffect(() => {
    let veraltet = false
    void window.dashboard.listeSkills(pfad).then((l) => !veraltet && setZahl(l.filter((s) => s.an).length), () => undefined)
    return () => void (veraltet = true)
  }, [pfad])
  if (zahl === null) return null
  return (
    <p className="skillzeile">
      <span className="leise">{t('projekte.skills', { n: zahl })}</span>
      <button className="mehr" onClick={oeffne}>
        {t('projekte.skillsEinstellen')}
      </button>
    </p>
  )
}

const zaehle = (liste: Aufgabe[]): string =>
  liste.length ? t('projekte.vonErledigt', { fertig: liste.filter((a) => a.erledigt).length, alle: liste.length }) : ''

/** So viele Notizen mit eigenen Aufgaben zeigt die Karte. */
const QUELLEN = 6

function Notizkarte({ pfade, oeffne }: { pfade: string[]; oeffne: Oeffne }) {
  const [alle, setAlle] = useState(false)
  const kurz = !alle && pfade.length > KURZ + 1
  return (
    <Karte titel={t('projekte.notizen')} zusatz={String(pfade.length)}>
      <ul className="punkte-liste">
        {(kurz ? pfade.slice(0, KURZ) : pfade).map((p) => (
          <li key={p}>
            <Quelle name={anzeigename(p)} pfad={p} oeffne={oeffne} />
          </li>
        ))}
        {kurz && (
          <li>
            <button className="mehr" onClick={() => setAlle(true)}>
              {t('heute.weitere', { n: pfade.length - KURZ })}
            </button>
          </li>
        )}
      </ul>
    </Karte>
  )
}

/** So viele Punkte zeigt eine Liste, der Rest ist aufklappbar. */
const KURZ = 5

/** Ein Datum am Anfang, zum Beispiel "2026-12-16: Text" */
const tagVorn = /^(\d{4}-\d{2}-\d{2})\s*[:,]?\s+(?=\S)/

/** mitTag: Ein Datum am Anfang steht wie überall in der App als eigene kleine Angabe da. */
function Punkte({ liste, kontext, mitTag = false }: { liste: string[]; kontext: NotizKontext; mitTag?: boolean }) {
  const [alle, setAlle] = useState(false)
  const kurz = !alle && liste.length > KURZ + 1
  return (
    <ul className={alle ? 'punkte-liste alles' : 'punkte-liste'}>
      {(kurz ? liste.slice(0, KURZ) : liste).map((p, i) => {
        const tag = mitTag ? tagVorn.exec(p) : null
        return (
          <li key={i}>
            {tag && <span className="leise">{kurzerTag(ausIso(tag[1]!))} </span>}
            <Inline text={tag ? p.slice(tag[0].length) : p} kontext={kontext} />
          </li>
        )
      })}
      {kurz && (
        <li>
          <button className="mehr" onClick={() => setAlle(true)}>
            {t('heute.weitere', { n: liste.length - KURZ })}
          </button>
        </li>
      )}
    </ul>
  )
}

function Git({ stand }: { stand: Gitstand }) {
  const { zweig, geaendert, commits } = stand
  return (
    <div className="gruppe">
      <h3>
        {zweig ? t('projekte.zweig', { name: zweig }) : t('projekte.keinZweig')},{' '}
        {geaendert ? (
          <span className="abweichung">
            {t('projekte.nichtGespeichert', { n: geaendert })}
          </span>
        ) : (
          t('projekte.allesGespeichert')
        )}
      </h3>
      <ol className="commits">
        {commits.map((c) => (
          <li key={c.kennung} title={`${c.kennung} ${c.text}`}>
            <span>{c.text}</span>
            <span className="leise">{vorTagen(new Date(c.datum))}</span>
          </li>
        ))}
      </ol>
      {!commits.length && <p className="leise">{t('projekte.keinCommit')}</p>}
    </div>
  )
}

interface VerlaufEigenschaften {
  eintraege: Verlaufseintrag[]
  kontext: NotizKontext
  oeffne: Oeffne
}

/** So viele Tage zeigt der Verlauf zuerst. */
const TAGE = 7

function Verlauf({ eintraege, kontext, oeffne }: VerlaufEigenschaften) {
  const [alle, setAlle] = useState(false)
  if (!eintraege.length) return null
  const kurz = !alle && eintraege.length > TAGE
  return (
    <Karte titel={t('projekte.verlauf')}>
      {(kurz ? eintraege.slice(0, TAGE) : eintraege).map((e) => (
        <Tag key={e.pfad} eintrag={e} kontext={kontext} oeffne={oeffne} />
      ))}
      {kurz && (
        <button className="mehr" onClick={() => setAlle(true)}>
          {t('projekte.aeltereTage', { n: eintraege.length - TAGE })}
        </button>
      )}
    </Karte>
  )
}

/** Tage mit vielen Punkten zeigen erst nur den Anfang. */
const ZEILEN = 2

function Tag({ eintrag, kontext, oeffne }: { eintrag: Verlaufseintrag } & Omit<VerlaufEigenschaften, 'eintraege'>) {
  const [alle, setAlle] = useState(false)
  const { datum, pfad, zeilen } = eintrag
  const kurz = !alle && zeilen.length > ZEILEN + 1
  return (
    <div className="verlauf-tag">
      <span className="uhrzeit">
        <Quelle name={`${kurzerTag(ausIso(datum))}`} pfad={pfad} oeffne={oeffne} />
      </span>
      <div className={alle ? 'alles' : undefined}>
        {(kurz ? zeilen.slice(0, ZEILEN) : zeilen).map((z, i) => (
          <p key={i}>
            <Inline text={z} kontext={kontext} />
          </p>
        ))}
        {kurz && (
          <button className="mehr" onClick={() => setAlle(true)}>
            {t('heute.weitere', { n: zeilen.length - ZEILEN })}
          </button>
        )}
      </div>
    </div>
  )
}
