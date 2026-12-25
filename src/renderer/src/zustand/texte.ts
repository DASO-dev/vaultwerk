import { useEffect, useState } from 'react'
import { liesKopf } from '../../../shared/markdown'
import type { Vault } from './vault'

/** Aktuelle Zeit, alle 15 Sekunden und beim Zurückkehren ins Fenster. fest dient nur der Vorschau. */
export function useJetzt(fest: Date | null): Date {
  const [jetzt, setJetzt] = useState(() => new Date())
  useEffect(() => {
    const stelle = (): void => setJetzt(new Date())
    const uhr = setInterval(stelle, 15_000)
    window.addEventListener('focus', stelle)
    return () => {
      clearInterval(uhr)
      window.removeEventListener('focus', stelle)
    }
  }, [])
  return fest ?? jetzt
}

/** Schon gelesene Notizen. Gelesen wird nur, was sich geändert hat. */
const gelesen = new Map<string, { stand: string; text: string }>()

/** Texte aller Notizen, die ein Reiter braucht. null, solange noch gelesen wird. */
export function useTexte(vault: Vault, brauche: (pfad: string) => boolean): ReadonlyMap<string, string> | null {
  const [texte, setTexte] = useState<ReadonlyMap<string, string> | null>(null)

  useEffect(() => {
    if (vault.laedt || vault.fehler) return
    let veraltet = false
    const gebraucht = vault.eintraege.filter((e) => e.art === 'notiz' && brauche(e.pfad))
    void Promise.all(
      gebraucht.map(async (e): Promise<[string, string][]> => {
        const stand = `${e.geaendert}:${e.groesse}`
        const bekannt = gelesen.get(e.pfad)
        if (bekannt?.stand === stand) return [[e.pfad, bekannt.text]]
        // Eine einzelne unlesbare Notiz soll nicht den ganzen Reiter leeren.
        const g = await window.dashboard.liesNotiz(e.pfad).catch(() => null)
        if (!g) return []
        gelesen.set(e.pfad, { stand, text: g.text })
        return [[e.pfad, g.text]]
      })
    ).then((paare) => {
      if (!veraltet) setTexte(new Map(paare.flat()))
    })
    return () => {
      veraltet = true
    }
  }, [vault.eintraege, vault.laedt, vault.fehler, brauche])

  return texte
}

/** Andere Namen aus den Eigenschaften der Notizen, die schon gelesen sind */
export function aliase(dateien: ReadonlySet<string>): { pfad: string; alias: string }[] {
  return [...gelesen].flatMap(([pfad, { text }]) => {
    if (!dateien.has(pfad) || !text.startsWith('---')) return []
    const wert = liesKopf(text).eigenschaften.find((e) => /^alias(es)?$/i.test(e.name))?.wert ?? []
    return (Array.isArray(wert) ? wert : [wert]).filter(Boolean).map((alias) => ({ pfad, alias }))
  })
}
