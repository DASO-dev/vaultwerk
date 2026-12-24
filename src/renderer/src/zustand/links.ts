import type { MouseEvent } from 'react'

export type BeiLink = (inhalt: string, neuerTab: boolean) => void

/** Klick auf Links in Karten. Links im Editor behandelt der Editor selbst. */
export const linkKlick =
  (beiLink: BeiLink) =>
  (e: MouseEvent): void => {
    const link = e.target instanceof Element && !e.target.closest('.ansicht') && e.target.closest<HTMLElement>('.nl-link')
    if (!link) return
    e.preventDefault()
    const { ziel, url } = link.dataset
    if (ziel !== undefined) beiLink(ziel, e.metaKey)
    else if (url && /^https?:/i.test(url)) void window.dashboard.oeffneWebseite(url)
  }
