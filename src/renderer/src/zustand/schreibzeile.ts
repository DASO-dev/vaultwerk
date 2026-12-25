import { useEffect, useRef, type RefObject } from 'react'

/**
 * Hält das Schreibfeld an seiner Stelle, während darüber etwas wächst. Sonst rutscht die Zeile beim Tippen weg, weil
 * jede neue Aufgabe auch oben in der Liste erscheint.
 * da: Steht die Seite schon im Fenster?
 */
export function useRuhigeSchreibzeile(da: boolean): RefObject<HTMLDivElement | null> {
  const seite = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = seite.current
    const rahmen = el?.closest<HTMLElement>('.inhalt')
    if (!el || !rahmen) return
    let feld: Element | null = null
    let oben = 0
    const merke = (): void => {
      if (feld) oben = feld.getBoundingClientRect().top
    }
    const beginne = (e: FocusEvent): void => {
      feld = e.target instanceof Element ? e.target.closest('.ansicht') : null
      // Der Browser gleicht selbst manchmal aus. Zwei Ausgleiche zugleich ergäben einen Sprung.
      rahmen.style.overflowAnchor = feld ? 'none' : ''
      merke()
    }
    const ende = (): void => {
      feld = null
      rahmen.style.overflowAnchor = ''
    }
    const beobachter = new ResizeObserver(() => {
      if (!feld?.isConnected) return
      const weg = feld.getBoundingClientRect().top - oben
      if (Math.abs(weg) >= 1) rahmen.scrollTop += weg
      merke()
    })
    beobachter.observe(el)
    el.addEventListener('focusin', beginne)
    el.addEventListener('focusout', ende)
    rahmen.addEventListener('scroll', merke, { passive: true })
    return () => {
      beobachter.disconnect()
      el.removeEventListener('focusin', beginne)
      el.removeEventListener('focusout', ende)
      rahmen.removeEventListener('scroll', merke)
      rahmen.style.overflowAnchor = ''
    }
  }, [da])
  return seite
}
