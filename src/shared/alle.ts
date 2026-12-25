import type { Aufgabe } from './aufgaben'
import { istProjekt } from './aufbau'
import { baueHeute, brauchtHeute, type Aufgabengruppe } from './heute'
import { baueAufloeser } from './links'
import { baueProjekte, istAktiv, kurzstand, naechsterSchritt } from './projekte'
import type { Eintrag } from './schnittstelle'
import { vaultTermine, type Termin } from './termine'

export interface Projektzeile {
  pfad: string
  name: string
  stand: string
  schritt: string
  /** Tag der letzten Arbeit, JJJJ-MM-TT oder leer */
  zuletzt: string
}

/** Was die gemeinsame Ansicht von einem Vault zeigt */
export interface Vaultueberblick {
  id: string
  name: string
  aktiv: boolean
  /** Leer, wenn alles gelesen ist, sonst der Grund */
  fehler: string
  weitermachen: Aufgabe | null
  /** Wie auf Heute, auch Erledigtes. So bleibt gerade Abgehaktes stehen und lässt sich zurücknehmen. */
  ueberfaellig: Aufgabengruppe[]
  gruppen: Aufgabengruppe[]
  aeltere: Aufgabengruppe[]
  projekte: Projektzeile[]
  termine: Termin[]
}

export const brauchtUeberblick = (pfad: string): boolean => brauchtHeute(pfad) || istProjekt(pfad)

/** Rechnet mit dem Aufbau, der gerade gilt. Wer einen anderen Vault meint, setzt ihn vorher. */
export function baueUeberblick(texte: ReadonlyMap<string, string>, eintraege: Eintrag[], heute: string): Pick<Vaultueberblick, 'weitermachen' | 'ueberfaellig' | 'gruppen' | 'aeltere' | 'projekte' | 'termine'> {
  return {
    ...baueHeute(texte, heute),
    projekte: baueProjekte(texte, baueAufloeser(eintraege))
      .filter(istAktiv)
      .map((p) => ({ pfad: p.pfad, name: p.name, stand: kurzstand(p), schritt: naechsterSchritt(p), zuletzt: p.verlauf[0]?.datum ?? '' })),
    termine: vaultTermine(texte)
  }
}

/** Links führen in ihren eigenen Vault. Hier bleibt nur ihr Name stehen. */
export const ohneLinks = (text: string): string => text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
