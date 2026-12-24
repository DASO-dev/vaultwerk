import { useRef, useState } from 'react'
import { ordnerVon } from '../../../../shared/pfad'
import { t } from '../../../../shared/sprache'
import { Karte } from '../../bausteine/Karte'
import type { Stand } from '../../zustand/dokument'
import type { BeiLink } from '../../zustand/links'
import type { Vault } from '../../zustand/vault'
import { Notiz, Speicherstand } from './Datei'

interface Eigenschaften {
  titel: string
  pfad: string
  /** Text für eine neue Notiz */
  vorlage: () => string
  /** Hinweis und Knopf, solange es die Notiz nicht gibt */
  fehlt: string
  knopf: string
  beiAngelegt?: () => void
  vault: Vault
  beiLink: BeiLink
  melde: (hinweis: string) => void
}

/** Notiz eines Tages direkt zum Schreiben. Zum Wechseln des Tages key={pfad} setzen. */
export function Tageskarte({ titel, pfad, vorlage, fehlt, knopf, beiAngelegt, vault, beiLink, melde }: Eigenschaften) {
  const eintrag = vault.nachPfad.get(pfad)
  const [stand, setStand] = useState<Stand | null>(null)
  const laeuft = useRef(false)

  const legeAn = async (): Promise<void> => {
    if (laeuft.current) return
    laeuft.current = true
    try {
      // Gibt es die Notiz inzwischen doch, meldet das Speichern einen Konflikt und lässt sie in Ruhe.
      const { art } = await window.dashboard.speichereNotiz(pfad, vorlage(), null)
      if (art === 'gespeichert') beiAngelegt?.()
    } catch {
      const ordner = ordnerVon(pfad)
      melde(vault.nachPfad.has(ordner) ? t('heute.anlegenFehler') : t('heute.ordnerWeg', { ordner }))
    } finally {
      laeuft.current = false
    }
  }

  if (!eintrag) {
    return (
      <Karte titel={titel}>
        <div className="notiz-fehlt">
          <p className="leise">{fehlt}</p>
          <button className="knopf" onClick={() => void legeAn()}>
            {knopf}
          </button>
        </div>
      </Karte>
    )
  }
  return (
    <Karte titel={titel} zusatz={stand && <Speicherstand stand={stand} />}>
      <Notiz
        eingebettet
        ort={{ pfad, abschnitt: '' }}
        version={`${eintrag.geaendert}:${eintrag.groesse}`}
        vault={vault}
        beiLink={beiLink}
        beiStand={setStand}
      />
    </Karte>
  )
}
