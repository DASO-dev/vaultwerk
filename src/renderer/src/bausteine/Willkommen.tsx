import { Appsymbol } from './Appsymbol'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { KEIN_ZUGRIFF, type Claudestand, type Kalenderstatus, type Mitteilungsstand, type Vaulteintrag, type Vaultergebnis } from '../../../shared/schnittstelle'
import type { Vault } from '../zustand/vault'
import { Sprachwahl } from './Sprachwahl'
import { Symbol, type Symbolname } from './Symbol'
import { sprache, t } from '../../../shared/sprache'

/** Aus der Anleitung von Anthropic. Die App startet die Zeile nie selbst. */
const INSTALLIEREN = 'curl -fsSL https://claude.ai/install.sh | bash'
const anleitung = (): string => `https://code.claude.com/docs/${sprache() === 'de' ? 'de' : 'en'}/setup`

interface Eigenschaften {
  vault: Vault
  schliesse: () => void
}

/** Beim ersten Start und später aus den Einstellungen: alles, was macOS erlauben muss, und die Verbindung zu Claude */
export function Willkommen({ vault, schliesse }: Eigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const { hatVault } = window.dashboard
  const [hinweis, setHinweis] = useState('')
  const zu = (): void => {
    void window.dashboard.merkeBegruesst()
    schliesse()
  }
  return (
    <dialog ref={dialog} className="auswahl willkommen" aria-labelledby="willkommen-titel" onCancel={(e) => !hatVault && e.preventDefault()} onClose={zu}>
      <header>
        <span className="willkommen-symbol">
          <Appsymbol />
        </span>
        <Sprachwahl melde={setHinweis} />
        <h2 id="willkommen-titel">{t('willkommen.titel')}</h2>
        <p className="leise">
          {hatVault
            ? t('willkommen.text')
            : t('willkommen.textOhneVault')}
        </p>
        {hinweis && <p role="alert">{hinweis}</p>}
      </header>
      {hatVault ? (
        <ul className="willkommen-liste">
          <Vaultpunkt vault={vault} />
          <Claudepunkt />
          <Mitteilungspunkt />
          <Kalenderpunkt />
        </ul>
      ) : (
        <Ersterwahl />
      )}
      {hatVault && <div className="einrichtung-ende">
        <p className="leise">{t('willkommen.spaeter')}</p>
        <span />
        <button className="knopf" autoFocus onClick={() => dialog.current?.close()}>
          {t('willkommen.los')}
        </button>
      </div>}
    </dialog>
  )
}

/** Allererster Start: Ohne Vault geht noch nichts, danach startet die App kurz neu und es geht hier weiter. */
function Ersterwahl() {
  const [vaults, setVaults] = useState<Vaulteintrag[] | null>(null)
  const [hinweis, setHinweis] = useState('')
  const [wechselt, setWechselt] = useState(false)
  useEffect(() => {
    const lade = (): void => void window.dashboard.listeVaults().then(setVaults)
    lade()
    // Vielleicht hat jemand gerade in Obsidian einen Vault angelegt.
    window.addEventListener('focus', lade)
    return () => window.removeEventListener('focus', lade)
  }, [])
  const tu = async (ruf: () => Promise<Vaultergebnis>): Promise<void> => {
    setHinweis('')
    const e = await ruf().catch((): Vaultergebnis => ({ art: 'fehler', text: t('willkommen.vaultFehler') }))
    if (e.art === 'fehler') setHinweis(e.text)
    setWechselt(e.art === 'wechselt')
  }
  if (!vaults) return null
  return (
    <>
      <ul className="willkommen-liste">
        {vaults.map((v) => (
          <Punkt key={v.id} titel={v.name} text={v.ort} symbol="tresor">
            <button className="knopf" disabled={wechselt} onClick={() => void tu(() => window.dashboard.wechsleVault(v.id))}>
              {t('allgemein.oeffnen')}
            </button>
          </Punkt>
        ))}
        {!vaults.length && (
          <Punkt titel={t('willkommen.keinVault')} text={t('willkommen.keinVaultText')} symbol="tresor">
            <button className="nebenknopf" onClick={() => void window.dashboard.oeffneWebseite('https://obsidian.md')}>
              {t('willkommen.obsidianLaden')}
            </button>
          </Punkt>
        )}
      </ul>
      <p className="abweichung" role="status">
        {hinweis}
      </p>
      <div className="einrichtung-ende">
        <p className="leise">{wechselt ? t('willkommen.oeffnet') : t('willkommen.notizenBleiben')}</p>
        <span />
        <button className="nebenknopf" disabled={wechselt} onClick={() => void tu(window.dashboard.fuegeVaultHinzu)}>
          {t('vaultwahl.andererOrdner')}
        </button>
      </div>
    </>
  )
}

