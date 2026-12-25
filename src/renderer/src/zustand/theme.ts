import { useSyncExternalStore } from 'react'
import type { Aussehen, Erscheinung } from '../../../shared/schnittstelle'
import { alsVariablen, STANDARD_LAYOUT, variablennamen, type Layout, type Theme } from '../../../shared/themes'

let aussehen: Aussehen = window.dashboard.aussehen
const hoerer = new Set<() => void>()
/** Bausteine, die gerade zu sehen sind, auch während einer Vorschau */
let layout: Layout = STANDARD_LAYOUT

/** Angefangenes Design, noch nicht gespeichert. Es bleibt auf allen Seiten zu sehen, bis man es speichert oder verwirft. */
interface Entwurf {
  theme: Theme
  /** Hell oder dunkel, wie es vor dem Gestalten war */
  vorher: Erscheinung
}
const FACH = 'designentwurf'
let entwurf: Entwurf | null = liesEntwurf()

/** Nach einem Neuladen des Fensters geht es weiter, nach einem Neustart der App nicht. */
function liesEntwurf(): Entwurf | null {
  try {
    return JSON.parse(localStorage.getItem(FACH) ?? 'null') as Entwurf | null
  } catch {
    return null
  }
}

const ohneGlas = matchMedia('(prefers-reduced-transparency: reduce)')
const mehrKontrast = matchMedia('(prefers-contrast: more)')

/** Setzt die Gestaltung für dieses Fenster. Ein Entwurf geht vor, null ist die eingebaute. */
function zeige(): void {
  const theme = entwurf?.theme ?? aussehen.theme
  const { style, dataset } = document.documentElement
  layout = theme?.layout ?? STANDARD_LAYOUT
  dataset['menue'] = layout.menu
  dataset['seite'] = layout.page
  dataset['karten'] = layout.cards
  dataset['schrift'] = layout.font
  dataset['symbole'] = layout.symbols
  // Fast ohne Rundung sollen auch Knöpfe und Felder eckig sein.
  dataset['ecken'] = theme && theme.radius <= 4 ? 'eckig' : 'rund'
  const werte = theme && alsVariablen(theme)
  // Wer im Mac „Transparenz reduzieren“ eingestellt hat, bekommt auch mit Theme feste Flächen.
  if (werte && ohneGlas.matches) Object.assign(werte, { '--glas': werte['--blatt-fest'], '--blatt': werte['--blatt-fest'], '--leiste': werte['--grund'], '--schein-1': werte['--grund'], '--schein-2': werte['--grund'], '--glas-rand': werte['--linie'] })
  if (werte && mehrKontrast.matches) Object.assign(werte, { '--glas': werte['--blatt-fest'], '--glas-rand': werte['--text-leise'], '--linie': werte['--text-leise'], '--text-leise': werte['--text'] })
  for (const name of variablennamen) {
    if (werte) style.setProperty(name, werte[name]!)
    else style.removeProperty(name)
  }
  for (const h of hoerer) h()
}

zeige()
for (const m of [ohneGlas, mehrKontrast]) m.addEventListener('change', zeige)
window.dashboard.beiAussehen((neu) => {
  aussehen = neu
  zeige()
})

/** null beendet das Gestalten. Dann gelten wieder das gewählte Theme und die Erscheinung von vorher. */
export function setzeEntwurf(theme: Theme | null): void {
  if (!theme && entwurf && entwurf.vorher !== aussehen.erscheinung) void window.dashboard.setzeErscheinung(entwurf.vorher)
  entwurf = theme && { theme, vorher: entwurf?.vorher ?? aussehen.erscheinung }
  // Übersteht auch einen Neustart. Verworfen wird nur mit Absicht.
  if (entwurf) localStorage.setItem(FACH, JSON.stringify(entwurf))
  else localStorage.removeItem(FACH)
  zeige()
}

/** Ändert den Stand von jetzt, damit auch zwei schnelle Klicks beide zählen. */
export const aendereEntwurf = (wie: (alt: Theme) => Theme): void => {
  if (entwurf) setzeEntwurf(wie(entwurf.theme))
}

export const useEntwurf = (): Theme | null =>
  useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, () => entwurf?.theme ?? null)

export const useLayout = (): Layout =>
  useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, () => layout)

export const useAussehen = (): Aussehen =>
  useSyncExternalStore((h) => {
    hoerer.add(h)
    return () => hoerer.delete(h)
  }, () => aussehen)
