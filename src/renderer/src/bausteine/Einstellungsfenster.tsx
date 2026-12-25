import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Einstellungen, Handystand, Kuerzel, Mitteilungsstand, Pushstand, Wetterstand } from '../../../shared/schnittstelle'
import { eintragName, pluginVon, reiterListe, reiterOrdner, standardOrdnung } from '../../../shared/seitenleiste'
import { t } from '../../../shared/sprache'
import { Ortsuche } from '../reiter/heute/Wetterkopf'
import { Kalenderfuss, useKalender } from '../reiter/heute/Kalenderwahl'
import { istStandard, schalteReiter, setzeOrdnung, useOrdnung, useReiter } from '../zustand/ordnung'
import type { Vault } from '../zustand/vault'
import { meldeUmfeld } from '../zustand/umfeld'
import type { Schritt } from './Einrichtung'
import { Schalter, Zeile } from './Einstellungszeile'
import { Sprachwahl } from './Sprachwahl'
import { Pushzeile } from './Pushzeile'

const handyText: Record<Handystand | 'fragt', string> = {
  aus: t('handy.aus'),
  fragt: t('handy.fragt'),
  an: t('handy.an'),
  gesperrt: t('handy.gesperrt'),
  ohneICloud: t('handy.ohneICloud'),
  fehler: t('handy.fehler')
}

interface Eigenschaften {
  vault: Vault
  richteEin: (schritt: Schritt) => void
  zeigeWillkommen: () => void
  zeigeSicherungen: () => void
  heute: string
  melde: (hinweis: string) => void
  schliesse: () => void
}

const bereiche = ['allgemein', 'vault', 'heute', 'mitteilungen'] as const
type Bereich = (typeof bereiche)[number]
/** Zuletzt geöffneter Bereich, bis zum Neustart */
let zuletzt: Bereich = 'allgemein'

