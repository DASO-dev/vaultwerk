export interface Ort {
  pfad: string
  abschnitt: string
  /** Zeigt statt der Notiz ihre früheren Stände */
  staende?: boolean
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
      if (jetzt.pfad === a.ort.pfad && jetzt.abschnitt === a.ort.abschnitt && !jetzt.staende === !a.ort.staende) return z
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
    case 'zurueck':
      return tab && tab.stelle > 0 ? ersetze({ ...tab, stelle: tab.stelle - 1 }) : z
    case 'vor':
      return tab && tab.stelle < tab.verlauf.length - 1 ? ersetze({ ...tab, stelle: tab.stelle + 1 }) : z
  }
}
