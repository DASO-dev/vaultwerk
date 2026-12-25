import type { MouseEvent } from 'react'

/** Ein Klick irgendwo in den Kasten setzt den Cursor ins Feld. Knöpfe und das Feld selbst bleiben, wie sie sind. */
export function insFeld(e: MouseEvent, feld: HTMLTextAreaElement | null): void {
  if (!feld || (e.target instanceof Element && e.target.closest('button, textarea, select, input, a'))) return
  // Sonst nähme der Klick dem Feld den Cursor gleich wieder weg.
  e.preventDefault()
  feld.focus()
}
