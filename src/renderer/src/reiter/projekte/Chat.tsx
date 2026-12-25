import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { aufgabenIn, NACHRICHT, type Chat as Gespraech, type Chatart, type Chatnachricht } from '../../../../shared/chat'
import { einzeilig, fuegeEin, SCHRITTE } from '../../../../shared/einsortieren'
import type { Projekt } from '../../../../shared/projekte'
import { t } from '../../../../shared/sprache'
import { vorTagen } from '../../../../shared/zeit'
import { Antworttext } from '../../bausteine/Antworttext'
import { Symbol } from '../../bausteine/Symbol'
import type { NotizKontext } from '../../notiz/kontext'
import { useChats } from '../../zustand/chats'
import { dokumente } from '../../zustand/dokumente'
import { mitVertrauen } from '../../zustand/vertrauen'
import { insFeld } from '../../bausteine/feld'
import { Schritte } from './Claudelauf'

interface Eigenschaften {
  projekt: Projekt
  /** Gibt es einen Code-Ordner, den Claude lesen kann? */
  mitCode: boolean
  kontext: NotizKontext
  melde: (hinweis: string) => void
}

const ART = 'chat-art'
/** Angefangene Nachrichten bleiben stehen, wenn man kurz woanders hinschaut. */
const entwuerfe = new Map<string, string>()
/** Zuletzt offenes Gespräch je Projekt, leer für ein neues */
const offen = new Map<string, string>()

/** Gelöschte Gespräche verschwinden sofort und sind erst nach einer Bedenkzeit wirklich weg. */
const BEDENKZEIT = 10_000
let geloescht: ReadonlyMap<string, ReturnType<typeof setTimeout>> = new Map()
const loeschhoerer = new Set<() => void>()
const beiGeloescht = (h: () => void): (() => void) => {
  loeschhoerer.add(h)
  return () => loeschhoerer.delete(h)
}
function merkeGeloescht(neu: typeof geloescht): void {
  geloescht = neu
  for (const h of loeschhoerer) h()
}
function holeZurueck(id: string): void {
  clearTimeout(geloescht.get(id))
  merkeGeloescht(new Map([...geloescht].filter(([x]) => x !== id)))
}
function loescheGleich(id: string): void {
  const uhr = setTimeout(() => void window.dashboard.loescheChat(id).finally(() => holeZurueck(id)), BEDENKZEIT)
  merkeGeloescht(new Map(geloescht).set(id, uhr))
}

/** Gespräch mit Claude über ein Projekt */
export function Chat({ projekt, mitCode, kontext, melde }: Eigenschaften) {
  const alle = useChats()
  const weg = useSyncExternalStore(beiGeloescht, () => geloescht)
  const chats = useMemo(() => alle.filter((c) => c.projekt === projekt.pfad && !weg.has(c.id)).sort((a, b) => b.zuletzt - a.zuletzt), [alle, weg, projekt.pfad])
  const zurueckholbar = alle.filter((c) => c.projekt === projekt.pfad && weg.has(c.id)).at(-1)
  const [gewaehlt, setGewaehlt] = useState<string | null>(() => offen.get(projekt.pfad) ?? null)
  const waehle = (id: string): void => {
    offen.set(projekt.pfad, id)
    setGewaehlt(id)
  }
  // Ohne eigene Wahl geht es mit dem letzten Gespräch weiter.
  const chat = gewaehlt === '' ? undefined : (chats.find((c) => c.id === gewaehlt) ?? chats[0])
  const [recht, setRecht] = useState<'lesen' | 'aendern'>(() => (localStorage.getItem(ART) === 'aendern' ? 'aendern' : 'lesen'))
  const art: Chatart = mitCode ? recht : 'reden'

  const sende = async (text: string): Promise<boolean> => {
    // Ein Gespräch ohne Code lässt sich nicht im Code-Ordner fortsetzen.
    const passt = chat && (chat.art === 'reden') === (art === 'reden')
    const e = await mitVertrauen(() => window.dashboard.sendeChat(passt ? chat.id : '', projekt.pfad, text, art)).catch(() => ({ art: 'fehler' as const, text: t('claude.startFehler') }))
    if (e.art === 'fehler') {
      melde(e.text)
      return false
    }
    waehle(e.id)
    return true
  }

  return (
    <section className="chat" aria-label={t('chat.titel')}>
      {zurueckholbar && (
        <p className="chat-geloescht" role="status">
          {t('chat.geloescht')}{' '}
          <button
            className="mehr"
            onClick={() => {
              holeZurueck(zurueckholbar.id)
              waehle(zurueckholbar.id)
            }}
          >
            {t('dump.rueckgaengig')}
          </button>
        </p>
      )}
      {chats.length > 0 && (
        <div className="chat-kopf">
          <select aria-label={t('chat.fruehere')} value={chat?.id ?? ''} onChange={(e) => waehle(e.target.value)}>
            {!chat && <option value="">{t('chat.neu')}</option>}
            {chats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.titel}, {vorTagen(new Date(c.zuletzt))}
              </option>
            ))}
          </select>
          {chat && (
            <button className="nebenknopf" onClick={() => waehle('')}>
              {t('chat.neu')}
            </button>
          )}
          {chat && !chat.laeuft && chat.sitzung && (
            <button className="nebenknopf" onClick={() => void window.dashboard.oeffneChat(chat.id).catch(() => melde(t('lauf.terminalFehler')))}>
              {t('lauf.imTerminalWeiter')}
            </button>
          )}
          {chat && !chat.laeuft && (
            <button
              className="symbolknopf"
              aria-label={t('chat.loeschen')}
              title={t('chat.loeschen')}
              onClick={() => {
                offen.delete(projekt.pfad)
                setGewaehlt(null)
                loescheGleich(chat.id)
              }}
            >
              <Symbol name="papierkorb" groesse={16} />
            </button>
          )}
        </div>
      )}
      {chat ? <Verlauf chat={chat} kontext={kontext} melde={melde} /> : <Anfang mitCode={mitCode} sende={sende} />}
      <Eingabe
        key={chat?.id ?? `neu ${projekt.pfad}`}
        merkmal={chat?.id ?? `neu ${projekt.pfad}`}
        laeuft={chat?.laeuft ? chat.id : ''}
        sende={sende}
        recht={mitCode ? recht : null}
        setzeRecht={(r) => {
          setRecht(r)
          localStorage.setItem(ART, r)
        }}
      />
    </section>
  )
}

