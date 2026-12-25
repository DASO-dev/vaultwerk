import { useMemo, useSyncExternalStore } from 'react'
import type { Reiter } from '../../../shared/schnittstelle'
import { pluginVon, liesOrdnung, moeglicheReiter, standardOrdnung, type Ordnung } from '../../../shared/seitenleiste'
import type { Vault } from './vault'

const SPEICHER = 'seitenleiste'

function lade(): Ordnung {
  try {
    return liesOrdnung(JSON.parse(localStorage.getItem(SPEICHER) ?? 'null'))
  } catch {
    return standardOrdnung()
  }
}

let ordnung = lade()
const hoerer = new Set<() => void>()

export function setzeOrdnung(neu: Ordnung): void {
  ordnung = neu
  localStorage.setItem(SPEICHER, JSON.stringify(neu))
  for (const h of hoerer) h()
}

export const istStandard = (o: Ordnung): boolean => JSON.stringify(o) === JSON.stringify(standardOrdnung())

export const useOrdnung = (): Ordnung =>
  useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, () => ordnung)

const AUS = 'reiter-aus'

function ladeAus(): readonly Reiter[] {
  try {
    const wert: unknown = JSON.parse(localStorage.getItem(AUS) ?? '[]')
    return Array.isArray(wert) ? (wert as Reiter[]) : []
  } catch {
    return []
  }
}

let aus = ladeAus()

/** Gilt nur für den offenen Vault, jeder hat seinen eigenen Speicher. */
export function schalteReiter(reiter: Reiter, an: boolean): void {
  aus = an ? aus.filter((r) => r !== reiter) : [...aus, reiter]
  localStorage.setItem(AUS, JSON.stringify(aus))
  for (const h of hoerer) h()
}

/** moeglich: Die Ordner dafür sind da. sichtbar: außerdem nicht ausgeblendet */
export function useReiter(vault: Vault): { moeglich: readonly Reiter[]; sichtbar: readonly Reiter[] } {
  const versteckt = useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, () => aus)
  const { nachPfad, laedt, fehler } = vault
  return useMemo(() => {
    // Solange nichts gelesen ist, soll kein Reiter kurz verschwinden.
    // Fehlt der ganze Vault, weiß niemand, welche Plugins dort etwas zu zeigen hätten.
    const moeglich = moeglicheReiter((pfad) => laedt || !!fehler || nachPfad.has(pfad)).filter((r) => !fehler || !pluginVon(r))
    return { moeglich, sichtbar: moeglich.filter((r) => r === 'notizen' || pluginVon(r) || !versteckt.includes(r)) }
  }, [versteckt, nachPfad, laedt, fehler])
}
