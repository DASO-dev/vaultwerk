import { useEffect } from 'react'

const EREIGNIS = 'umfeld-geaendert'

/** Ort oder Kalender wurde an einer Stelle geändert, die anderen sollen neu lesen. */
export const meldeUmfeld = (): void => void window.dispatchEvent(new Event(EREIGNIS))

/** Ruft lies sofort, beim Zurückkehren ins Fenster, nach Änderungen und in festem Abstand auf. */
export function useUmfeld(lies: () => void, abstand: number): void {
  useEffect(() => {
    lies()
    const uhr = setInterval(lies, abstand)
    window.addEventListener('focus', lies)
    window.addEventListener(EREIGNIS, lies)
    return () => {
      clearInterval(uhr)
      window.removeEventListener('focus', lies)
      window.removeEventListener(EREIGNIS, lies)
    }
  }, [lies, abstand])
}
