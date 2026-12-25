import { useCallback, useEffect, useMemo, useState } from 'react'
import { merkeTagesmuster } from '../../../shared/aufbau'
import { baueAufloeser } from '../../../shared/links'
import { setzeTagesangaben } from '../../../shared/tagesformat'
import type { Eintrag } from '../../../shared/schnittstelle'
import type { NotizKontext } from '../notiz/kontext'
import { baueBaum, type Knoten } from './baum'

export interface Vault {
  name: string
  laedt: boolean
  fehler: string
  /** Nach einem Fehler noch einmal laden */
  nochmal: () => void
  eintraege: Eintrag[]
  nachPfad: Map<string, Eintrag>
  baum: Knoten[]
  kontext: NotizKontext
}

export function useVault(): Vault {
  const [eintraege, setEintraege] = useState<Eintrag[] | null>(null)
  const [fehler, setFehler] = useState('')
  const [name, setName] = useState('')

  const lade = useCallback((): void => {
    window.dashboard
      .ladeVault()
      .then((v) => {
        setzeTagesangaben(v.tagesangaben)
        setName(v.name)
        setEintraege(v.eintraege)
        setFehler('')
      })
      .catch((e: Error) => setFehler(e.message))
  }, [])

  // Wer aus den Systemeinstellungen zurückkommt, soll nichts mehr klicken müssen.
  useEffect(() => {
    if (!fehler) return
    window.addEventListener('focus', lade)
    return () => window.removeEventListener('focus', lade)
  }, [fehler, lade])

  useEffect(() => {
    // Erst anmelden, dann laden, damit keine Änderung dazwischen verloren geht.
    const abmelden = window.dashboard.beiVaultAenderung((a) => setEintraege(a.eintraege))
    lade()
    return abmelden
  }, [lade])

  const liste = useMemo(() => eintraege ?? [], [eintraege])
  // Nach jedem Speichern kommt eine neue Liste. Links und Bilder ändern sich dabei fast nie,
  // deshalb bleibt der Kontext gleich und die Notiz wird nicht unnötig neu gezeichnet.
  const kennung = useMemo(
    () => liste.map((e) => (e.art === 'bild' ? `${e.pfad}\n${e.geaendert}` : e.pfad)).join('\n'),
    [liste]
  )
  const kontext = useMemo((): NotizKontext => {
    const zeiten = new Map(liste.map((e) => [e.pfad, e.geaendert]))
    merkeTagesmuster(liste.filter((e) => e.art === 'notiz').map((e) => e.pfad))
    const dateien = liste.filter((e) => e.art !== 'ordner').map((e) => e.pfad)
    return { aufloesen: baueAufloeser(liste), stand: (pfad) => zeiten.get(pfad) ?? 0, dateien: () => dateien }
    // liste gehört absichtlich nicht dazu, siehe oben.
  }, [kennung])

  return useMemo(
    () => ({
      name,
      laedt: !eintraege && !fehler,
      fehler,
      nochmal: lade,
      eintraege: liste,
      nachPfad: new Map(liste.map((e) => [e.pfad, e])),
      baum: baueBaum(liste),
      kontext
    }),
    [name, eintraege, fehler, lade, liste, kontext]
  )
}
