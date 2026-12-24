import { useEffect, useState } from 'react'
import type { Bibliotheksstand } from '../../../../shared/bibliothek'

/** Verzeichnis der Bibliothek. Geladen wird es erst, wenn jemand die Seite öffnet. */
export function useBibliothek(): Bibliotheksstand | null {
  const [stand, setStand] = useState<Bibliotheksstand | null>(null)
  useEffect(() => {
    let veraltet = false
    void window.dashboard.liesBibliothek().then((b) => !veraltet && setStand(b), () => undefined)
    return () => void (veraltet = true)
  }, [])
  return stand
}
