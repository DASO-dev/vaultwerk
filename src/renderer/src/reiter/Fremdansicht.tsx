import { useEffect, useRef, useState } from 'react'
import { findePlugin } from '../../../shared/plugins'
import { t } from '../../../shared/sprache'
import { useAussehen } from '../zustand/theme'
import type { Reiteransicht } from './verzeichnis'

/** Namen für Plugins und die Variablen der App dahinter. Beschrieben in docs/plugins.md */
const FARBEN = {
  '--vw-accent': '--akzent',
  '--vw-on-accent': '--auf-akzent',
  '--vw-text': '--text',
  '--vw-text-muted': '--text-leise',
  '--vw-card': '--blatt',
  '--vw-line': '--linie',
  '--vw-hover': '--hebung',
  '--vw-good': '--sicher',
  '--vw-warning': '--mittel',
  '--vw-bad': '--unsicher',
  '--vw-radius': '--radius',
  '--vw-font': '--schrift'
}

function farbregeln(): string {
  const stil = getComputedStyle(document.documentElement)
  return `:root{${Object.entries(FARBEN)
    .map(([aussen, innen]) => `${aussen}:${stil.getPropertyValue(innen).trim()}`)
    .join(';')}}`
}

/** Fläche für ein installiertes Plugin. Es läuft in einem eigenen Prozess, siehe src/main/pluginraum.ts. */
function Fremdplugin({ id }: { id: string }) {
  const flaeche = useRef<HTMLWebViewElement>(null)
  const [bereit, setBereit] = useState(false)
  const [abgestuerzt, setAbgestuerzt] = useState(false)
  const [versuch, setVersuch] = useState(0)
  const { theme } = useAussehen()

  useEffect(() => {
    const ansicht = flaeche.current as (HTMLWebViewElement & Electron.WebviewTag) | null
    if (!ansicht) return
    const faerbe = (): void => void ansicht.insertCSS(farbregeln()).then(() => setBereit(true), () => setBereit(true))
    const weg = (): void => setAbgestuerzt(true)
    ansicht.addEventListener('dom-ready', faerbe)
    ansicht.addEventListener('render-process-gone', weg)
    return () => {
      ansicht.removeEventListener('dom-ready', faerbe)
      ansicht.removeEventListener('render-process-gone', weg)
    }
  }, [versuch])

  // Ein anderes Theme gilt sofort auch im Plugin.
  useEffect(() => {
    if (bereit) void (flaeche.current as (HTMLWebViewElement & Electron.WebviewTag) | null)?.insertCSS(farbregeln()).catch(() => undefined)
  }, [theme, bereit])

  if (abgestuerzt) {
    return (
      <div className="platzhalter">
        <p className="leise">{t('fremd.abgestuerzt')}</p>
        <button
          className="nebenknopf"
          onClick={() => {
            setAbgestuerzt(false)
            setBereit(false)
            setVersuch((n) => n + 1)
          }}
        >
          {t('fremd.neuStarten')}
        </button>
      </div>
    )
  }
  return <webview key={versuch} ref={flaeche} className="fremdplugin" data-bereit={bereit || undefined} src={`plugin://${id}/`} partition={`plugin-${id}`} aria-label={findePlugin(id)?.name() ?? id} />
}

export const fremdansicht = (id: string): Reiteransicht => ({ Ansicht: () => <Fremdplugin id={id} />, voll: true })
