import { useEffect, useMemo, useRef, useState } from 'react'
import { ausIso } from '../../../shared/heute'
import { anzeigename, normal, ordnerVon } from '../../../shared/pfad'
import { nachNotiz, type Sicherung } from '../../../shared/sicherungen'
import type { Vault } from '../zustand/vault'
import { datumsformat, t } from '../../../shared/sprache'

const tagName = datumsformat({ weekday: 'short', day: '2-digit', month: '2-digit' })

/** Alle Notizen mit früheren Ständen, auch gelöschte und umbenannte */
export function Sicherungsliste({ vault, waehle, schliesse }: { vault: Vault; waehle: (pfad: string) => void; schliesse: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [alle, setAlle] = useState<Sicherung[] | null>(null)
  const [fehler, setFehler] = useState(false)
  const [suche, setSuche] = useState('')
  useEffect(() => {
    dialog.current?.showModal()
    window.dashboard.listeSicherungen().then(setAlle, () => setFehler(true))
  }, [])

  const da = useMemo(() => new Set(vault.eintraege.map((e) => e.pfad.normalize('NFC'))), [vault.eintraege])
  const notizen = useMemo(() => nachNotiz(alle ?? []), [alle])
  const gezeigt = notizen.filter((n) => normal(n.pfad).includes(normal(suche.trim())))
  return (
    <dialog ref={dialog} className="auswahl sicherungsliste" onClose={schliesse} aria-labelledby="sicherungen-titel">
      <h2 id="sicherungen-titel">{t('sicherungen.titel')}</h2>
      <p className="leise">{t('sicherungen.text')}</p>
      {notizen.length > 6 && <input type="search" value={suche} placeholder={t('sicherungen.suchen')} aria-label={t('sicherungen.suchen')} onChange={(e) => setSuche(e.target.value)} />}
      {fehler && <p role="alert">{t('sicherungen.fehler')}</p>}
      {alle && !gezeigt.length && <p className="sicherungen-leer">{notizen.length ? t('sicherungen.nichts') : t('sicherungen.leer')}</p>}
      <div className="sicherungen">
        {gezeigt.map((n) => (
          <button key={n.pfad} className="auswahl-ziel" onClick={() => waehle(n.pfad)}>
            <strong>{anzeigename(n.pfad)}</strong>
            <span className="leise">
              {[ordnerVon(n.pfad) || t('allgemein.hauptordner'), tagName.format(ausIso(n.tag)), t('staende.anzahl', { n: n.anzahl })].join(', ')}
            </span>
            {!vault.laedt && !da.has(n.pfad.normalize('NFC')) && <span className="sicherung-weg">{t('sicherungen.weg')}</span>}
          </button>
        ))}
      </div>
      <button className="nebenknopf" onClick={() => dialog.current?.close()}>
        {t('allgemein.fertig')}
      </button>
    </dialog>
  )
}
