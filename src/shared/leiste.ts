import type { Aufgabe } from './aufgaben'
import { inInbox, tagesdatum } from './aufbau'
import { baueHeute, type Aufgabengruppe } from './heute'

/** Nur diese Notizen braucht das Symbol in der Menüleiste. */
export const brauchtLeiste = (pfad: string): boolean => !!tagesdatum(pfad) || inInbox(pfad)

export interface Leistendaten {
  weitermachen: Aufgabe | null
  /** Neueste Tagesnotiz mit offenen Punkten und Inbox, ohne "Hier weitermachen" */
  gruppen: Aufgabengruppe[]
  offen: number
}

export function baueLeiste(texte: ReadonlyMap<string, string>, heute: string): Leistendaten {
  const { weitermachen, gruppen, aeltere } = baueHeute(new Map([...texte].filter(([pfad]) => brauchtLeiste(pfad))), heute)
  const uebrig = [...gruppen, ...aeltere]
    .filter((g) => g.pfad === weitermachen?.pfad || inInbox(g.pfad))
    .map((g) => ({ ...g, aufgaben: g.aufgaben.filter((a) => !(a.pfad === weitermachen?.pfad && a.zeile === weitermachen.zeile)) }))
    .filter((g) => g.aufgaben.length)
  return {
    weitermachen,
    gruppen: uebrig,
    offen: (weitermachen ? 1 : 0) + uebrig.reduce((n, g) => n + g.aufgaben.filter((a) => !a.erledigt).length, 0)
  }
}
