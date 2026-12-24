export interface Mass {
  x: number
  y: number
  width: number
  height: number
}

export const MINDESTENS = { width: 820, height: 560 }
const STANDARD = { width: 1240, height: 860 }

/** So viel vom oberen Rand muss zu sehen sein, damit sich das Fenster noch greifen lässt. */
const GRIFF = 120

/**
 * Größe und Lage vom letzten Mal. Ist der Bildschirm nicht mehr da oder kleiner, gilt nur die Größe,
 * und macOS setzt das Fenster in die Mitte.
 */
export function passendesMass(gemerkt: unknown, bildschirme: readonly Mass[]): Partial<Mass> & { width: number; height: number } {
  const m = gemerkt as Partial<Mass> | null | undefined
  if (!m || ![m.x, m.y, m.width, m.height].every((n) => Number.isFinite(n))) return STANDARD
  const { x, y, width, height } = m as Mass
  const greifbar = (b: Mass): boolean =>
    Math.min(x + width, b.x + b.width) - Math.max(x, b.x) >= GRIFF && y >= b.y - 5 && y <= b.y + b.height - GRIFF
  const schirm = bildschirme.find(greifbar) ?? bildschirme[0]
  const passend = {
    width: Math.max(MINDESTENS.width, Math.min(Math.round(width), schirm?.width ?? width)),
    height: Math.max(MINDESTENS.height, Math.min(Math.round(height), schirm?.height ?? height))
  }
  return bildschirme.some(greifbar) ? { x: Math.round(x), y: Math.round(y), ...passend } : passend
}
