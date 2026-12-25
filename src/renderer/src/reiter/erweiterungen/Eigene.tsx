import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { baueSkill, gehtAlsSkillname, type Skillinhalt } from '../../../../shared/skills'
import { t } from '../../../../shared/sprache'
import type { Linkfund } from '../../../../shared/vonlink'
import { kennungAus } from '../../../../shared/vorlagen'

/** Antwort auf einen Link: etwas gefunden, mehrere zur Auswahl oder ein Satz, warum es nicht geht */
export interface Linkantwort {
  gefunden: boolean
  funde: Linkfund[]
  fehler: string
}

interface Eigenschaften {
  titel: string
  /** Erster Weg. Der Inhalt hängt davon ab, ob es um Skills oder Plugins geht. */
  selbst: { titel: string; text: string; inhalt: ReactNode }
  linkText: string
  linkBeispiel: string
  /** pfad ist null, solange niemand aus mehreren gewählt hat */
  ausLink: (link: string, pfad: string | null) => Promise<Linkantwort>
  ordnerText: string
  ausOrdner: () => void
  schliesse: () => void
}

/** Drei Wege zu etwas Eigenem: selbst machen, über einen Link, aus einem Ordner */
export function Eigene({ titel, selbst, linkText, linkBeispiel, ausLink, ordnerText, ausOrdner, schliesse }: Eigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [weg, setWeg] = useState<'' | 'selbst' | 'link'>('')
  useEffect(() => dialog.current?.showModal(), [])
  return (
    <dialog ref={dialog} className="auswahl eigene" onClose={schliesse} aria-labelledby={id}>
      <h2 id={id}>{weg === 'selbst' ? selbst.titel : weg === 'link' ? t('eigene.link') : titel}</h2>
      {!weg && (
        <ul className="eigene-wege">
          <li>
            <button className="karte" onClick={() => setWeg('selbst')}>
              <strong>{selbst.titel}</strong>
              <span className="leise">{selbst.text}</span>
            </button>
          </li>
          <li>
            <button className="karte" onClick={() => setWeg('link')}>
              <strong>{t('eigene.link')}</strong>
              <span className="leise">{linkText}</span>
            </button>
          </li>
          <li>
            <button className="karte" onClick={ausOrdner}>
              <strong>{t('eigene.ordner')}</strong>
              <span className="leise">{ordnerText}</span>
            </button>
          </li>
        </ul>
      )}
      {weg === 'selbst' && selbst.inhalt}
      {weg === 'link' && <Link beispiel={linkBeispiel} ausLink={ausLink} />}
      <div className="eigene-ende">
        {weg && (
          <button className="nebenknopf" onClick={() => setWeg('')}>
            {t('allgemein.zurueck')}
          </button>
        )}
        <span />
        <button className="nebenknopf" onClick={() => dialog.current?.close()}>
          {t('allgemein.abbrechen')}
        </button>
      </div>
    </dialog>
  )
}

function Link({ beispiel, ausLink }: { beispiel: string; ausLink: Eigenschaften['ausLink'] }) {
  const id = useId()
  const [link, setLink] = useState('')
  const [funde, setFunde] = useState<Linkfund[]>([])
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const suche = async (pfad: string | null): Promise<void> => {
    if (!link.trim() || laeuft) return
    setLaeuft(true)
    setFehler('')
    const e = await ausLink(link, pfad).catch((): Linkantwort => ({ gefunden: false, funde: [], fehler: t('link.netz') }))
    // Gefunden heißt: Das Fenster mit der Vorschau löst dieses hier ab.
    if (e.gefunden) return
    setLaeuft(false)
    setFehler(e.fehler)
    if (e.funde.length) setFunde(e.funde)
  }
  return (
    <form
      className="fragen"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        setFunde([])
        void suche(null)
      }}
    >
      <div>
        <label htmlFor={id}>{t('link.adresse')}</label>
        <input id={id} autoFocus autoComplete="off" spellCheck={false} placeholder={beispiel} value={link} onChange={(e) => setLink(e.target.value)} />
        <p className="leise">{t('link.hilfe')}</p>
      </div>
      {fehler && (
        <p className="abweichung" role="alert">
          {fehler}
        </p>
      )}
      {funde.length > 0 && (
        <div>
          <p>{t('link.mehrere', { n: funde.length })}</p>
          <ul className="linkfunde">
            {funde.map((f) => (
              <li key={f.pfad}>
                <button type="button" disabled={laeuft} title={f.pfad} onClick={() => void suche(f.pfad)}>
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button className="knopf" type="submit" disabled={laeuft || !link.trim()}>
        {laeuft ? t('link.sucht') : t('link.ansehen')}
      </button>
    </form>
  )
}

/** Ein Skill aus drei Fragen. Danach kommt dieselbe Vorschau wie bei allen anderen. */
export function Skillschreiben({ fertig }: { fertig: (inhalt: Skillinhalt) => void }) {
  const id = useId()
  const [name, setName] = useState('')
  const [wann, setWann] = useState('')
  const [was, setWas] = useState('')
  const [fehler, setFehler] = useState('')
  const kennung = kennungAus(name).slice(0, 64).replace(/-+$/, '')
  const weiter = (e: FormEvent): void => {
    e.preventDefault()
    if (!gehtAlsSkillname(kennung)) return setFehler(t(name.trim() ? 'eigene.nameGehtNicht' : 'eigene.nameFehlt'))
    if (!wann.trim() || !was.trim()) return setFehler(t('eigene.angabenFehlen'))
    fertig(baueSkill(kennung, name, wann, was))
  }
  return (
    <form className="fragen" noValidate onSubmit={weiter}>
      <div>
        <label htmlFor={`${id}-name`}>{t('eigene.skillName')}</label>
        <input id={`${id}-name`} autoFocus autoComplete="off" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
        <p className="leise">{kennung && kennung !== name ? t('eigene.heisstDann', { name: kennung }) : t('eigene.skillNameBeispiel')}</p>
      </div>
      <div>
        <label htmlFor={`${id}-wann`}>{t('eigene.skillWann')}</label>
        <textarea id={`${id}-wann`} rows={2} maxLength={1000} value={wann} onChange={(e) => setWann(e.target.value)} />
        <p className="leise">{t('eigene.skillWannBeispiel')}</p>
      </div>
      <div>
        <label htmlFor={`${id}-was`}>{t('eigene.skillWas')}</label>
        <textarea id={`${id}-was`} rows={6} value={was} onChange={(e) => setWas(e.target.value)} />
        <p className="leise">{t('eigene.skillWasBeispiel')}</p>
      </div>
      {fehler && (
        <p className="abweichung" role="alert">
          {fehler}
        </p>
      )}
      <button className="knopf" type="submit">
        {t('allgemein.weiter')}
      </button>
    </form>
  )
}