export function Einstellungsfenster({ vault, richteEin, zeigeWillkommen, zeigeSicherungen, heute, melde, schliesse }: Eigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [bereich, setBereich] = useState(zuletzt)
  const waehleBereich = (neu: Bereich): void => {
    zuletzt = neu
    setBereich(neu)
  }
  const [stand, setStand] = useState<Einstellungen | null>(null)
  const [wetter, setWetter] = useState<Wetterstand | null>(null)
  const [sucht, setSucht] = useState(false)
  const [handy, setHandy] = useState<Handystand | 'fragt'>('aus')
  const [push, setPush] = useState<Pushstand | null>(null)
  const [mitteilungen, setMitteilungen] = useState<Mitteilungsstand>('an')
  const [neuheit, setNeuheit] = useState(true)
  const [vertraute, setVertraute] = useState<string[]>([])
  const kalender = useKalender(heute)
  const ordnung = useOrdnung()
  const { moeglich, sichtbar } = useReiter(vault)

  const lies = useCallback((): void => void window.dashboard.liesEinstellungen().then(setStand), [])
  useEffect(() => {
    dialog.current?.showModal()
    lies()
    void window.dashboard.liesWetter().then(setWetter)
    void window.dashboard.liesVertraute().then(setVertraute)
    void window.dashboard.istHandyAn().then((an) => setHandy(an ? 'an' : 'aus'))
    void window.dashboard.liesPush().then(setPush)
    void window.dashboard.istNeuheitAn().then(setNeuheit)
    void window.dashboard.sindMitteilungenAn().then((an) => setMitteilungen(an ? 'an' : 'aus'))
    // Der automatische Start lässt sich auch in den Systemeinstellungen ändern.
    window.addEventListener('focus', lies)
    return () => window.removeEventListener('focus', lies)
  }, [lies])

  return (
    <dialog ref={dialog} className="auswahl einstellungen" onClose={schliesse} aria-labelledby="einstellungen-titel">
      <header className="einstellungen-kopf">
        <h2 id="einstellungen-titel">{t('leiste.einstellungen')}</h2>
        <div className="umschalter" role="group" aria-label={t('einstellungen.bereich')}>
          {bereiche.map((b) => (
            <button key={b} aria-pressed={b === bereich} onClick={() => waehleBereich(b)}>
              {t(`einstellungen.bereich_${b}`)}
            </button>
          ))}
        </div>
      </header>
      <div className="einstellungen-inhalt" key={bereich}>
        {bereich === 'allgemein' && (
          <>
          <Zeile titel={t('sprachwahl.titel')} text={t('sprachwahl.text')}>
            <Sprachwahl melde={melde} />
          </Zeile>
          {stand && (
            <>
              <Zeile
                titel={t('schnellnotiz.titel')}
                text={
                  stand.kuerzelAktiv
                    ? t('einstellungen.kuerzelAktiv')
                    : t('einstellungen.kuerzelInaktiv')
                }
              >
                <Aufnahme kuerzel={stand.kuerzel} fertig={lies} />
              </Zeile>
              <Schalter
                titel={t('einstellungen.symbol')}
                text={t('einstellungen.symbolText')}
                an={stand.leiste}
                setze={(an) => void window.dashboard.setzeLeiste(an).then(lies)}
              />
              <Schalter
                titel={t('einstellungen.autostart')}
                text={
                  stand.autostart === 'freigeben'
                    ? t('einstellungen.autostartWartet')
                    : t('einstellungen.autostartText')
                }
                an={stand.autostart !== 'aus'}
                setze={(an) =>
                  void window.dashboard.setzeAutostart(an).then((neu) => {
                    setStand(neu)
                    if (an && neu.autostart === 'aus') melde(t('einstellungen.autostartFehler'))
                  })
                }
              />
            </>
          )}
          <Schalter
            titel={t('neuheit.titel')}
            text={t('neuheit.text')}
            an={neuheit}
            setze={(an) => {
              setNeuheit(an)
              void window.dashboard.setzeNeuheit(an)
            }}
          />
          <Zeile titel={t('einstellungen.seitenleiste')} text={t('einstellungen.seitenleisteText')}>
            <button className="nebenknopf" disabled={istStandard(ordnung)} onClick={() => setzeOrdnung(standardOrdnung())}>
              {t('einstellungen.zuruecksetzen')}
            </button>
          </Zeile>
          <Zeile titel={t('einstellungen.claude')} text={t('einstellungen.claudeText')}>
            <button className="nebenknopf" onClick={zeigeWillkommen}>
              {t('allgemein.ansehen')}
            </button>
          </Zeile>
          {vertraute.length > 0 && (
            <section className="einstellung-block vertraute">
              <strong>{t('vertrauen.liste')}</strong>
              <p className="leise">{t('vertrauen.listeText')}</p>
              <ul>
                {vertraute.map((o) => (
                  <li key={o}>
                    <span>{o}</span>
                    <button className="mehr" aria-label={t('vertrauen.entziehenName', { ordner: o })} onClick={() => void window.dashboard.vergissOrdner(o).then(setVertraute)}>
                      {t('vertrauen.entziehen')}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          </>
        )}
        {bereich === 'vault' && (
          <>
          <Zeile titel={t('einstellungen.projekte')} text={t('einstellungen.projekteText')}>
            <button className="nebenknopf" disabled={vault.laedt || !!vault.fehler} onClick={() => richteEin('projekte')}>
              {t('einstellungen.auswaehlen')}
            </button>
          </Zeile>
          <Zeile titel={t('einstellungen.ordner')} text={t('einstellungen.ordnerText')}>
            <button className="nebenknopf" disabled={vault.laedt || !!vault.fehler} onClick={() => richteEin('ordner')}>
              {t('allgemein.aendern')}
            </button>
          </Zeile>
          <Zeile titel={t('sicherungen.titel')} text={t('einstellungen.sicherungenText')}>
            <button className="nebenknopf" disabled={vault.laedt || !!vault.fehler} onClick={zeigeSicherungen}>
              {t('allgemein.ansehen')}
            </button>
          </Zeile>
          <fieldset className="einstellung-block reiterwahl">
            <legend>{t('einstellungen.reiter')}</legend>
            {reiterListe()
              .filter((r) => r !== 'notizen' && !pluginVon(r) && (r !== 'alle' || window.dashboard.mehrereVaults))
              .map((r) => (
                <label key={r}>
                  <input
                    type="checkbox"
                    checked={sichtbar.includes(r)}
                    disabled={!moeglich.includes(r)}
                    onChange={(e) => schalteReiter(r, e.target.checked)}
                  />
                  {eintragName(r)}
                  {!moeglich.includes(r) && <span className="leise">{t('einstellungen.ordnerFehlt', { ordner: reiterOrdner(r)?.[0] ?? eintragName(r) })}</span>}
                </label>
              ))}
          </fieldset>
          </>
        )}
        {bereich === 'heute' && (
          <>
          <Zeile titel={t('einstellungen.wetter')} text={wetter?.ort ? `${wetter.ort.name}, ${wetter.ort.region}` : t('einstellungen.wetterAus')}>
            <button className="nebenknopf" onClick={() => setSucht(true)}>
              {wetter?.ort ? t('allgemein.aendern') : t('einstellungen.ortWaehlen')}
            </button>
          </Zeile>
          <div className="einstellung-block">
            <strong>{t('einstellungen.kalender')}</strong>
            <Kalenderfuss {...kalender} offen melde={melde} />
          </div>
          </>
        )}
        {bereich === 'mitteilungen' && (
          <>
          <Schalter
            titel={t('einstellungen.mitteilung')}
            text={
              mitteilungen === 'gesperrt'
                ? t('mitteilung.gesperrt')
                : t('einstellungen.mitteilungText')
            }
            an={mitteilungen !== 'aus'}
            setze={(an) =>
              void window.dashboard.setzeMitteilungen(an).then((neu) => {
                setMitteilungen(neu)
                if (neu === 'gesperrt') void window.dashboard.oeffneMitteilungsrechte()
              })
            }
          />
          {push && (
            <Pushzeile
              stand={push}
              setze={(neu) => {
                setPush(neu)
                // Der Hauptprozess schaltet den anderen Weg ab, sonst käme alles doppelt.
                if (neu === 'an') setHandy('aus')
              }}
            />
          )}
          <Schalter
            titel={t('einstellungen.handy')}
            text={handyText[handy]}
            an={handy === 'an' || handy === 'fragt'}
            setze={(an) => {
              if (an) setHandy('fragt')
              void window.dashboard
                .setzeHandy(an)
                .catch(() => 'fehler' as const)
                .then((neu) => {
                  setHandy(neu)
                  if (neu === 'an') setPush((p) => (p === 'an' ? 'aus' : p))
                  if (neu === 'gesperrt') void window.dashboard.oeffneErinnerungsrechte()
                })
            }}
          />
          </>
        )}
      </div>
      <footer className="einstellungen-fuss">
        <button className="nebenknopf" autoFocus onClick={() => dialog.current?.close()}>
          {t('allgemein.fertig')}
        </button>
      </footer>
      {sucht && (
        <Ortsuche
          hatOrt={!!wetter?.ort}
          schliesse={() => setSucht(false)}
          waehle={(ort) => {
            setSucht(false)
            void window.dashboard
              .waehleOrt(ort)
              .then(setWetter)
              .then(meldeUmfeld)
              .catch(() => melde(t('wetter.ortFehler')))
          }}
        />
      )}
    </dialog>
  )
}

/** Tasten, die sich als Kürzel eignen. e.code nennt die Taste unabhängig von Option und Umschalt. */
function ausTaste(e: KeyboardEvent, namen: ReadonlyMap<string, string> | null): Kuerzel | null {
  const code = /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2})|(Space))$/.exec(e.code)
  const taste = code?.[1] ?? code?.[2] ?? code?.[3] ?? code?.[4]
  if (!taste || !(e.ctrlKey || e.altKey || e.metaKey)) return null
  const zusatz: [boolean, string, string][] = [
    [e.ctrlKey, 'Control', 'Ctrl'],
    [e.altKey, 'Alt', 'Option'],
    [e.shiftKey, 'Shift', t('einstellungen.umschalt')],
    [e.metaKey, 'Command', 'Cmd']
  ]
  const gedrueckt = zusatz.filter(([an]) => an)
  // Auf deutschen Tastaturen heißt die Taste KeyZ zum Beispiel Y.
  const name = taste === 'Space' ? t('einstellungen.leertaste') : (namen?.get(e.code)?.toUpperCase() ?? taste)
  return {
    taste: [...gedrueckt.map(([, t]) => t), taste].join('+'),
    name: [...gedrueckt.map(([, , n]) => n), name].join(' + ')
  }
}

type Tastatur = { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> }

function Aufnahme({ kuerzel, fertig }: { kuerzel: Kuerzel; fertig: () => void }) {
  const [nimmtAuf, setNimmtAuf] = useState(false)
  const [hinweis, setHinweis] = useState('')
  const [namen, setNamen] = useState<ReadonlyMap<string, string> | null>(null)
  useEffect(() => {
    const { keyboard } = navigator as Navigator & { keyboard?: Tastatur }
    void keyboard?.getLayoutMap?.().then(setNamen, () => undefined)
  }, [])

  const beiTaste = (e: KeyboardEvent): void => {
    if (!nimmtAuf || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return setNimmtAuf(false)
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return
    const neu = ausTaste(e, namen)
    if (!neu) return setHinweis(t('einstellungen.kuerzelRegel'))
    void window.dashboard.setzeKuerzel(neu).then((ok) => {
      setHinweis(ok ? '' : t('einstellungen.kuerzelBelegt', { name: neu.name }))
      if (!ok) return
      setNimmtAuf(false)
      fertig()
    })
  }

  return (
    <div className="aufnahme">
      <button
        className="nebenknopf"
        aria-pressed={nimmtAuf}
        onClick={() => {
          setNimmtAuf(true)
          setHinweis('')
        }}
        onKeyDown={beiTaste}
        onBlur={() => setNimmtAuf(false)}
      >
        {nimmtAuf ? t('einstellungen.kuerzelDruecken') : kuerzel.name}
      </button>
      {hinweis && (
        <p className="abweichung" role="status">
          {hinweis}
        </p>
      )}
    </div>
  )
}
