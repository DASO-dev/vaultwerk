import { useEffect, useId, useRef, useState } from 'react'
import type { Vaulteintrag, Vaultergebnis } from '../../../shared/schnittstelle'
import { t } from '../../../shared/sprache'
import { Symbol } from './Symbol'

/** Name des offenen Vaults oben links. Ein Klick zeigt die anderen. */
export function Vaultwahl({ melde }: { melde: (hinweis: string) => void }) {
  const [vaults, setVaults] = useState<Vaulteintrag[]>([])
  const [wechselt, setWechselt] = useState(false)
  const liste = useRef<HTMLDivElement>(null)
  const id = useId()
  const lade = (): void => void window.dashboard.listeVaults().then(setVaults)
  useEffect(lade, [])
  const aktiv = vaults.find((v) => v.aktiv)

  const tu = async (ruf: () => Promise<Vaultergebnis>): Promise<void> => {
    liste.current?.hidePopover()
    const e = await ruf().catch((): Vaultergebnis => ({ art: 'fehler', text: t('vaultwahl.fehler') }))
    if (e.art === 'fehler') melde(e.text)
    setWechselt(e.art === 'wechselt')
    // Wird das Beenden abgebrochen, geht es hier normal weiter.
    if (e.art === 'wechselt') setTimeout(() => setWechselt(false), 8000)
    lade()
  }

  const gefunden = vaults.filter((v) => v.neu)
  const zeile = (v: Vaulteintrag) => (
    <li key={v.id}>
      <button
        className="vaulteintrag"
        aria-current={v.aktiv || undefined}
        disabled={!v.gefunden}
        onClick={() => (v.aktiv ? liste.current?.hidePopover() : void tu(() => window.dashboard.wechsleVault(v.id)))}
      >
        <span className="vaulthaken">{v.aktiv && <Symbol name="haken" groesse={14} />}</span>
        <span>
          {v.name}
          <small className="leise">{v.gefunden ? v.ort : t('vaultwahl.ordnerFehlt')}</small>
        </span>
      </button>
      {!v.aktiv && !v.neu && (
        <button
          className="symbolknopf"
          aria-label={t('vaultwahl.entfernen', { name: v.name })}
          title={t('vaultwahl.entfernenHinweis')}
          onClick={() => void window.dashboard.entferneVault(v.id).then((neu) => {
            setVaults(neu)
            window.dispatchEvent(new Event('vaults'))
          })}
        >
          <Symbol name="kreuz" groesse={13} />
        </button>
      )}
    </li>
  )

  return (
    <div className="vaultwahl">
      <button className="vault" popoverTarget={id} disabled={wechselt} title={t('vaultwahl.wechseln')} onClick={lade}>
        <Symbol name="tresor" />
        <span>{wechselt ? t('vaultwahl.wechselt') : (aktiv?.name ?? '')}</span>
        <span className="vaultpfeil">
          <Symbol name="rechts" groesse={13} />
        </span>
      </button>
      <div ref={liste} id={id} popover="auto" className="vaultliste">
        <ul>{vaults.filter((v) => !v.neu).map(zeile)}</ul>
        {gefunden.length > 0 && (
          <>
            <h3 className="leise">{t('vaultwahl.gefunden')}</h3>
            <ul>{gefunden.map(zeile)}</ul>
          </>
        )}
        <button className="vaulteintrag" onClick={() => void tu(window.dashboard.fuegeVaultHinzu)}>
          <span className="vaulthaken">
            <Symbol name="plus" groesse={14} />
          </span>
          {t('vaultwahl.andererOrdner')}
        </button>
      </div>
    </div>
  )
}