function Anfang({ mitCode, sende }: { mitCode: boolean; sende: (text: string) => Promise<boolean> }) {
  const beispiele = [t('chat.beispiel1'), t('chat.beispiel2'), ...(mitCode ? [t('chat.beispiel3')] : [])]
  return (
    <div className="chat-verlauf chat-anfang">
      <h2>{t('chat.leer')}</h2>
      <p className="leise">{mitCode ? t('chat.leerCode') : t('chat.leerReden')}</p>
      <div>
        {beispiele.map((b) => (
          <button key={b} className="nebenknopf" onClick={() => void sende(b)}>
            {b}
          </button>
        ))}
      </div>
    </div>
  )
}

function Verlauf({ chat, kontext, melde }: { chat: Gespraech; kontext: NotizKontext; melde: (hinweis: string) => void }) {
  const flaeche = useRef<HTMLDivElement>(null)
  /** Wer nach oben blättert, soll beim Lesen nicht wieder nach unten gezogen werden. */
  const unten = useRef(true)
  useLayoutEffect(() => {
    unten.current = true
  }, [chat.id, chat.nachrichten.length])
  useLayoutEffect(() => {
    if (unten.current && flaeche.current) flaeche.current.scrollTop = flaeche.current.scrollHeight
  }, [chat])
  return (
    <div
      ref={flaeche}
      className="chat-verlauf"
      tabIndex={0}
      onScroll={(e) => {
        const f = e.currentTarget
        unten.current = f.scrollHeight - f.scrollTop - f.clientHeight < 40
      }}
    >
      <ol>
        {chat.nachrichten.map((n, i) => (
          <li key={`${n.zeit}-${i}`} data-von={n.von}>
            {n.von === 'du' ? <p className="chat-du">{n.text}</p> : <Antwort nachricht={n} laeuft={chat.laeuft && i === chat.nachrichten.length - 1} projekt={chat.projekt} kontext={kontext} melde={melde} />}
          </li>
        ))}
      </ol>
    </div>
  )
}

interface AntwortEigenschaften {
  nachricht: Chatnachricht
  laeuft: boolean
  projekt: string
  kontext: NotizKontext
  melde: (hinweis: string) => void
}

