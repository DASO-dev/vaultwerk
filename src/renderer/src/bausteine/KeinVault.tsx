import { useEffect, useState } from 'react'
import { KEIN_ZUGRIFF } from '../../../shared/schnittstelle'
import type { Vault } from '../zustand/vault'
import { t } from '../../../shared/sprache'

/** Ganze Seite, wenn sich der Vault nicht lesen lässt */
export function KeinVault({ vault }: { vault: Vault }) {
  const gesperrt = vault.fehler.includes(KEIN_ZUGRIFF)
  return (
    <div className="platzhalter">
      <h1>{gesperrt ? t('keinVault.gesperrt') : t('keinVault.fehlt')}</h1>
      <p className="leise">
        {gesperrt
          ? t('keinVault.gesperrtText')
          : t('keinVault.fehltText')}
      </p>
      <div className="schnellstart">
        {gesperrt && (
          <button className="knopf" onClick={() => void window.dashboard.oeffneOrdnerrechte()}>
            {t('keinVault.systemeinstellungen')}
          </button>
        )}
        <button className="nebenknopf" onClick={vault.nochmal}>
          {t('keinVault.nochmal')}
        </button>
      </div>
    </div>
  )
}

/** Dauert das Lesen ungewöhnlich lange, wartet meist macOS auf eine Antwort. */
export function Zugriffshinweis({ vault }: { vault: Vault }) {
  const [lange, setLange] = useState(false)
  const { laedt } = vault
  useEffect(() => {
    if (!laedt) return setLange(false)
    const uhr = setTimeout(() => setLange(true), 1500)
    return () => clearTimeout(uhr)
  }, [laedt])
  return lange ? (
    <p className="hinweis" role="status">
      {t('keinVault.fragtVielleicht')}
    </p>
  ) : null
}
