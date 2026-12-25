import { liesAbschnitte, liesAufgaben, textzeilen, type Aufgabe } from './aufgaben'
import { inInbox, istProjekt, projektname, tagesdatum } from './aufbau'
import { liesKopf } from './markdown'
import { anzeigename } from './pfad'
import { aktivePlugins } from './plugins'
import { bedeutet, liesZustand, muster, notizsprache, wort } from './notizwoerter'
import { datumsformat, t } from './sprache'
import { fuelleVorlage, tagesangaben, tagesformat } from './tagesformat'
import { liesFaelligkeit } from './termine'

export interface Aufgabengruppe {
  name: string
  pfad: string
  aufgaben: Aufgabe[]
}

export interface HeuteDaten {
  weitermachen: Aufgabe | null
  gruppen: Aufgabengruppe[]
  /** Tagesnotizen, die älter als 7 Tage sind */
  aeltere: Aufgabengruppe[]
  /** Aufgaben, deren Tag vorbei ist, aus Tagesnotizen, Inbox und aktiven Projekten */
  ueberfaellig: Aufgabengruppe[]
}

const zwei = (n: number): string => String(n).padStart(2, '0')
export const isoTag = (d: Date): string => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
export function ausIso(iso: string): Date {
  const [jahr = 0, monat = 1, tag = 1] = iso.split('-').map(Number)
  return new Date(jahr, monat - 1, tag)
}
const kurzerTag = datumsformat({ day: '2-digit', month: '2-digit' })
const kurz = (iso: string): string => kurzerTag.format(ausIso(iso))

/** Mit der Vorlage aus Obsidian, wenn es eine gibt. links: fertige Links auf Tagebuch-Einträge des Tages */
export const neueTagesnotiz = (iso: string, links: readonly string[] = []): string => {
  const { vorlage } = tagesangaben()
  const titel = tagesformat()?.schreibe(iso, notizsprache()).split('/').at(-1) ?? iso
  return links.reduce<string>(
    ergaenzeLink,
    vorlage
      ? fuelleVorlage(vorlage, iso, titel, notizsprache())
      : `---\ntags: [daily]\ndate: ${iso}\n---\n\n# ${titel}\n\n## ${wort('notiz.wasPassiertIst')}\n- \n\n## ${wort('notiz.entscheidungen')}\n- \n\n## ${wort('notiz.offen')}\n- [ ] \n`
  )
}

/** Trägt einen Link unter "Verknüpfungen" ein, sonst ändert sich nichts. Steht er schon in der Notiz, bleibt alles gleich. */
export function ergaenzeLink(text: string, link: string): string {
  const ziel = link.replace(/[|\]].*$/, '')
  if (text.includes(`${ziel}|`) || text.includes(`${ziel}]`)) return text
  const zeilen = text.split('\n')
  const a = liesAbschnitte(textzeilen(text)).find((x) => bedeutet(x.titel, 'Verknüpfungen'))
  if (!a) return `${text}${text && !text.endsWith('\n') ? '\n' : ''}\n## ${wort('notiz.verknuepfungen')}\n- ${link}\n`
  let nach = a.bis
  while (nach > a.von && !zeilen[nach - 1]!.trim()) nach--
  zeilen.splice(nach, 0, `- ${link}`)
  // Am Ende der Datei fehlt sonst der Zeilenumbruch.
  return nach === zeilen.length - 1 ? `${zeilen.join('\n')}\n` : zeilen.join('\n')
}

/** Nur diese Notizen liest die Startseite. Arbeitsblätter, Lösungen und Vorlagen bleiben außen vor. */
export const brauchtHeute = (pfad: string): boolean =>
  !!tagesdatum(pfad) || inInbox(pfad) || istProjekt(pfad) || aktivePlugins().some((p) => p.brauchtHeute?.(pfad))

export interface Notiz {
  pfad: string
  zeilen: string[]
  wert: (name: string) => string
  tags: string[]
}

export function liesNotiz(pfad: string, text: string): Notiz {
  const { eigenschaften } = liesKopf(text)
  const roh = (name: string): string | string[] => eigenschaften.find((e) => e.name === name)?.wert ?? ''
  const wert = (name: string): string => {
    const w = roh(name)
    return Array.isArray(w) ? w.join(', ') : w
  }
  const tags = roh('tags')
  return { pfad, zeilen: textzeilen(text), wert, tags: Array.isArray(tags) ? tags : [tags] }
}

export function aufgabenAus(notiz: Notiz, titel: string): Aufgabe[] | null {
  const a = liesAbschnitte(notiz.zeilen).find((x) => bedeutet(x.titel, titel))
  return a ? liesAufgaben(notiz.pfad, notiz.zeilen, a.von, a.bis) : null
}

/** In diesen Abschnitten steht, was war, oder ein Termin mit eigener Karte. Kästchen dort sind keine Aufgaben. */
const RUECKBLICK = ['Was passiert ist', 'Entscheidungen', 'Termine']

