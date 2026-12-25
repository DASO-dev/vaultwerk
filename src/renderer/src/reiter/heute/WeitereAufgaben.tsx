import { useEffect, useMemo, useState } from 'react'
import { istProjekt, projektname } from '../../../../shared/aufbau'
import { liesAufgaben, type Aufgabe } from '../../../../shared/aufgaben'
import { brauchtHeute, liesNotiz } from '../../../../shared/heute'
import { liesZustand } from '../../../../shared/notizwoerter'
import { anzeigename } from '../../../../shared/pfad'
import { t } from '../../../../shared/sprache'
import { tagesangaben } from '../../../../shared/tagesformat'
import { istVorlage } from '../../../../shared/vorlagen'
import { Gruppe } from '../../bausteine/Gruppe'
import type { Oeffne } from '../../bausteine/Quelle'
import type { SetzeHaken } from '../../zustand/haken'
import { useTexte } from '../../zustand/texte'
import type { Vault } from '../../zustand/vault'

/** So viele Notizen stehen da, der Rest erst auf Wunsch. */
const NOTIZEN = 15
const andere = (pfad: string): boolean => (!brauchtHeute(pfad) || istProjekt(pfad)) && !istVorlage(pfad)
const keine = (): boolean => false

interface Eigenschaften {
  vault: Vault
  /** Steht sonst nichts da, ist die Liste gleich offen. */
  auf: boolean
  /** Steht schon weiter oben, als "Pfad:Zeile" */
  schonDa: ReadonlySet<string>
  oeffne: Oeffne
  setze: SetzeHaken
  istFrisch: (pfad: string, a: Aufgabe) => boolean
}

/** Offene Aufgaben aus allen übrigen Notizen. Ohne sie sähe es so aus, als wäre dort nichts zu tun. */
export function WeitereAufgaben({ vault, auf, schonDa, oeffne, setze, istFrisch }: Eigenschaften) {
  // Erst die Startseite, dann der Rest des Vaults.
  const [bereit, setBereit] = useState(false)
  const [alle, setAlle] = useState(false)
  useEffect(() => {
    const uhr = setTimeout(() => setBereit(true), 600)
    return () => clearTimeout(uhr)
  }, [])
  const texte = useTexte(vault, bereit ? andere : keine)
  const gelesen = useMemo(() => {
    const zeit = (pfad: string): number => vault.nachPfad.get(pfad)?.geaendert ?? 0
    return [...(texte ?? [])]
      // Die Vorlage für Tagesnotizen hat nur leere Beispiele.
      .filter(([, text]) => /\[[ /]\]/.test(text) && text !== tagesangaben().vorlage)
      .flatMap(([pfad, text]) => {
        const notiz = liesNotiz(pfad, text)
        if (liesZustand(notiz.wert('status')) === 'abgeschlossen') return []
        const aufgaben = liesAufgaben(pfad, notiz.zeilen)
        return aufgaben.length ? [{ name: istProjekt(pfad) ? projektname(pfad) : anzeigename(pfad), pfad, aufgaben }] : []
      })
      .sort((a, b) => zeit(b.pfad) - zeit(a.pfad))
  }, [texte, vault.nachPfad])
  const gruppen = gelesen.map((g) => ({ ...g, aufgaben: g.aufgaben.filter((a) => !schonDa.has(`${g.pfad}:${a.zeile}`) && (!a.erledigt || istFrisch(g.pfad, a))) })).filter((g) => g.aufgaben.length)
  const n = gruppen.reduce((summe, g) => summe + g.aufgaben.filter((a) => !a.erledigt).length, 0)
  if (!gruppen.length) return null
  return (
    <details className="gruppe aeltere" open={auf || undefined}>
      <summary>{t('heute.weitereAufgaben', { n })}</summary>
      {(alle ? gruppen : gruppen.slice(0, NOTIZEN)).map((g) => (
        <Gruppe key={g.pfad} gruppe={g} kontext={vault.kontext} oeffne={oeffne} setze={setze} />
      ))}
      {!alle && gruppen.length > NOTIZEN && (
        <button className="mehr" onClick={() => setAlle(true)}>
          {t('heute.weitereNotizen', { n: gruppen.length - NOTIZEN })}
        </button>
      )}
    </details>
  )
}
