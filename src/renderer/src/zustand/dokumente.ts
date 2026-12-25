import { useSyncExternalStore } from 'react'
import { Dokumente, type Dokument, type Stand } from './dokument'

export const dokumente = new Dokumente(window.dashboard)

export const useHaengende = (): readonly string[] => useSyncExternalStore(dokumente.abonniere, () => dokumente.haengende)

export const useStand = (d: Dokument): Stand => useSyncExternalStore(d.abonniere, () => d.stand)