/** Aufgaben einer Tagesnotiz, egal unter welcher Überschrift. Was unter "Offen" steht, zählt immer und kommt zuerst. */
export function tagesaufgaben(notiz: Notiz): Aufgabe[] {
  const abschnitte = liesAbschnitte(notiz.zeilen)
  const in_ = (titel: readonly string[]) => (a: Aufgabe): boolean =>
    abschnitte.some((x) => titel.some((w) => bedeutet(x.titel, w)) && x.von <= a.zeile && a.zeile < x.bis)
  const [offen, war] = [in_(['Offen']), in_(RUECKBLICK)]
  const alle = liesAufgaben(notiz.pfad, notiz.zeilen)
  return [...alle.filter(offen), ...alle.filter((a) => !offen(a) && !war(a))]
}

const weitermuster = new RegExp(muster('notiz.weitermachen'), 'i')
/** Aufgabe ohne den Vorsatz "**Hier weitermachen:**" */
export const ohneVorsatz = (text: string): string => text.replace(new RegExp(`^\\*\\*${muster('notiz.weitermachen')}:?\\*\\*:?\\s*`, 'i'), '') || text

const istOffen = (a: Aufgabe): boolean => !a.erledigt

/** Baut die Startseite aus den Notiztexten. heute ist JJJJ-MM-TT. */
export function baueHeute(texte: ReadonlyMap<string, string>, heute: string): HeuteDaten {
  const notizen = [...texte].map(([pfad, text]) => liesNotiz(pfad, text)).sort((a, b) => a.pfad.localeCompare(b.pfad, 'de'))

  const tage = notizen
    .flatMap((notiz) => {
      const datum = tagesdatum(notiz.pfad)
      return datum && datum <= heute ? [{ datum, notiz }] : []
    })
    .sort((a, b) => b.datum.localeCompare(a.datum))

  // Neueste Tagesnotiz, in der noch etwas offen ist. Eine frisch angelegte leere Notiz zählt dadurch nicht.
  // Der eigene Merker aus der letzten Woche geht vor, auch wenn heute schon eine neue Aufgabe dazukam.
  const suche = (liste: typeof tage, finde: (n: Notiz) => Aufgabe | undefined): Aufgabe | null => {
    for (const { notiz } of liste) {
      const a = finde(notiz)
      if (a) return a
    }
    return null
  }
  const weitermachen =
    suche(tage.slice(0, 7), (n) => liesAufgaben(n.pfad, n.zeilen).find((a) => istOffen(a) && weitermuster.test(a.text))) ??
    suche(tage, (n) => tagesaufgaben(n).find(istOffen))

  const grenze = ausIso(heute)
  grenze.setDate(grenze.getDate() - 7)
  const tagesgruppen = tage.map(({ datum, notiz }) => ({
    datum,
    name: t('heute.tagesnotizVom', { tag: kurz(datum) }),
    pfad: notiz.pfad,
    aufgaben: tagesaufgaben(notiz)
  }))

  const gruppen: Aufgabengruppe[] = [
    ...tagesgruppen.filter((g) => g.datum >= isoTag(grenze)),
    ...aktivePlugins().flatMap((p) => p.gruppen?.(notizen, heute) ?? []),
    ...notizen
      .filter((n) => inInbox(n.pfad))
      .map((n) => ({ name: t('heute.inbox', { name: anzeigename(n.pfad) }), pfad: n.pfad, aufgaben: liesAufgaben(n.pfad, n.zeilen) }))
  ]

  const nichtLeer = (g: Aufgabengruppe): boolean => g.aufgaben.length > 0
  const zuSpaet = (a: Aufgabe): boolean => (liesFaelligkeit(a.text)?.tag ?? heute) < heute
  const ueberfaellig = notizen
    .filter((n) => !!tagesdatum(n.pfad) || inInbox(n.pfad) || (istProjekt(n.pfad) && ['', 'aktiv'].includes(liesZustand(n.wert('status')))))
    .map((n) => ({
      name: tagesdatum(n.pfad) ? t('heute.tagesnotizVom', { tag: kurz(tagesdatum(n.pfad)) }) : istProjekt(n.pfad) ? projektname(n.pfad) : anzeigename(n.pfad),
      pfad: n.pfad,
      aufgaben: (tagesdatum(n.pfad) ? tagesaufgaben(n) : liesAufgaben(n.pfad, n.zeilen)).filter((a) => istOffen(a) && zuSpaet(a))
    }))
    .filter(nichtLeer)
  // Was oben als überfällig steht, kommt darunter nicht noch einmal.
  const ohneSpaete = (g: Aufgabengruppe): Aufgabengruppe => ({ ...g, aufgaben: g.aufgaben.filter((a) => a.erledigt || !ueberfaellig.some((u) => u.pfad === a.pfad && u.aufgaben.some((b) => b.zeile === a.zeile))) })
  return {
    weitermachen,
    ueberfaellig,
    gruppen: gruppen.map(ohneSpaete).filter(nichtLeer),
    aeltere: tagesgruppen.filter((g) => g.datum < isoTag(grenze)).map(ohneSpaete).filter(nichtLeer)
  }
}
