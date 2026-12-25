import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { baueZiele, brauchtZiele, type Gedankenart, type Ziel } from '../../../../shared/einsortieren'
import { tagesnotizPfad } from '../../../../shared/aufbau'
import { ausIso, isoTag } from '../../../../shared/heute'
import { KeinVault } from '../../bausteine/KeinVault'
import type { Oeffne } from '../../bausteine/Quelle'
import { Symbol } from '../../bausteine/Symbol'
import type { Claudestand } from '../../../../shared/schnittstelle'
import { insFeld } from '../../bausteine/feld'
import {
  entferne,
  leereVerlauf,
  legeInInbox,
  legeUngeordnetAb,
  macheRueckgaengig,
  sende,
  useDump,
  verschiebe,
  versucheNochmal,
  type Abgelegt,
  type Nachricht
} from '../../zustand/dump'
import { useJetzt, useTexte } from '../../zustand/texte'
import type { Vault } from '../../zustand/vault'
import { datumsformat, t } from '../../../../shared/sprache'

const ENTWURF = 'braindump-entwurf'
const artnamen: Record<Gedankenart, string> = {
  aufgabe: t('dump.aufgabe'),
  idee: t('dump.idee'),
  entscheidung: t('dump.entscheidung'),
  termin: t('termine.termin'),
  erlebt: t('dump.erlebt')
}
const gruppen: [Ziel['art'][], string][] = [
  [['heute', 'inbox'], t('dump.allgemein')],
  [['projekt'], t('leiste.projekte')],
  [['bereich'], t('graph.bereiche')],
  [['ressource'], t('dump.ressourcen')]
]
const uhrzeit = datumsformat({ hour: '2-digit', minute: '2-digit' })
const tagName = datumsformat({ weekday: 'short', day: '2-digit', month: '2-digit' })

interface Eigenschaften {
  vault: Vault
  zeit: Date | null
  oeffne: Oeffne
  melde: (hinweis: string) => void
}

/** Schreiben wie im Chat, Claude verteilt es auf die Notizen */
export function BrainDump({ vault, zeit, oeffne, melde }: Eigenschaften) {
  const heute = isoTag(useJetzt(zeit))
  const texte = useTexte(vault, brauchtZiele)
  const ziele = useMemo(() => (texte ? baueZiele(texte, tagesnotizPfad(heute)) : []), [texte, heute])
  const nachrichten = useDump()
  const [text, setText] = useState(() => localStorage.getItem(ENTWURF) ?? '')
  const feld = useRef<HTMLTextAreaElement>(null)
  const ende = useRef<HTMLDivElement>(null)
  const letzte = nachrichten.at(-1)
  /** null, solange unklar ist, ob Claude da ist. Dann gilt der normale Weg. */
  const [claude, setClaude] = useState<Claudestand | null>(null)
  useEffect(() => {
    const pruefe = (): void => void window.dashboard.liesClaudestand().then(setClaude, () => undefined)
    pruefe()
    window.addEventListener('focus', pruefe)
    return () => window.removeEventListener('focus', pruefe)
  }, [])
  const ohneClaude = claude === 'fehlt' || claude === 'abgemeldet'

  useEffect(() => {
    // Mit Klammern, denn scrollIntoView liefert inzwischen ein Promise.
    void ende.current?.scrollIntoView({ block: 'end' })
  }, [letzte?.id, letzte?.stand])
  // Das Feld wächst mit dem Text, bis zur Grenze im CSS.
  useLayoutEffect(() => {
    if (!feld.current) return
    feld.current.style.height = 'auto'
    feld.current.style.height = `${feld.current.scrollHeight}px`
  }, [text])

  if (vault.fehler) return <KeinVault vault={vault} />

  const aendere = (neu: string): void => {
    setText(neu)
    localStorage.setItem(ENTWURF, neu)
  }
  const los = (): void => {
    if (!text.trim() || !ziele.length) return
    if (ohneClaude) legeInInbox(text.trim(), ziele, heute)
    else sende(text.trim(), ziele, heute)
    aendere('')
    feld.current?.focus()
  }
  const beiTaste = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    los()
  }

  return (
    <div className="dump">
      <div className="dump-verlauf">
        <div className="dump-spalte">
          {!nachrichten.length && (
            <div className="dump-leer">
              <h1>{t('dump.titel')}</h1>
              <p className="leise">
                {ohneClaude ? t('dump.ohneClaudeText') : t('dump.text')}
              </p>
            </div>
          )}
          {nachrichten.map((n) => (
            <Beitrag key={n.id} n={n} ziele={ziele} oeffne={oeffne} melde={melde} bearbeite={(alt) => {
              aendere(text.trim() ? `${alt}\n${text}` : alt)
              entferne(n.id)
              feld.current?.focus()
            }} />
          ))}
          <div ref={ende} />
        </div>
      </div>
      <div className="dump-spalte dump-eingabe">
        {ohneClaude && <p className="dump-hinweis">{t(claude === 'fehlt' ? 'dump.claudeFehlt' : 'dump.claudeAbgemeldet')}</p>}
        <div className="dump-feld" onMouseDown={(e) => insFeld(e, feld.current)}>
          <textarea
            ref={feld}
            rows={1}
            autoFocus
            aria-label={t('leiste.dump')}
            placeholder={t('dump.platzhalter')}
            value={text}
            onChange={(e) => aendere(e.target.value)}
            onKeyDown={beiTaste}
          />
          <button className="senden" aria-label={ohneClaude ? t('dump.inInbox') : t('dump.einsortieren')} title={ohneClaude ? t('dump.inInbox') : t('dump.einsortierenTaste')} disabled={!text.trim() || !ziele.length} onClick={los}>
            <Symbol name="hoch" />
          </button>
        </div>
        <p className="leise dump-fuss">
          <span>{ohneClaude ? t('dump.tastenOhne') : t('dump.tasten')}</span>
          {nachrichten.some((n) => n.stand !== 'laeuft') && (
            <button className="mehr" title={t('dump.eintraegeBleiben')} onClick={leereVerlauf}>
              {t('dump.leeren')}
            </button>
          )}
        </p>
      </div>
    </div>
  )
}

