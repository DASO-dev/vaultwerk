import { useEffect, useMemo, useState } from 'react'
import { rueckverweise } from '../../../../shared/links'
import { anzeigename } from '../../../../shared/pfad'
import { t } from '../../../../shared/sprache'
import { lesbar } from '../../../../shared/suche'
import { useTexte } from '../../zustand/texte'
import type { Vault } from '../../zustand/vault'

const ZUERST = 6
const alle = (): boolean => true
const keine = (): boolean => false

/** Kleine Liste unter der Notiz: Wo wird sie erwähnt? */
export function Rueckverweise({ pfad, vault, zeige }: { pfad: string; vault: Vault; zeige: (pfad: string) => void }) {
  // Erst die Notiz, dann der Rest des Vaults.
  const [bereit, setBereit] = useState(false)
  const [ganz, setGanz] = useState(false)
  useEffect(() => {
    const uhr = setTimeout(() => setBereit(true), 500)
    return () => clearTimeout(uhr)
  }, [])
  const texte = useTexte(vault, bereit ? alle : keine)
  const { aufloesen } = vault.kontext
  const liste = useMemo(() => (texte?.size ? rueckverweise(pfad, texte, aufloesen) : []), [pfad, texte, aufloesen])
  if (!liste.length) return null
  return (
    <section className="rueckverweise">
      <h2>{t('gehirn.erwaehntIn')}</h2>
      <ul>
        {(ganz ? liste : liste.slice(0, ZUERST)).map((r) => (
          <li key={r.pfad}>
            <button onClick={() => zeige(r.pfad)}>
              <strong>{anzeigename(r.pfad)}</strong>
              <span className="leise">{lesbar(r.zeile).slice(0, 160)}</span>
            </button>
          </li>
        ))}
      </ul>
      {!ganz && liste.length > ZUERST && (
        <button className="mehr" onClick={() => setGanz(true)}>
          {t('heute.weitere', { n: liste.length - ZUERST })}
        </button>
      )}
    </section>
  )
}