interface Punkteigenschaften {
  titel: string
  text: string
  /** Haken statt Kreis */
  fertig?: boolean
  /** Statt Kreis und Haken, wo es nichts zu erledigen gibt */
  symbol?: Symbolname
  hinweis?: string
  /** Steht in voller Breite darunter */
  unten?: ReactNode
  children?: ReactNode
}

function Punkt({ titel, text, fertig, symbol, hinweis, unten, children }: Punkteigenschaften) {
  return (
    <li data-fertig={fertig || undefined}>
      {symbol ? (
        <Symbol name={symbol} groesse={20} />
      ) : (
        <span className="kreis" aria-hidden="true">
          {fertig && <Symbol name="haken" groesse={13} />}
        </span>
      )}
      <div>
        <strong>{titel}</strong>
        <p className="leise">{text}</p>
        <p className="abweichung" role="status">
          {hinweis}
        </p>
      </div>
      <div className="willkommen-knoepfe">{children}</div>
      {unten}
    </li>
  )
}

function Vaultpunkt({ vault }: { vault: Vault }) {
  const gesperrt = vault.fehler.includes(KEIN_ZUGRIFF)
  const notizen = vault.eintraege.filter((e) => e.art === 'notiz').length
  return (
    <Punkt
      titel={t('willkommen.deinVault')}
      fertig={!vault.laedt && !vault.fehler}
      text={
        vault.fehler
          ? t('willkommen.vaultGesperrt')
          : vault.laedt
            ? t('willkommen.vaultFragt')
            : t('willkommen.vaultDa', { name: vault.name, notizen: t('graph.notizen', { n: notizen }) })
      }
    >
      {gesperrt && (
        <button className="nebenknopf" onClick={() => void window.dashboard.oeffneOrdnerrechte()}>
          {t('allgemein.erlauben')}
        </button>
      )}
      {vault.fehler && (
        <button className="nebenknopf" onClick={vault.nochmal}>
          {t('willkommen.erneutPruefen')}
        </button>
      )}
    </Punkt>
  )
}

const claudeText: Record<Claudestand | 'prueft', string> = {
  prueft: t('willkommen.claudePrueft'),
  fehlt: t('willkommen.claudeFehlt'),
  abgemeldet: t('willkommen.claudeAbgemeldet'),
  unklar: t('willkommen.claudeUnklar'),
  bereit: t('willkommen.claudeBereit')
}

function Claudepunkt() {
  const [stand, setStand] = useState<Claudestand | 'prueft'>('prueft')
  const [wartet, setWartet] = useState(false)
  const [probe, setProbe] = useState<{ laeuft: boolean; ergebnis: string | null }>({ laeuft: false, ergebnis: null })
  const pruefe = useCallback((): void => void window.dashboard.liesClaudestand().then(setStand, () => setStand('unklar')), [])

  useEffect(() => {
    pruefe()
    // Wer aus dem Terminal oder Browser zurückkommt, soll nichts mehr klicken müssen.
    window.addEventListener('focus', pruefe)
    return () => window.removeEventListener('focus', pruefe)
  }, [pruefe])
  useEffect(() => {
    if (!wartet || stand === 'bereit') return
    const uhr = setInterval(pruefe, 3000)
    const ende = setTimeout(() => setWartet(false), 5 * 60_000)
    return () => {
      clearInterval(uhr)
      clearTimeout(ende)
    }
  }, [wartet, stand, pruefe])

  const probiere = async (): Promise<void> => {
    setProbe({ laeuft: true, ergebnis: null })
    setProbe({ laeuft: false, ergebnis: await window.dashboard.probiereClaude().catch(() => t('claude.startFehler')) })
  }
  const da = stand === 'bereit' || stand === 'unklar'
  return (
    <Punkt
      titel="Claude"
      fertig={stand === 'bereit' || probe.ergebnis === ''}
      text={probe.ergebnis === '' ? t('willkommen.claudeAntwort') : claudeText[stand]}
      hinweis={probe.ergebnis ?? ''}
      unten={stand === 'fehlt' && <Claudeschritte />}
    >
      {stand === 'abgemeldet' && (
        <button
          className="knopf"
          onClick={() => {
            setWartet(true)
            void window.dashboard.meldeClaudeAn()
          }}
        >
          {wartet ? t('willkommen.nochEinmal') : t('willkommen.anmelden')}
        </button>
      )}
      {da ? (
        <button className="nebenknopf" disabled={probe.laeuft} onClick={() => void probiere()}>
          {probe.laeuft ? t('willkommen.fragtClaude') : t('willkommen.ausprobieren')}
        </button>
      ) : (
        <button className="nebenknopf" disabled={stand === 'prueft'} onClick={pruefe}>
          {t('willkommen.erneutPruefen')}
        </button>
      )}
    </Punkt>
  )
}