interface BeitragEigenschaften {
  n: Nachricht
  ziele: Ziel[]
  oeffne: Oeffne
  melde: (hinweis: string) => void
}

function Beitrag({ n, ziele, oeffne, melde, bearbeite }: BeitragEigenschaften & { bearbeite: (text: string) => void }) {
  const drin = n.ablage.filter((a) => a.stand === 'drin').length
  return (
    <article className="beitrag">
      <p className="dump-meins">{n.text}</p>
      <div className="dump-antwort" aria-live="polite">
        {n.stand === 'laeuft' && <p className="leise dump-laeuft">{t('dump.laeuft')}</p>}
        {n.stand === 'fehler' && (
          <>
            <p className="abweichung">{n.hinweis} {t('dump.textNochDa')}</p>
            <div className="schnellstart">
              <button className="nebenknopf" onClick={() => versucheNochmal(n.id, ziele)}>
                {t('dump.nochmal')}
              </button>
              <button className="nebenknopf" onClick={() => void legeUngeordnetAb(n.id, ziele)}>
                {t('dump.inInbox')}
              </button>
              <button className="nebenknopf" onClick={() => bearbeite(n.text)}>
                {t('dump.bearbeiten')}
              </button>
            </div>
          </>
        )}
        {n.stand === 'fertig' && (
          <>
            <p className="leise">
              {!drin ? t(n.ablage.some((a) => a.stand === 'zurueck') ? 'dump.allesZurueck' : 'dump.nichtsGeschrieben') : n.ungeordnet ? t('dump.inInboxGelegt', { n: drin }) : drin === 1 ? t('dump.einsortiert') : t('dump.mehrereEinsortiert', { n: drin })}, {uhrzeit.format(n.zeit)}
            </p>
            <ul>
              {n.ablage.map((a, i) => (
                <Eintrag key={i} n={n} nr={i} a={a} ziele={ziele} oeffne={oeffne} melde={melde} />
              ))}
            </ul>
          </>
        )}
      </div>
    </article>
  )
}

function Eintrag({ n, nr, a, ziele, oeffne, melde }: BeitragEigenschaften & { nr: number; a: Abgelegt }) {
  const aktuell = ziele.find((z) => z.pfad === a.pfad)
  const wann = a.art === 'termin' ? `${tagName.format(ausIso(a.datum))}${a.uhrzeit && `, ${a.uhrzeit}`}: ` : ''
  return (
    <li data-stand={a.stand}>
      <p>
        {wann}
        {a.text}
      </p>
      <div className="eintrag-fuss">
        <span className="leise">{artnamen[a.art]}</span>
        <select
          aria-label={t('dump.zielAendern')}
          title={t('dump.woanders')}
          value={a.stand === 'drin' ? (aktuell?.id ?? '') : ''}
          onChange={(e) =>
            void verschiebe(n.id, nr, e.target.value, ziele).then(
              (ok) => !ok && melde(t('dump.alterOrt'))
            )
          }
        >
          {(a.stand !== 'drin' || !aktuell) && <option value="">{a.stand === 'drin' ? a.zielname : t('dump.woandershin')}</option>}
          {gruppen.map(([arten, titel]) => (
            <optgroup key={titel} label={titel}>
              {ziele
                .filter((z) => arten.includes(z.art))
                .map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        {a.stand === 'drin' ? (
          <>
            {a.einfuegung?.abschnitt && <span className="leise">{a.einfuegung.abschnitt}</span>}
            <span className="eintrag-knoepfe">
              <button className="mehr" onClick={(e) => oeffne(a.pfad, e.metaKey)}>
                {t('allgemein.ansehen')}
              </button>
              <button
                className="mehr"
                onClick={() =>
                  void macheRueckgaengig(n.id, nr).then(
                    (ok) => !ok && melde(t('dump.bleibtStehen'))
                  )
                }
              >
                {t('dump.rueckgaengig')}
              </button>
            </span>
          </>
        ) : (
          <span className={a.stand === 'fehler' ? 'abweichung' : 'leise'}>
            {a.stand === 'fehler' ? t('dump.schreibfehler') : t('dump.zurueckgenommen')}
          </span>
        )}
      </div>
    </li>
  )
}
