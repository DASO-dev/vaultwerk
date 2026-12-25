import { istVonSelbstProjekt, STANDARD, tagebuchmuster, unter, type Aufbau, type Projektwahl } from './aufbau'
import { heisst, muster as notizmuster, notizsprache, wort } from './notizwoerter'
import { anzeigename, dateiname, normal, ordnerVon } from './pfad'
import type { Eintrag } from './schnittstelle'
import { kenntSprache, satzIn, sprachen, t } from './sprache'
import { tagesangaben, tagesformat } from './tagesformat'

/**
 * Passt das Dashboard an einen Vault an, den es noch nicht kennt. Hier wird nur geplant. Angelegt wird im Hauptprozess,
 * und auch dort kommt nur etwas dazu: Vorhandenes wird nie geändert, verschoben oder gelöscht.
 */
export const rollen = ['inbox', 'projekte', 'tagesnotizen', 'bereiche', 'ressourcen'] as const
export type Rolle = (typeof rollen)[number]
export type Ordnerwahl = Record<Rolle, string>

/** Ohne diese drei blieben Brain Dump, Projekte und Heute leer. Bereiche und Wissen sind freiwillig. */
const NOETIG: readonly Rolle[] = ['inbox', 'projekte', 'tagesnotizen']

export const brauchtEinrichtung = (hatOrdner: (pfad: string) => boolean): boolean => !NOETIG.every((r) => hatOrdner(STANDARD[r]))

const muster: Record<Rolle, RegExp> = {
  inbox: /^(inbox|eingang|posteingang|fleeting( notes)?|capture)$/i,
  projekte: /^(projekte?|projects?)$/i,
  tagesnotizen: /^(daily( ?notes?)?|dailies|tagesnotizen|tägliche notizen|journal(s|e)?|tagebuch)$/i,
  bereiche: /^(bereiche?|areas?)$/i,
  ressourcen: /^(ressourcen|resources?|wissen|knowledge|referenz(en)?|references?)$/i
}
const passtZu = (rolle: Rolle, name: string): boolean => muster[rolle].test(name) || heisst(name, `ordner.${rolle}`)

/** "02 Projekte", "2. Projekte" und "02 - Projekte" heißen alle "Projekte". */
const ohneNummer = (name: string): string => name.normalize('NFC').replace(/^\d{1,3}[\s._)-]+/, '').trim()
const tiefe = (pfad: string): number => pfad.split('/').length
const ordnerAus = (eintraege: readonly Eintrag[]): string[] =>
  eintraege.filter((e) => e.art === 'ordner').map((e) => e.pfad).sort((a, b) => tiefe(a) - tiefe(b) || a.localeCompare(b, 'de', { numeric: true }))

/** Wer seine Ordner nummeriert, bekommt auch die neuen nummeriert. */
export function neuerName(rolle: Rolle, eintraege: readonly Eintrag[], sprache = notizsprache()): string {
  if (!NOETIG.includes(rolle)) return ''
  const name = wort(`ordner.${rolle}`, {}, sprache)
  if (ordnerAus(eintraege).filter((o) => /^\d{2} [^/]+$/.test(o)).length < 2) return name
  return sprache === STANDARD.sprache ? STANDARD[rolle] : `${STANDARD[rolle].slice(0, 2)} ${name}`
}

/** Sprache des Vaults nach seinen Ordnern. sonst gilt, wenn sie nichts verraten. */
export function errateSprache(eintraege: readonly Eintrag[], sonst: string): string {
  const namen = ordnerAus(eintraege).filter((o) => tiefe(o) <= 2).map((o) => normal(ohneNummer(dateiname(o))))
  const punkte = (code: string): number =>
    rollen.filter((r) => r !== 'inbox' && satzIn(code, `ordner.${r}`).split('|').some((w) => namen.includes(normal(w.trim())))).length
  const [beste, zweite] = sprachen().map(({ code }) => ({ code, punkte: punkte(code) })).sort((a, b) => b.punkte - a.punkte)
  return beste && beste.punkte > (zweite?.punkte ?? 0) ? beste.code : sonst
}

