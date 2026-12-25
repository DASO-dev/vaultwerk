import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { anzeigename, ordnerVon } from '../../../../shared/pfad'
import { KeinVault } from '../../bausteine/KeinVault'
import { Ordnerbaum } from '../../bausteine/Ordnerbaum'
import { Symbol } from '../../bausteine/Symbol'
import { aktiverTab, ortVon, type Ort, type TabAktion, type TabZustand } from '../../zustand/tabs'
import type { BeiLink } from '../../zustand/links'
import type { Vault } from '../../zustand/vault'
import { Datei } from './Datei'
import { t } from '../../../../shared/sprache'

/** Offene Notizen und Ordner. Liegt außerhalb, damit nach einem Wechsel des Reiters alles noch da ist. */
export interface NotizenZustand {
  /** Im Verlauf oder zum Reiter, von dem die Notiz geöffnet wurde. null, wenn es kein Zurück gibt */
  zurueck: (() => void) | null
  tabs: TabZustand
  sende: Dispatch<TabAktion>
  offen: ReadonlySet<string>
  setOffen: Dispatch<SetStateAction<ReadonlySet<string>>>
  baumOffen: boolean
  setBaumOffen: Dispatch<SetStateAction<boolean>>
  /** Öffnet das Fenster für eine neue Notiz */
  neueNotiz: () => void
}

export function Notizen({ vault, zurueck, tabs, sende, beiLink, offen, setOffen, baumOffen, setBaumOffen, neueNotiz }: { vault: Vault; beiLink: BeiLink } & NotizenZustand) {
  const leiste = useRef<HTMLDivElement>(null)
  const tab = aktiverTab(tabs)
  const ort = tab && ortVon(tab)
  const pfad = ort?.pfad

  // Die geöffnete Datei im Baum sichtbar machen.
  useEffect(() => {
    if (!pfad) return
    setOffen((alt) => {
      const neu = new Set(alt)
      for (let o = ordnerVon(pfad); o; o = ordnerVon(o)) neu.add(o)
      return neu.size === alt.size ? alt : neu
    })
    // Erst wenn die Ordner aufgeklappt sind
    const uhr = setTimeout(() => leiste.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }))
    return () => clearTimeout(uhr)
  }, [pfad, setOffen, baumOffen])

  const oeffne = (ziel: Ort, neuerTab: boolean): void => sende({ art: 'oeffne', ort: ziel, neuerTab })

  const schalte = (ordner: string): void =>
    setOffen((alt) => {
      const neu = new Set(alt)
      if (!neu.delete(ordner)) neu.add(ordner)
      return neu
    })

  if (vault.fehler) return <KeinVault vault={vault} />

  return (
    <div className="notizen" data-ohne-baum={!baumOffen || undefined}>
      {baumOffen && (
        <div className="baumleiste" ref={leiste}>
          <div className="listenkopf">
            <button className="neuknopf" onClick={neueNotiz}>
              <Symbol name="plus" />
              {t('neueNotiz.titel')}
            </button>
          </div>
          <Ordnerbaum
            knoten={vault.baum}
            aktiv={pfad}
            offen={offen}
            schalte={schalte}
            oeffne={(p, neuerTab) => oeffne({ pfad: p, abschnitt: '' }, neuerTab)}
          />
        </div>
      )}

      <div className="schreibtisch">
        <div className="tableiste">
          <button
            className="symbolknopf"
            aria-expanded={baumOffen}
            aria-label={t('notizen.ordner')}
            title={baumOffen ? t('notizen.einklappen') : t('notizen.ausklappen')}
            onClick={() => setBaumOffen(!baumOffen)}
          >
            <Symbol name="spalte" />
          </button>
          <button
            className="symbolknopf"
            aria-label={t('allgemein.zurueck')}
            title={t('notizen.zurueckTaste')}
            disabled={!zurueck}
            onClick={() => zurueck?.()}
          >
            <Symbol name="links" />
          </button>
          <button
            className="symbolknopf"
            aria-label={t('menue.vor')}
            title={t('notizen.vorTaste')}
            disabled={!tab || tab.stelle === tab.verlauf.length - 1}
            onClick={() => sende({ art: 'vor' })}
          >
            <Symbol name="rechts" />
          </button>
          <div className="tabs">
            {tabs.tabs.map((x) => {
              const name = anzeigename(ortVon(x).pfad)
              return (
                <div className="tab" key={x.id} data-aktiv={x.id === tabs.aktiv || undefined}>
                  <button
                    aria-current={x.id === tabs.aktiv ? 'page' : undefined}
                    title={name}
                    onClick={() => sende({ art: 'waehle', id: x.id })}
                  >
                    {name}
                  </button>
                  <button
                    className="tab-zu"
                    aria-label={t('notizen.schliessen', { name })}
                    onClick={() => sende({ art: 'schliesse', id: x.id })}
                  >
                    <Symbol name="kreuz" groesse={13} />
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        {ort && tab ? (
          <Datei key={`${tab.id}:${ort.pfad}`} ort={ort} vault={vault} beiLink={beiLink} oeffne={(ziel) => oeffne(ziel, false)} />
        ) : (
          <div className="platzhalter">
            <Symbol name="notizen" groesse={44} />
            <p className="leise">{vault.laedt ? t('allgemein.liestVault') : !vault.eintraege.some((e) => e.art === 'notiz') ? t('notizen.nochKeine') : baumOffen ? t('notizen.auswaehlen') : t('notizen.keine')}</p>
          </div>
        )}
      </div>
    </div>
  )
}
