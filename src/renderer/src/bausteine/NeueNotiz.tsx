import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { aufbau, istTagebuch, tagesdatum } from '../../../shared/aufbau'
import { dateiname, ordnerVon } from '../../../shared/pfad'
import { t } from '../../../shared/sprache'
import { pruefeName } from '../../../shared/vorlagen'
import type { Vault } from '../zustand/vault'

interface Eigenschaften {
  vault: Vault
  /** Geöffnete Notiz. Die neue kommt in denselben Ordner, sonst in die Inbox. */
  neben: string
  /** Ziel eines Links, den es noch nicht gibt, auch mit Ordner davor */
  vorschlag?: string
  fertig: (pfad: string) => void
  schliesse: () => void
}

/** Neue, leere Notiz mit Namen und Ordner. Vorhandenes wird nie überschrieben. */
export function NeueNotiz({ vault, neben, vorschlag = '', fertig, schliesse }: Eigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const ordner = useMemo(
    () => vault.eintraege.filter((e) => e.art === 'ordner').map((e) => e.pfad).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })),
    [vault.eintraege]
  )
  const [name, setName] = useState(() => dateiname(vorschlag).replace(/\.md$/i, ''))
  const [ziel, setZiel] = useState(() => {
    if (ordnerVon(vorschlag) && vault.nachPfad.has(ordnerVon(vorschlag))) return ordnerVon(vorschlag)
    // Neben einer Tagesnotiz oder im Tagebuch wäre eine freie Notiz falsch.
    const hier = neben && !tagesdatum(neben) && !istTagebuch(neben) ? ordnerVon(neben) : aufbau().inbox
    return vault.nachPfad.has(hier) ? hier : ''
  })
  const [hinweis, setHinweis] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  useEffect(() => dialog.current?.showModal(), [])

  const legeAn = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const sauber = name.replace(/\.md$/i, '').replace(/\s+/g, ' ').trim().normalize('NFC')
    const fehler = pruefeName(sauber)
    if (fehler) return setHinweis(fehler)
    const pfad = ziel ? `${ziel}/${sauber}.md` : `${sauber}.md`
    setLaeuft(true)
    const art = await window.dashboard.speichereNotiz(pfad, `# ${sauber}\n\n`, null).then((r) => r.art, () => 'fehler' as const)
    setLaeuft(false)
    if (art !== 'gespeichert') return setHinweis(t(art === 'konflikt' ? 'neueNotiz.gibtEsSchon' : 'heute.anlegenFehler'))
    dialog.current?.close()
    fertig(pfad)
  }

  return (
    <dialog ref={dialog} className="auswahl neue-notiz" onClose={schliesse} aria-labelledby={`${id}-titel`}>
      <form className="fragen" noValidate onSubmit={(e) => void legeAn(e)}>
        <h2 id={`${id}-titel`}>{t('neueNotiz.titel')}</h2>
        <div>
          <label htmlFor={`${id}-name`}>{t('neueNotiz.name')}</label>
          <input
            id={`${id}-name`}
            autoFocus
            autoComplete="off"
            maxLength={80}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setHinweis('')
            }}
          />
        </div>
        <div>
          <label htmlFor={`${id}-ordner`}>{t('neueNotiz.ordner')}</label>
          <select
            id={`${id}-ordner`}
            value={ziel}
            onChange={(e) => {
              setZiel(e.target.value)
              setHinweis('')
            }}
          >
            <option value="">{t('allgemein.hauptordner')}</option>
            {ordner.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        {hinweis && (
          <p className="abweichung" role="alert">
            {hinweis}
          </p>
        )}
        <div className="neue-notiz-ende">
          <button className="nebenknopf" type="button" onClick={() => dialog.current?.close()}>
            {t('allgemein.abbrechen')}
          </button>
          <button className="knopf" type="submit" disabled={laeuft}>
            {t('neueNotiz.anlegen')}
          </button>
        </div>
      </form>
    </dialog>
  )
}
