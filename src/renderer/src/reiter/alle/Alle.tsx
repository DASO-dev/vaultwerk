import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ohneLinks, type Vaultueberblick } from '../../../../shared/alle'
import { setzeHaken, type Aufgabe } from '../../../../shared/aufgaben'
import { ausIso, isoTag, ohneVorsatz, type Aufgabengruppe } from '../../../../shared/heute'
import { datumsformat, t } from '../../../../shared/sprache'
import { planeTermine } from '../../../../shared/termine'
import { tageBis, vorTagen } from '../../../../shared/zeit'
import { Abhaken } from '../../bausteine/Abhaken'
import { Inline } from '../../bausteine/Inline'
import { Karte } from '../../bausteine/Karte'
import { dokumente } from '../../zustand/dokumente'
import { useJetzt } from '../../zustand/texte'
import type { Reitereigenschaften } from '../verzeichnis'

const tagName = datumsformat({ weekday: 'long', day: '2-digit', month: '2-digit' })
/** So viele Aufgaben zeigt ein Vault zuerst. */
const KURZ = 8

/** Aufgaben, Termine und Projekte aus allen Vaults auf einer Seite */
export function Alle({ vault, zeit, oeffne, zuProjekt, melde }: Reitereigenschaften) {
  const jetzt = useJetzt(zeit)
  const heute = isoTag(jetzt)
  const [vaults, setVaults] = useState<Vaultueberblick[] | null>(null)
  const lies = useCallback((): Promise<void> => window.dashboard.liesAlle(heute).then(setVaults, () => melde(t('alle.fehler'))), [heute, melde])
  useEffect(() => {
    void lies()
    // Die anderen Vaults werden nicht überwacht. Beim Zurückkehren und jede Minute reicht.
    const uhr = setInterval(() => void lies(), 60_000)
    window.addEventListener('focus', lies)
    return () => {
      clearInterval(uhr)
      window.removeEventListener('focus', lies)
    }
  }, [lies])
  // Im offenen Vault gilt eine Änderung sofort.
  useEffect(() => void lies(), [vault.eintraege, lies])

  const { kontext } = vault
  const plan = useMemo(() => planeTermine((vaults ?? []).flatMap((v) => v.termine.map((x) => ({ ...x, quelle: `${x.quelle}, ${v.name}` }))), [], heute), [vaults, heute])
  if (!vaults) return null

  const wechsle = (id: string): void =>
    void window.dashboard.wechsleVault(id).then((e) => e.art === 'fehler' && melde(e.text), () => melde(t('vaultwahl.fehler')))
  const hake = async (v: Vaultueberblick, a: Aufgabe, an: boolean): Promise<boolean> => {
    // Der offene Vault läuft über den Editor, dort könnte dieselbe Notiz gerade offen sein.
    const ok = v.aktiv ? await dokumente.aendere(a.pfad, (text) => setzeHaken(text, a, an)) : await window.dashboard.hakeInVault(v.id, a.pfad, { zeile: a.zeile, kern: a.kern, erledigt: a.erledigt }, an).catch(() => false)
    if (!ok) melde(t('speicher.hakenFehler'))
    // Kurz stehen lassen, damit man sieht, was abgehakt wurde.
    setTimeout(() => void lies(), 900)
    return ok
  }
  const projekte = vaults.flatMap((v) => v.projekte.map((p) => ({ ...p, v }))).sort((a, b) => b.zuletzt.localeCompare(a.zuletzt) || a.name.localeCompare(b.name))
  const name = (tag: string): string => {
    const n = tageBis(jetzt, ausIso(tag))
    return n === 0 ? t('termine.heute') : n === 1 ? t('termine.morgen') : tagName.format(ausIso(tag))
  }

  return (
    <div className="heute startseite">
      <header className="seitenkopf">
        <h1>{t('leiste.alle')}</h1>
        <p className="leise">{t('alle.zahl', { n: vaults.length })}</p>
      </header>
      <div className="spalten">
        <div className="spalte">
          {vaults.map((v) => (
            <Karte
              key={v.id}
              titel={v.name}
              zusatz={
                v.aktiv ? (
                  t('alle.offen')
                ) : (
                  <button className="mehr alle-oeffnen" onClick={() => wechsle(v.id)}>
                    {t('alle.wechseln')}
                  </button>
                )
              }
            >
              {v.fehler && <p className="abweichung">{v.fehler}</p>}
              {v.weitermachen && (
                <p className="weiter-text">
                  <Inline text={ohneLinks(ohneVorsatz(v.weitermachen.text))} kontext={kontext} />
                </p>
              )}
              <Aufgabenliste
                gruppen={v.gruppen}
                setze={(a, an) => hake(v, a, an)}
                zeige={(text) => <Inline text={ohneLinks(text)} kontext={kontext} />}
                {...(v.aktiv ? { oeffne: (pfad: string) => oeffne(pfad, false) } : {})}
              />
              {!v.fehler && !v.gruppen.length && <p className="leise">{t('heute.nichtsOffen')}</p>}
            </Karte>
          ))}
        </div>
        <div className="spalte">
          <Karte titel={t('termine.titel')} zusatz={t('termine.zeitraum')}>
            {plan.tage.map(({ tag, termine }) => (
              <div className="gruppe termintag" key={tag}>
                <h3>{name(tag)}</h3>
                <ul>
                  {termine.map((x, i) => (
                    <li key={i}>
                      <span className="uhrzeit">{x.von && x.tag === tag ? (x.bis ? t('zeit.spanne', { von: x.von, bis: x.bis }) : x.von) : t('termine.ganztaegig')}</span>
                      <span>
                        <Inline text={ohneLinks(x.titel)} kontext={kontext} /> <span className="leise">{x.quelle}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {!plan.tage.length && <p className="leise">{t('termine.nichts')}</p>}
          </Karte>
          <Karte titel={t('heute.projekte')} zusatz={t('heute.projekteAktiv', { n: projekte.length })}>
            <ul className="projektstaende">
              {projekte.map((p) => (
                <li key={`${p.v.id} ${p.pfad}`}>
                  <div>
                    {p.v.aktiv ? (
                      <button className="projektlink" onClick={() => zuProjekt(p.pfad)}>
                        {p.name}
                      </button>
                    ) : (
                      <strong>{p.name}</strong>
                    )}{' '}
                    <span className="leise">{p.v.name}</span>
                    <p className="projektschritt leise">{p.schritt ? <Inline text={ohneLinks(p.schritt)} kontext={kontext} /> : t('heute.keinSchritt')}</p>
                  </div>
                  <div className="projektzahl">
                    <span>{p.stand}</span>
                    {p.zuletzt && <span className="leise">{vorTagen(ausIso(p.zuletzt), jetzt)}</span>}
                  </div>
                </li>
              ))}
            </ul>
            {!projekte.length && <p className="leise">{t('heute.keinProjekt')}</p>}
          </Karte>
        </div>
      </div>
    </div>
  )
}

interface Listeneigenschaften {
  gruppen: Aufgabengruppe[]
  setze: (a: Aufgabe, an: boolean) => Promise<boolean>
  zeige: (text: string) => ReactNode
  /** Nur im offenen Vault, die anderen Notizen gibt es hier nicht */
  oeffne?: (pfad: string) => void
}

function Aufgabenliste({ gruppen, setze, zeige, oeffne }: Listeneigenschaften) {
  const [alle, setAlle] = useState(false)
  const zahl = gruppen.reduce((n, g) => n + g.aufgaben.length, 0)
  let platz = alle || zahl <= KURZ + 2 ? Infinity : KURZ
  return (
    <>
      {gruppen.map((g) => {
        const teil = g.aufgaben.slice(0, platz)
        platz -= teil.length
        return (
          teil.length > 0 && (
            <div className="gruppe" key={g.pfad}>
              <h3>{oeffne ? <button className="quelle" onClick={() => oeffne(g.pfad)}>{g.name}</button> : g.name}</h3>
              {teil.map((a) => (
                <Abhaken key={`${a.zeile} ${a.kern}`} erledigt={a.erledigt} setze={(an) => setze(a, an)}>
                  {zeige(a.text)}
                </Abhaken>
              ))}
            </div>
          )
        )
      })}
      {!alle && zahl > KURZ + 2 && (
        <button className="mehr" onClick={() => setAlle(true)}>
          {t('heute.weitere', { n: zahl - KURZ })}
        </button>
      )}
    </>
  )
}