const monat = new RegExp(`^(?:\\d{4}|\\d{1,2})?[-_. ]*(?:\\d{1,2}[-_. ]*)?(?:${['de', 'en'].flatMap((s) => (['long', 'short'] as const).flatMap((l) => Array.from({ length: 12 }, (_, m) => new Intl.DateTimeFormat(s, { month: l }).format(new Date(2026, m, 1)).replace('.', '')))).join('|')})?\\.?(?:[-_. ]*\\d{4})?$`, 'i')
/** "Daily/2026/12" gehört zu "Daily". Liegen die Jahre ganz oben im Vault, bleibt der Ordner, wie er ist. */
function ohneZeitordner(ordner: string): string {
  const teile = ordner.split('/')
  while (teile.length > 1 && monat.test(teile.at(-1)!)) teile.pop()
  return teile.join('/')
}

/** Findet vorhandene Ordner für jede Aufgabe. Für die nötigen steht sonst der Name da, unter dem sie neu entstehen. */
export function schlageVor(eintraege: readonly Eintrag[], sprache = notizsprache()): Ordnerwahl {
  const ordner = ordnerAus(eintraege)
  const wahl = Object.fromEntries(rollen.map((r) => [r, neuerName(r, eintraege, sprache)])) as Ordnerwahl
  const vergeben = new Set<string>()
  for (const r of rollen) {
    const treffer = ordner.find((o) => tiefe(o) <= 2 && !vergeben.has(o) && passtZu(r, ohneNummer(dateiname(o))))
    if (!treffer) continue
    wahl[r] = treffer
    vergeben.add(treffer)
  }
  // Tagesnotizen verraten sich auch durch ihre Namen, egal wie der Ordner heißt.
  const eigenes = tagesformat()
  const istTag = (name: string): boolean => /^\d{4}-\d{2}-\d{2}\.md$/.test(name) || (eigenes?.teile === 1 && !!eigenes.lies(name.replace(/\.md$/i, '')))
  const tage = new Map<string, number>()
  for (const { pfad } of eintraege) {
    const ort = istTag(dateiname(pfad)) ? ohneZeitordner(ordnerVon(pfad)) : ''
    if (ort) tage.set(ort, (tage.get(ort) ?? 0) + 1)
  }
  const [meiste] = [...tage].sort((a, b) => b[1] - a[1])
  if (meiste && meiste[1] >= 3 && !tage.has(wahl.tagesnotizen) && !vergeben.has(meiste[0])) wahl.tagesnotizen = meiste[0]
  // Am sichersten ist der Ordner, den Obsidian selbst nimmt.
  const inObsidian = tagesangaben().ordner
  if (inObsidian && ordner.includes(inObsidian) && !rollen.some((r) => r !== 'tagesnotizen' && wahl[r] === inObsidian)) wahl.tagesnotizen = inObsidian
  return wahl
}

/** Ordner, die sich für eine Aufgabe auswählen lassen */
export const waehlbar = (eintraege: readonly Eintrag[]): string[] => ordnerAus(eintraege).filter((o) => tiefe(o) <= 3)

export interface Kandidat extends Projektwahl {
  /** Kennung für die Auswahl: der Ordner, bei einzelnen Notizen die Notiz */
  id: string
  name: string
  notizen: number
  /** Die Hauptnotiz fehlt und würde angelegt. */
  neu: boolean
  /** Im Projektordner, wird also ohne Auswahl erkannt */
  vonSelbst: boolean
  /** Liegt im Projektordner, auch wenn er nicht von selbst erkannt wird */
  imProjektordner: boolean
}

const keinProjekt = new RegExp(`(^|/)(Tagebuch|${notizmuster('notiz.projektvorlagen')})(/|$)`, 'i')
const hauptnamen = ['readme', 'index', '_index', 'übersicht', 'overview', 'moc']

/** Notiz, die den Ordner beschreibt. Leer, wenn keine eindeutig ist */
function hauptnotiz(ordner: string, notizen: readonly string[]): string {
  const direkt = notizen.filter((n) => ordnerVon(n) === ordner)
  const heisst = (name: string): string | undefined => direkt.find((n) => normal(anzeigename(n)) === name)
  return heisst(normal(dateiname(ordner))) ?? hauptnamen.map(heisst).find(Boolean) ?? (direkt.length === 1 ? direkt[0]! : '')
}

