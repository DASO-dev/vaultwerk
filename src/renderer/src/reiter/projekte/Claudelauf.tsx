import { useEffect, useState } from 'react'
import { dauer, geradeDran, type Lauf, type Schritt } from '../../../../shared/claudelauf'
import { Antworttext } from '../../bausteine/Antworttext'
import { Inline } from '../../bausteine/Inline'
import { Karte } from '../../bausteine/Karte'
import { Symbol } from '../../bausteine/Symbol'
import type { NotizKontext } from '../../notiz/kontext'
import { t } from '../../../../shared/sprache'

const STAND: Record<Lauf['stand'], string> = {
  wartet: t('lauf.wartet'),
  laeuft: t('lauf.arbeitet'),
  fertig: t('lauf.fertig'),
  frage: t('lauf.brauchtAntwort'),
  fehler: t('lauf.nichtGeklappt'),
  angehalten: t('lauf.angehalten')
}

/** So viele Schritte sind während der Arbeit zu sehen. */
const LETZTE = 4

interface Eigenschaften {
  laeufe: Lauf[]
  kontext: NotizKontext
  /** Steht die Aufgabe noch offen in der Notiz? */
  istOffen: (lauf: Lauf) => boolean
  hakeAb: (lauf: Lauf) => void
  melde: (hinweis: string) => void
}

