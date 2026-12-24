import { useSyncExternalStore } from 'react'
import type { Lauf } from '../../../shared/claudelauf'

/** Der Hauptprozess führt die Läufe. Hier steht nur, was er zuletzt gemeldet hat. */
let laeufe: Lauf[] = []
let gemeldet = false
const hoerer = new Set<() => void>()
const setze = (neu: Lauf[]): void => {
  laeufe = neu
  for (const h of hoerer) h()
}
window.dashboard.beiLaeufen((neu) => {
  gemeldet = true
  setze(neu)
})
// Kam inzwischen schon eine Meldung, ist sie neuer als diese Antwort.
void window.dashboard.liesLaeufe().then((l) => !gemeldet && setze(l), () => undefined)

export const useLaeufe = (): Lauf[] =>
  useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, () => laeufe)