/** Alles, was ein Projekt sein könnte: Ordner mit Notizen und einzelne Notizen */
export function kandidaten(eintraege: readonly Eintrag[], wahl: Ordnerwahl): Kandidat[] {
  const keine = [wahl.inbox, wahl.tagesnotizen]
  const taugt = (pfad: string): boolean => !keine.some((o) => o && (pfad === o || unter(pfad, o))) && !keinProjekt.test(pfad) && !tagebuchmuster.test(pfad)
  const notizen = eintraege.filter((e) => e.art === 'notiz' && taugt(e.pfad)).map((e) => e.pfad)
  const anzahl = new Map<string, number>()
  for (const n of notizen) {
    for (let o = ordnerVon(n); o; o = ordnerVon(o)) anzahl.set(o, (anzahl.get(o) ?? 0) + 1)
  }
  const a: Aufbau = { ...wahl, sprache: '', weitere: [], ohne: [] }
  const wurzeln = [wahl.projekte, wahl.bereiche, wahl.ressourcen]
  const ordner = ordnerAus(eintraege).filter(
    (o) => taugt(o) && anzahl.has(o) && !wurzeln.includes(o) && (tiefe(o) <= 2 || wurzeln.some((w) => unter(o, w)?.length === 1))
  )
  const belegt = new Set<string>()
  const ausOrdnern = ordner.map((o): Kandidat => {
    const gefunden = hauptnotiz(o, notizen)
    const notiz = gefunden || `${o}/${dateiname(o)}.md`
    belegt.add(notiz)
    return {
      id: o, ordner: o, notiz, name: dateiname(o), notizen: anzahl.get(o)!, neu: !gefunden,
      vonSelbst: !!gefunden && istVonSelbstProjekt(notiz, a),
      imProjektordner: unter(o, wahl.projekte)?.length === 1
    }
  })
  const einzeln = notizen
    .filter((n) => !belegt.has(n))
    .map((n): Kandidat => ({ id: n, ordner: '', notiz: n, name: anzeigename(n), notizen: 1, neu: false, vonSelbst: istVonSelbstProjekt(n, a), imProjektordner: unter(n, wahl.projekte)?.length === 1 }))
  return [...ausOrdnern, ...einzeln]
}

/** Was beim Öffnen der Auswahl angehakt ist */
export function vorausgewaehlt(liste: readonly Kandidat[], bisher: Aufbau | null): string[] {
  if (!bisher) return liste.filter((k) => k.imProjektordner).map((k) => k.id)
  return liste.filter((k) => bisher.weitere.some((w) => w.notiz === k.notiz && w.ordner === k.ordner) || (k.vonSelbst && !bisher.ohne.includes(k.notiz))).map((k) => k.id)
}

export interface Einrichtungswunsch {
  /** Sprache neuer Notizen */
  sprache: string
  ordner: Ordnerwahl
  /** Kennungen der ausgewählten Kandidaten */
  projekte: string[]
  /** Alle Kennungen, die zur Auswahl standen. Was erst danach dazukam, hat niemand abgewählt. */
  gezeigt?: string[]
  /** Nichts anlegen, nur die Notizen zeigen */
  nurNotizen: boolean
}

export interface Einrichtungsplan {
  aufbau: Aufbau
  ordner: string[]
  notizen: { pfad: string; text: string }[]
}

export const neueHauptnotiz = (name: string, sprache = notizsprache()): string => {
  const w = (s: Parameters<typeof wort>[0]): string => wort(s, {}, sprache)
  return `---\ntags: [${w('notiz.markeProjekt')}]\nstatus: ${w('notiz.aktiv')}\n---\n\n# ${name}\n\n## ${w('notiz.ziel')}\n\n## ${w('notiz.naechsteSchritte')}\n`
}

