import type { MouseEvent } from 'react'
import { loeseAdresse, zielAusAdresse, type Aufloesung } from '../../../shared/links'

export type BeiLink = (inhalt: string, neuerTab: boolean) => void

/** Öffnet das Ziel eines Markdown-Links: eine Seite, eine Mail oder eine Notiz. von ist die Notiz mit dem Link. */
export function oeffneAdresse(url: string, von: string, aufloesen: ((ziel: string) => Aufloesung) | null, beiLink: BeiLink, neuerTab: boolean): void {
  if (/^(?:https?|mailto):/i.test(url)) return void window.dashboard.oeffneWebseite(url)
  if (/^www\./i.test(url)) return void window.dashboard.oeffneWebseite(`https://${url}`)
  const ziel = zielAusAdresse(url, von)
  // Was sonst noch kommt, zum Beispiel file:, gibt es im Vault nicht. Das sagt der Hinweis.
  beiLink(ziel && aufloesen ? loeseAdresse(ziel, url, aufloesen) : ziel || url, neuerTab)
}

/** Klick auf Links in Karten. Links im Editor behandelt der Editor selbst. */
export const linkKlick =
  (beiLink: BeiLink) =>
  (e: MouseEvent): void => {
    const link = e.target instanceof Element && !e.target.closest('.ansicht') && e.target.closest<HTMLElement>('.nl-link')
    if (!link) return
    e.preventDefault()
    const { ziel, url } = link.dataset
    if (ziel !== undefined) beiLink(ziel, e.metaKey)
    else if (url) oeffneAdresse(url, '', null, beiLink, e.metaKey)
  }