function Antwort({ nachricht, laeuft, projekt, kontext, melde }: AntwortEigenschaften) {
  const { text, schritte = [], dateien = [], abgelehnt = [], fehler } = nachricht
  const aufgaben = useMemo(() => (laeuft ? [] : aufgabenIn(text)), [laeuft, text])
  const [drin, setDrin] = useState(false)
  const uebernimm = async (): Promise<void> => {
    const zeilen = aufgaben.map(einzeilig).filter(Boolean)
    const ok = await dokumente
      .aendere(projekt, (alt) => zeilen.reduce((bisher, z) => fuegeEin(bisher, { abschnitte: [SCHRITTE], zeile: `- [ ] ${z}` }).text, alt))
      .catch(() => false)
    if (!ok) return melde(t('aufgabe.fehler'))
    setDrin(true)
    melde(t('chat.uebernommen', { n: zeilen.length }))
  }
  return (
    <div className="chat-antwort">
      {schritte.length > 0 && (
        <details className="lauf-mehr">
          <summary>
            {t('chat.schritte', { n: schritte.length })}
            {laeuft && `: ${schritte.at(-1)!.text.slice(0, 90)}`}
          </summary>
          <Schritte liste={schritte} kontext={kontext} />
        </details>
      )}
      {text && <Antworttext text={text} kontext={kontext} />}
      {laeuft && !text && (
        <p className="chat-denkt leise" role="status">
          {t('chat.denktNach')}
        </p>
      )}
      {fehler && <p className="abweichung">{fehler}</p>}
      {dateien.length > 0 && (
        <p className="lauf-dateien">
          <span className="leise">{t('lauf.dateienGeaendert', { n: dateien.length })}</span>
          {dateien.map((d) => (
            <code key={d}>{d}</code>
          ))}
        </p>
      )}
      {!laeuft && abgelehnt.length > 0 && (
        <details className="lauf-mehr">
          <summary>{t('lauf.abgelehnt', { n: abgelehnt.length })}</summary>
          {abgelehnt.map((b) => (
            <code key={b}>{b}</code>
          ))}
        </details>
      )}
      {!laeuft && text && (
        <div className="chat-knoepfe">
          {aufgaben.length > 0 && !drin && (
            <button className="nebenknopf" onClick={() => void uebernimm()}>
              {t('chat.uebernehmen', { n: aufgaben.length })}
            </button>
          )}
          <button className="symbolknopf" aria-label={t('chat.kopieren')} title={t('chat.kopieren')} onClick={() => void navigator.clipboard.writeText(text).then(() => melde(t('chat.kopiert')))}>
            <Symbol name="kopie" groesse={15} />
          </button>
        </div>
      )}
    </div>
  )
}

interface EingabeEigenschaften {
  merkmal: string
  /** Kennung des Gesprächs, in dem Claude gerade antwortet */
  laeuft: string
  sende: (text: string) => Promise<boolean>
  /** null, wenn es nichts zu wählen gibt */
  recht: 'lesen' | 'aendern' | null
  setzeRecht: (recht: 'lesen' | 'aendern') => void
}

function Eingabe({ merkmal, laeuft, sende, recht, setzeRecht }: EingabeEigenschaften) {
  const [text, setText] = useState(() => entwuerfe.get(merkmal) ?? '')
  const [schickt, setSchickt] = useState(false)
  const feld = useRef<HTMLTextAreaElement>(null)
  useEffect(() => void entwuerfe.set(merkmal, text), [merkmal, text])
  useEffect(() => feld.current?.focus({ preventScroll: true }), [])
  const los = async (): Promise<void> => {
    if (!text.trim() || laeuft || schickt) return
    setSchickt(true)
    const geschickt = text
    entwuerfe.delete(merkmal)
    setText('')
    // Klappt es nicht, ist der Text wieder da.
    if (!(await sende(geschickt))) setText(geschickt)
    setSchickt(false)
  }
  return (
    <form
      className="chat-eingabe"
      onMouseDown={(e) => insFeld(e, feld.current)}
      onSubmit={(e) => {
        e.preventDefault()
        void los()
      }}
    >
      <textarea
        ref={feld}
        rows={1}
        maxLength={NACHRICHT}
        placeholder={t('chat.schreiben')}
        aria-label={t('chat.schreiben')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
          e.preventDefault()
          void los()
        }}
      />
      {recht === 'aendern' && <p className="leise chat-hinweis">{t('chat.aendernHinweis')}</p>}
      <div className="chat-fuss">
        {recht && (
          <div className="umschalter" role="radiogroup" aria-label={t('chat.rechte')}>
            {(['lesen', 'aendern'] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={recht === r} onClick={() => setzeRecht(r)}>
                {r === 'lesen' ? t('chat.nurLesen') : t('chat.darfAendern')}
              </button>
            ))}
          </div>
        )}
        {laeuft ? (
          <button type="button" className="nebenknopf" onClick={() => void window.dashboard.halteChatAn(laeuft)}>
            {t('allgemein.anhalten')}
          </button>
        ) : (
          <button className="senden" aria-label={t('lauf.senden')} disabled={!text.trim() || schickt}>
            <Symbol name="hoch" />
          </button>
        )}
      </div>
    </form>
  )
}
