import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { aufbau } from '../../../shared/aufbau'
import { isoTag } from '../../../shared/heute'
import { legeSchnellnotizAn } from '../../../shared/schnellnotiz'
import { t } from '../../../shared/sprache'

const ENTWURF = 'schnellnotiz'

/** Kleines Eingabefeld, das über anderen Programmen erscheint */
export function Schnellnotiz() {
  const [text, setText] = useState(() => localStorage.getItem(ENTWURF) ?? '')
  const [hinweis, setHinweis] = useState('')
  const feld = useRef<HTMLTextAreaElement>(null)
  const laeuft = useRef(false)
  const uhr = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    const beiFokus = (): void => {
      setHinweis('')
      feld.current?.focus()
    }
    window.addEventListener('focus', beiFokus)
    return () => window.removeEventListener('focus', beiFokus)
  }, [])

  const aendere = (neu: string): void => {
    // Wer schon weiterschreibt, behält das Fenster.
    clearTimeout(uhr.current)
    setText(neu)
    setHinweis('')
    localStorage.setItem(ENTWURF, neu)
  }

  const sichere = async (): Promise<void> => {
    if (laeuft.current || !text.trim()) return
    laeuft.current = true
    try {
      const jetzt = new Date()
      const pfad = await legeSchnellnotizAn(window.dashboard.speichereNotiz, text, jetzt, isoTag(jetzt))
      // Beim Speichern weitergetippt? Dann bleibt der Text stehen.
      if (feld.current?.value === text) aendere('')
      setHinweis(t('schnellnotiz.gespeichert', { name: pfad.slice(pfad.indexOf('/') + 1, -3) }))
      // Kurz zeigen, dass es geklappt hat
      uhr.current = setTimeout(() => void window.dashboard.schliessePanel(), 900)
    } catch {
      setHinweis(
        aufbau().inbox
          ? t('schnellnotiz.fehler', { ordner: aufbau().inbox })
          : t('schnellnotiz.keinOrdner')
      )
    } finally {
      laeuft.current = false
    }
  }

  const beiTaste = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      void window.dashboard.schliessePanel()
    } else if (e.key === 'Enter' && e.metaKey) {
      e.preventDefault()
      void sichere()
    }
  }

  return (
    <main className="panel schnell" onKeyDown={beiTaste}>
      <h1>{t('schnellnotiz.titel')}</h1>
      <textarea
        ref={feld}
        aria-label={t('schnellnotiz.titel')}
        placeholder={t('schnellnotiz.platzhalter')}
        autoFocus
        value={text}
        onChange={(e) => aendere(e.target.value)}
      />
      <footer>
        <p className="leise" role="status">
          {hinweis || t('schnellnotiz.tasten')}
        </p>
        <button className="knopf" disabled={!text.trim()} onClick={() => void sichere()}>
          {t('menue.sichern')} <kbd>⌘↩</kbd>
        </button>
      </footer>
    </main>
  )
}
