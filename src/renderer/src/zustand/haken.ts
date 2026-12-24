import { useCallback, useState } from 'react'
import { setzeHaken, type Haken } from '../../../shared/aufgaben'
import { dokumente } from './dokumente'
import { t } from '../../../shared/sprache'

export type SetzeHaken = (pfad: string, haken: Haken, an: boolean) => Promise<boolean>

const kennung = (pfad: string, haken: Haken): string => `${pfad}\n${haken.kern}`

/** Hakt in der Notiz ab und meldet, wenn es nicht geklappt hat. */
export function useHaken(melde: (hinweis: string) => void): {
  setze: SetzeHaken
  /** Gerade Abgehaktes bleibt stehen, bis der Reiter gewechselt wird. So lässt es sich zurücknehmen. */
  istFrisch: (pfad: string, haken: Haken) => boolean
} {
  const [frisch, setFrisch] = useState<ReadonlySet<string>>(new Set())
  const setze = useCallback<SetzeHaken>(
    async (pfad, haken, an) => {
      setFrisch((alt) => new Set(alt).add(kennung(pfad, haken)))
      const ok = await dokumente.aendere(pfad, (text) => setzeHaken(text, haken, an))
      if (!ok) melde(t('speicher.hakenFehler'))
      return ok
    },
    [melde]
  )
  return { setze, istFrisch: (pfad, haken) => frisch.has(kennung(pfad, haken)) }
}