/** Was Claude Code in diesem Projekt macht: Laufendes und Fragen ausführlich, darunter was noch wartet und was war */
export function Claudekarte({ laeufe, ...rest }: Eigenschaften) {
  const wartend = laeufe.filter((l) => l.stand === 'wartet').reverse()
  const andere = laeufe.filter((l) => l.stand !== 'wartet')
  const wichtig = [...andere.filter((l) => l.stand === 'laeuft'), ...andere.filter((l) => l.stand === 'frage')]
  // Ist nichts davon da, zählt, was zuletzt fertig wurde.
  const zuletzt = [...andere].sort((a, b) => (b.ende ?? 0) - (a.ende ?? 0))
  const oben = wichtig.length ? wichtig : zuletzt.slice(0, 1)
  const weitere = zuletzt.filter((l) => !oben.includes(l))
  const erster = oben[0] ?? wartend[0]
  if (!erster) return null
  // Noch nicht angesehene Ergebnisse sollen nicht zugeklappt verschwinden.
  const ansehen = weitere.filter((l) => l.stand === 'fertig' && rest.istOffen(l)).length
  return (
    <Karte titel="Claude Code" klasse="claudekarte" zusatz={<Zeit lauf={erster} />}>
      {oben.map((l) => (
        <Ansicht key={l.id} lauf={l} {...rest} />
      ))}
      {wartend.length > 0 && (
        <div className="lauf-schlange">
          <h3>{t('lauf.alsNaechstes', { n: wartend.length })}</h3>
          <ol>
            {wartend.map((l) => (
              <li key={l.id}>
                <Inline text={l.antwort ? t('lauf.antwortZu', { aufgabe: l.aufgabe }) : l.aufgabe} kontext={rest.kontext} />
                <button className="symbolknopf" aria-label={t('lauf.nichtSenden', { aufgabe: l.aufgabe })} title={t('lauf.ausSchlange')} onClick={() => void window.dashboard.raeumeLaufWeg(l.id)}>
                  <Symbol name="kreuz" groesse={14} />
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
      {weitere.length > 0 && (
        <details className="aeltere" open={ansehen > 0 || undefined}>
          <summary>
            {t('lauf.fruehere', { n: weitere.length })}{ansehen > 0 && `, ${t('lauf.zumAnsehen', { n: ansehen })}`}
          </summary>
          {weitere.map((l) => (
            <details key={l.id} className="lauf-frueher">
              <summary>
                <Inline text={l.aufgabe} kontext={rest.kontext} /> <span className="leise">{STAND[l.stand]}</span>
              </summary>
              <Ansicht lauf={l} ohneTitel {...rest} />
            </details>
          ))}
        </details>
      )}
    </Karte>
  )
}

function Zeit({ lauf }: { lauf: Lauf }) {
  const laeuft = lauf.stand === 'laeuft'
  const [jetzt, setJetzt] = useState(Date.now)
  useEffect(() => {
    if (!laeuft) return
    const uhr = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(uhr)
  }, [laeuft])
  const ms = (laeuft ? Math.max(jetzt, lauf.beginn) : (lauf.ende ?? lauf.beginn)) - lauf.beginn
  return (
    <span className="lauf-stand" data-stand={lauf.stand}>
      {STAND[lauf.stand]}
      {ms > 0 && (laeuft ? ` ${t('lauf.seit', { dauer: dauer(ms) })}` : ` ${t('lauf.nach', { dauer: dauer(ms) })}`)}
    </span>
  )
}

function Ansicht({ lauf, kontext, istOffen, hakeAb, melde, ohneTitel }: { lauf: Lauf; ohneTitel?: boolean } & Omit<Eigenschaften, 'laeufe'>) {
  const laeuft = lauf.stand === 'laeuft'
  const { plan, schritte, dateien, abgelehnt } = lauf
  const fertige = plan.filter((p) => p.fertig).length
  const terminal = (): void =>
    void window.dashboard.oeffneLauf(lauf.id).catch(() => melde(t('lauf.terminalFehler')))
  return (
    <div className="lauf">
      {!ohneTitel && (
        <h3>
          <Inline text={lauf.aufgabe} kontext={kontext} />
        </h3>
      )}
      {lauf.zusatz && <p className="lauf-du">{lauf.zusatz}</p>}

      {plan.length > 0 && (
        <>
          <div className="fortschritt" role="img" aria-label={t('lauf.punkteFertig', { fertig: fertige, alle: plan.length })}>
            {plan.map((p, i) => (
              <span key={i} data-stand={p.fertig ? 'fertig' : laeuft && i === plan.findIndex((x) => !x.fertig) ? 'aktuell' : undefined} />
            ))}
          </div>
          <ul className="lauf-plan">
            {plan.map((p, i) => (
              <li key={i} data-fertig={p.fertig || undefined}>
                <span aria-hidden="true">{p.fertig && <Symbol name="haken" groesse={12} />}</span>
                <Inline text={p.text} kontext={kontext} />
              </li>
            ))}
          </ul>
        </>
      )}

      {laeuft ? (
        <div className="lauf-schritte" aria-live="polite">
          {schritte.length ? <Schritte liste={schritte.slice(-LETZTE)} kontext={kontext} /> : <p className="leise">{t('lauf.faengtAn')}</p>}
        </div>
      ) : (
        <>
          {lauf.ergebnis && <Antworttext text={lauf.ergebnis} kontext={kontext} />}
          {lauf.hinweis && <p className={lauf.stand === 'fehler' ? 'abweichung' : 'leise'}>{lauf.hinweis}</p>}
        </>
      )}

      {dateien.length > 0 && (
        <p className="lauf-dateien">
          <span className="leise">{t('lauf.dateienGeaendert', { n: dateien.length })}</span>{' '}
          {dateien.map((d) => (
            <code key={d}>{d}</code>
          ))}
        </p>
      )}
      {!laeuft && abgelehnt.length > 0 && (
        <details className="lauf-mehr">
          <summary>
            {t('lauf.abgelehnt', { n: abgelehnt.length })}
          </summary>
          {abgelehnt.map((b) => (
            <code key={b}>{b}</code>
          ))}
          <p className="leise">{t('lauf.imTerminalFragt')}</p>
        </details>
      )}
      {(laeuft ? schritte.length > LETZTE : schritte.length > 0) && (
        <details className="lauf-mehr">
          <summary>{t('lauf.alleSchritte', { n: schritte.length })}</summary>
          <Schritte liste={schritte} kontext={kontext} />
        </details>
      )}

      {laeuft ? (
        <div className="lauf-knoepfe">
          <button className="nebenknopf" onClick={() => void window.dashboard.halteClaudeAn(lauf.id)}>
            {t('allgemein.anhalten')}
          </button>
        </div>
      ) : (
        <>
          {lauf.sitzung && <Antwort lauf={lauf} melde={melde} />}
          <div className="lauf-knoepfe">
            {(!lauf.sitzung || lauf.antwort) && (
              <button
                className="knopf"
                onClick={() =>
                  void window.dashboard
                    .starteLauf(lauf.id)
                    .catch(() => ({ art: 'fehler' as const, text: t('claude.startFehler') }))
                    .then((e) => e.art === 'fehler' && melde(e.text))
                }
              >
                {t('lauf.starten')}
              </button>
            )}
            {lauf.stand === 'fertig' && istOffen(lauf) && (
              <button className="knopf" onClick={() => hakeAb(lauf)}>
                {t('lauf.abhaken')}
              </button>
            )}
            {lauf.sitzung && (
              <button className="nebenknopf" onClick={terminal}>
                {t('lauf.imTerminalWeiter')}
              </button>
            )}
            <button className="nebenknopf" onClick={() => void window.dashboard.raeumeLaufWeg(lauf.id)}>
              {t('lauf.ausblenden')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Antwort({ lauf, melde }: { lauf: Lauf; melde: (hinweis: string) => void }) {
  const [text, setText] = useState('')
  const sende = (): void => {
    if (!text.trim()) return
    void window.dashboard
      .antworteClaude(lauf.id, text)
      .catch(() => ({ art: 'fehler' as const, text: t('claude.startFehler') }))
      .then((e) => (e.art === 'fehler' ? melde(e.text) : setText('')))
  }
  return (
    <form
      className="lauf-antwort"
      onSubmit={(e) => {
        e.preventDefault()
        sende()
      }}
    >
      <input
        placeholder={lauf.stand === 'frage' ? t('lauf.deineAntwort') : lauf.stand === 'fertig' ? t('lauf.aendernLassen') : t('lauf.weitermachen')}
        aria-label={t('lauf.nachricht')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="symbolknopf" aria-label={t('lauf.senden')} disabled={!text.trim()}>
        <Symbol name="hoch" />
      </button>
    </form>
  )
}

export function Schritte({ liste, kontext }: { liste: Schritt[]; kontext: NotizKontext }) {
  return (
    <ol className="schrittliste">
      {liste.map((s, i) => (
        <li key={s.id ?? `${i}${s.text.slice(0, 20)}`} data-art={s.art} data-daneben={s.daneben || undefined}>
          {s.art === 'werkzeug' ? s.text : <Antworttext text={s.text} kontext={kontext} />}
          {s.daneben && <span className="leise"> {t('lauf.hatNichtGeklappt')}</span>}
        </li>
      ))}
    </ol>
  )
}

/** Eine Zeile unter der Aufgabe, solange Claude daran arbeitet oder etwas zu sagen hat */
export function Laufzeile({ lauf }: { lauf: Lauf }) {
  if (lauf.stand === 'angehalten') return null
  if (lauf.stand === 'wartet') return <p className="laufzeile">{t('lauf.kommtDran')}</p>
  return (
    <p className="laufzeile" data-stand={lauf.stand}>
      {lauf.stand === 'laeuft' ? `Claude: ${geradeDran(lauf)}` : `Claude: ${STAND[lauf.stand]}`}
    </p>
  )
}
