export interface Ort {
  pfad: string
  abschnitt: string
  /** Zeigt statt der Notiz ihre früheren Stände */
  staende?: boolean
  /** Zählt hoch, wenn derselbe Abschnitt noch einmal angeklickt wird */
  sprung?: number
  /** Gesuchte Wörter, wenn die Notiz aus der Suche kommt */
  suche?: string
}

export interface Tab {
  id: number
  verlauf: Ort[]
  stelle: number
}

export interface TabZustand {
  tabs: Tab[]
  aktiv: number | null
  naechsteId: number
}

export type TabAktion =
  | { art: 'oeffne'; ort: Ort; neuerTab: boolean }
  | { art: 'waehle' | 'schliesse'; id: number }
  | { art: 'zurueck' | 'vor' }
  /** Nach dem Start: Tabs von Dateien, die es nicht mehr gibt, fallen weg */
  | { art: 'raeume'; gibt: (pfad: string) => boolean }

export const leer: TabZustand = { tabs: [], aktiv: null, naechsteId: 1 }

export const aktiverTab = (z: TabZustand): Tab | undefined => z.tabs.find((t) => t.id === z.aktiv)
export const ortVon = (tab: Tab): Ort => tab.verlauf[tab.stelle]!

export function tabSchritt(z: TabZustand, a: TabAktion): TabZustand {
  const tab = aktiverTab(z)
  const ersetze = (neu: Tab): TabZustand => ({ ...z, tabs: z.tabs.map((t) => (t.id === neu.id ? neu : t)) })

  switch (a.art) {
    case 'oeffne': {
      if (!tab || a.neuerTab) {
        const neu = { id: z.naechsteId, verlauf: [a.ort], stelle: 0 }
        return { tabs: [...z.tabs, neu], aktiv: neu.id, naechsteId: z.naechsteId + 1 }
      }
      const jetzt = ortVon(tab)
      if (jetzt.pfad === a.ort.pfad && jetzt.abschnitt === a.ort.abschnitt && !jetzt.staende === !a.ort.staende) {
        // Dasselbe Ziel noch einmal: wieder hinrollen, ohne neuen Eintrag im Verlauf
        if (!a.ort.abschnitt && !a.ort.suche) return z
        return ersetze({ ...tab, verlauf: tab.verlauf.map((o, i) => (i === tab.stelle ? { ...a.ort, sprung: (jetzt.sprung ?? 0) + 1 } : o)) })
      }
      return ersetze({ ...tab, verlauf: [...tab.verlauf.slice(0, tab.stelle + 1), a.ort], stelle: tab.stelle + 1 })
    }
    case 'waehle':
      return z.tabs.some((t) => t.id === a.id) ? { ...z, aktiv: a.id } : z
    case 'schliesse': {
      const i = z.tabs.findIndex((t) => t.id === a.id)
      if (i < 0) return z
      const tabs = z.tabs.filter((t) => t.id !== a.id)
      return { ...z, tabs, aktiv: z.aktiv === a.id ? ((tabs[i] ?? tabs[i - 1])?.id ?? null) : z.aktiv }
    }
    case 'raeume': {
      const tabs = z.tabs.filter((t) => a.gibt(ortVon(t).pfad))
      if (tabs.length === z.tabs.length) return z
      return { ...z, tabs, aktiv: tabs.some((t) => t.id === z.aktiv) ? z.aktiv : (tabs.at(-1)?.id ?? null) }
    }
    case 'zurueck':
      return tab && tab.stelle > 0 ? ersetze({ ...tab, stelle: tab.stelle - 1 }) : z
    case 'vor':
      return tab && tab.stelle < tab.verlauf.length - 1 ? ersetze({ ...tab, stelle: tab.stelle + 1 }) : z
  }
}

const VERLAUF = 20

/** Zum Merken über einen Neustart. Suchwörter und Sprünge gehören nicht dazu. */
export const alsText = (z: TabZustand): string =>
  JSON.stringify({
    ...z,
    tabs: z.tabs.map((t) => {
      const ab = Math.max(0, t.stelle - VERLAUF)
      return { id: t.id, stelle: t.stelle - ab, verlauf: t.verlauf.slice(ab, t.stelle + VERLAUF).map(({ pfad, abschnitt }) => ({ pfad, abschnitt })) }
    })
  })

/** Liest Gemerktes. Was nicht stimmt, zählt nicht. */
export function ausText(roh: string | null): TabZustand {
  try {
    const z = JSON.parse(roh ?? 'null') as Partial<TabZustand> | null
    const tabs = (Array.isArray(z?.tabs) ? z.tabs : []).filter(
      (t): t is Tab =>
        Number.isInteger(t?.id) && Array.isArray(t.verlauf) && Number.isInteger(t.stelle) && !!t.verlauf[t.stelle] && t.verlauf.every((o) => typeof o?.pfad === 'string' && !!o.pfad && typeof o.abschnitt === 'string')
    )
    if (!tabs.length || new Set(tabs.map((t) => t.id)).size !== tabs.length) return leer
    return { tabs, aktiv: tabs.some((t) => t.id === z!.aktiv) ? z!.aktiv! : tabs[0]!.id, naechsteId: Math.max(...tabs.map((t) => t.id)) + 1 }
  } catch {
    return leer
  }
}