/** So kommt Claude Code auf den Mac. Beim Zurückkommen sieht die Karte von selbst nach, ob es da ist. */
function Claudeschritte() {
  const [kopiert, setKopiert] = useState(false)
  const kopiere = (): void =>
    void navigator.clipboard.writeText(INSTALLIEREN).then(() => {
      setKopiert(true)
      setTimeout(() => setKopiert(false), 2000)
    })
  return (
    <div className="claude-schritte">
      <ol>
        <li>
          {t('willkommen.schrittKopieren')}
          <div className="terminalzeile">
            <code>{INSTALLIEREN}</code>
            <button className="nebenknopf" onClick={kopiere}>
              {kopiert ? t('chat.kopiert') : t('chat.kopieren')}
            </button>
          </div>
        </li>
        <li>
          {t('willkommen.schrittTerminal')}
          <button className="nebenknopf" onClick={() => void window.dashboard.oeffneTerminal()}>
            {t('willkommen.terminalOeffnen')}
          </button>
        </li>
        <li>{t('willkommen.schrittZurueck')}</li>
      </ol>
      <button className="mehr" onClick={() => void window.dashboard.oeffneWebseite(anleitung())}>
        {t('willkommen.anleitung')}
      </button>
    </div>
  )
}

function Mitteilungspunkt() {
  const [stand, setStand] = useState<Mitteilungsstand | 'offen'>('offen')
  useEffect(() => {
    void Promise.all([window.dashboard.sindMitteilungenGefragt(), window.dashboard.sindMitteilungenAn()]).then(([gefragt, an]) => setStand(!an ? 'aus' : gefragt ? 'an' : 'offen'))
  }, [])
  return (
    <Punkt
      titel={t('willkommen.mitteilungen')}
      fertig={stand === 'an'}
      text={stand === 'an' ? t('willkommen.mitteilungenAn') : t('willkommen.mitteilungenText')}
      hinweis={stand === 'gesperrt' ? t('mitteilung.gesperrt') : ''}
    >
      {stand === 'gesperrt' && (
        <button className="nebenknopf" onClick={() => void window.dashboard.oeffneMitteilungsrechte()}>
          {t('allgemein.oeffnen')}
        </button>
      )}
      {stand !== 'an' && (
        <button className="nebenknopf" onClick={() => void window.dashboard.setzeMitteilungen(true).then(setStand)}>
          {t('allgemein.erlauben')}
        </button>
      )}
    </Punkt>
  )
}

function Kalenderpunkt() {
  const [status, setStatus] = useState<Kalenderstatus>('offen')
  useEffect(() => {
    const jetzt = Math.floor(Date.now() / 1000)
    void window.dashboard.liesKalender(jetzt, jetzt + 86_400).then((k) => setStatus(k.status), () => undefined)
  }, [])
  return (
    <Punkt
      titel={t('einstellungen.kalender')}
      fertig={status === 'erlaubt'}
      text={status === 'erlaubt' ? t('willkommen.kalenderAn') : t('willkommen.kalenderText')}
      hinweis={status === 'verweigert' ? t('willkommen.kalenderGesperrt') : status === 'fehlt' ? t('willkommen.keinKalender') : ''}
    >
      {status === 'verweigert' && (
        <button className="nebenknopf" onClick={() => void window.dashboard.oeffneKalenderrechte()}>
          {t('allgemein.oeffnen')}
        </button>
      )}
      {status === 'offen' && (
        <button className="nebenknopf" onClick={() => void window.dashboard.verbindeKalender().then(setStatus, () => undefined)}>
          {t('allgemein.erlauben')}
        </button>
      )}
    </Punkt>
  )
}