/** Ab der Wurzel, ohne Punkte am Anfang und ohne Zeichen, die in Links stören */
export const erlaubterOrdner = (pfad: string): boolean =>
  pfad.length <= 200 && pfad.split('/').every((t) => !!t && t === t.trim() && !t.startsWith('.') && !/[\\:*?"<>|#^[\]\p{Cc}]/u.test(t))

/** Wirft mit einem lesbaren Satz, wenn die Auswahl nicht zusammenpasst. */
export function planeEinrichtung(eintraege: readonly Eintrag[], { ordner: wahl, projekte, gezeigt, nurNotizen, sprache }: Einrichtungswunsch): Einrichtungsplan {
  const da = new Map(eintraege.map((e) => [normal(e.pfad), e]))
  const gibtEs = (pfad: string): boolean => da.get(normal(pfad))?.art === 'ordner'
  const genannt = rollen.map((r) => wahl[r]).filter(Boolean)
  for (const o of genannt) {
    if (!erlaubterOrdner(o)) throw new Error(t('einrichtung.nameUngueltig', { name: o }))
    if (!gibtEs(o) && da.has(normal(o))) throw new Error(t('einrichtung.istDatei', { name: o }))
    if (!gibtEs(o) && ordnerVon(o) && !gibtEs(ordnerVon(o))) throw new Error(t('einrichtung.ordnerFehlt', { name: ordnerVon(o) }))
  }
  if (new Set(genannt.map(normal)).size !== genannt.length) throw new Error(t('einrichtung.doppelt'))
  if (nurNotizen) {
    // Vorhandenes wird trotzdem genutzt, es entsteht nur nichts Neues.
    const vorhanden = Object.fromEntries(rollen.map((r) => [r, wahl[r] && gibtEs(wahl[r]) ? wahl[r] : ''])) as Ordnerwahl
    return { aufbau: { ...vorhanden, sprache, weitere: [], ohne: [] }, ordner: [], notizen: [] }
  }
  const alle = kandidaten(eintraege, wahl)
  const gewaehlt = new Set(projekte)
  const drin = alle.filter((k) => gewaehlt.has(k.id))
  return {
    aufbau: {
      ...wahl,
      sprache,
      // Der genauere Ordner zuerst, damit ein Projekt in einem Projekt seine Notizen behält.
      weitere: drin.filter((k) => !k.vonSelbst).map(({ notiz, ordner }) => ({ notiz, ordner })).sort((a, b) => b.ordner.length - a.ordner.length),
      ohne: alle.filter((k) => k.vonSelbst && !gewaehlt.has(k.id) && (gezeigt?.includes(k.id) ?? true)).map((k) => k.notiz)
    },
    ordner: genannt.filter((o) => !gibtEs(o)),
    notizen: drin.filter((k) => k.neu).map((k) => ({ pfad: k.notiz, text: neueHauptnotiz(k.name, sprache) }))
  }
}

/** Liest einen gemerkten Aufbau. null, wenn er beschädigt ist */
export function liesAufbau(roh: unknown): Aufbau | null {
  const r = roh as Partial<Record<keyof Aufbau, unknown>> | null
  if (!r || typeof r !== 'object') return null
  const wahl = {} as Ordnerwahl
  for (const rolle of rollen) {
    const o = r[rolle]
    if (typeof o !== 'string' || (o && !erlaubterOrdner(o))) return null
    wahl[rolle] = o
  }
  const weitere = (Array.isArray(r.weitere) ? r.weitere : []).filter(
    (w: Partial<Projektwahl> | null): w is Projektwahl => typeof w?.notiz === 'string' && typeof w.ordner === 'string' && (!w.ordner || w.notiz.startsWith(`${w.ordner}/`))
  )
  // Vor 1.25.0 gab es nur deutsche Notizen.
  const sprache = typeof r.sprache === 'string' && kenntSprache(r.sprache) ? r.sprache : STANDARD.sprache
  return { ...wahl, sprache, weitere: weitere.map(({ notiz, ordner }) => ({ notiz, ordner })), ohne: (Array.isArray(r.ohne) ? r.ohne : []).filter((o): o is string => typeof o === 'string') }
}
