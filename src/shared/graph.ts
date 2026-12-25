import { liesAbschnitte, textzeilen } from './aufgaben'
import { aufbau, istProjekt, projektname, inVorlagen, unter } from './aufbau'
import { liesNotiz } from './heute'
import { verweise, wikilinkMuster, type Aufloesung } from './links'
import { bedeutet, liesZustand } from './notizwoerter'
import { anzeigename, dateiname, normal, ordnerVon } from './pfad'
import { lesbar } from './suche'
import { anweisungIn, sprache, t } from './sprache'

/**
 * Graph der Themen statt aller einzelnen Notizen.
 * - Oben stehen Projekte, Bereiche und Wissen. Wer eines öffnet, sieht dessen Teile.
 * - Pflichtlinks auf Kontext und Übersichten zählen nicht, sie verbinden alles mit allem.
 * - Zu jeder Verbindung gehören die Stellen, aus denen sie stammt.
 */
export type Themenart = 'bereich' | 'projekt' | 'wissen'

export interface Knoten {
  /** Pfad des Ordners oder der Notiz */
  id: string
  name: string
  art: Themenart
  /** Spalte, in der der Knoten steht, zum Beispiel "Projekte" oder "Wochen" */
  gruppe: string
  notizen: string[]
  /** Notiz, die das Thema beschreibt. Leer bei Ordnern ohne eigene Notiz */
  haupt: string
  geaendert: number
  /** Lässt sich öffnen, weil mehrere Teile darin liegen */
  hatTeile: boolean
  /** Gehört nicht zum geöffneten Thema, ist aber damit verbunden */
  aussen?: boolean
}

export interface Grund {
  /** text: im Fließtext verlinkt. liste: nur unter "Verknüpfungen". erwaehnt: Name fällt, ist aber nicht verlinkt */
  art: 'text' | 'liste' | 'erwaehnt'
  /** Notiz, in der es steht */
  pfad: string
  zeile: string
}

export interface Kante {
  von: string
  nach: string
  staerke: number
  gruende: Grund[]
}

export interface Ebene {
  /** Leer bei der Übersicht */
  pfad: string
  name: string
  knoten: Knoten[]
  kanten: Kante[]
  /** So viele Teile passen nicht mehr ins Bild */
  weggelassen: number
}

/** Mehr Knoten lassen sich nicht mehr lesen. */
const HOECHSTENS = 26

interface Link {
  von: string
  nach: string
  grund: Grund
}

export interface Netz {
  notizen: Map<string, { geaendert: number }>
  /** Lösungen und andere Beiblätter gehören zu ihrem Blatt */
  gehoertZu: Map<string, string>
  links: Link[]
  /** Themen der Übersicht mit ihren Suchbegriffen */
  themen: { id: string; art: Themenart; name: string }[]
}

/** gibt: Kennt der Vault diese Notiz? Ein Ordner ohne eigene Projektnotiz ist kein Projekt, genau wie in der Projektliste. */
export const themaVon = (pfad: string, gibt: (notiz: string) => boolean = () => true): { id: string; art: Themenart; name: string } | null => {
  const { projekte, bereiche, ressourcen, inbox, tagesnotizen, weitere } = aufbau()
  // Übernommene Projekte dürfen überall liegen und gehen vor.
  const wahl = weitere.find((w) => pfad === w.notiz || (w.ordner && pfad.startsWith(`${w.ordner}/`)))
  if (wahl) return { id: wahl.ordner || wahl.notiz, art: 'projekt', name: projektname(wahl.notiz) }
  const p = unter(pfad, projekte)
  if (p) {
    if (p.length === 1) return istProjekt(pfad) ? { id: `${projekte}/${p[0]}`, art: 'projekt', name: anzeigename(p[0]!) } : null
    const haupt = `${projekte}/${p[0]}/${p[0]}.md`
    return { id: `${projekte}/${p[0]}`, art: gibt(haupt) && istProjekt(haupt) ? 'projekt' : 'wissen', name: p[0]! }
  }
  const b = unter(pfad, bereiche)
  if (b) return b.length > 1 ? { id: `${bereiche}/${b[0]}`, art: 'bereich', name: b[0]! } : null
  const r = unter(pfad, ressourcen)
  if (r) return r.length > 1 ? { id: `${ressourcen}/${r[0]}`, art: 'wissen', name: r[0]! } : null
  // Ohne eigene Ordner für Bereiche und Wissen ist jeder andere Ordner oben ein Thema.
  if (bereiche || ressourcen || unter(pfad, inbox) || unter(pfad, tagesnotizen) || inVorlagen(pfad)) return null
  const oben = pfad.split('/')
  return oben.length > 1 ? { id: oben[0]!, art: 'wissen', name: oben[0]! } : null
}

/** Nur Namen aus mehreren Wörtern sind eindeutig genug. "Ausbildung" kommt auch in der Fahrschule vor. */
function begriffe(name: string): string[] {
  return name.split(/[&,]/).map((t) => t.trim()).filter((t) => /\S\s+\S/.test(t))
}

const alsMuster = (begriff: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])${begriff.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s-]+')}(?![\\p{L}\\p{N}])`, 'iu')

/** Liest einmal alles, was die Ansichten brauchen. */
export function baueNetz(
  texte: ReadonlyMap<string, string>,
  geaendert: (pfad: string) => number,
  aufloesen: (ziel: string) => Aufloesung
): Netz {
  const alleNamen = new Set([...texte.keys()].map(normal))
  const gibt = (notiz: string): boolean => alleNamen.has(normal(notiz))
  const notizen = new Map<string, { geaendert: number }>()
  const themen = new Map<string, { id: string; art: Themenart; name: string }>()
  for (const [pfad, text] of texte) {
    const t = themaVon(pfad, gibt)
    if (!t) continue
    if (istProjekt(pfad) && liesZustand(liesNotiz(pfad, text).wert('status')) === 'abgeschlossen') continue
    notizen.set(pfad, { geaendert: geaendert(pfad) })
    themen.set(t.id, t)
  }

  const nachName = new Map([...notizen.keys()].map((p) => [normal(anzeigename(p)), p]))
  const gehoertZu = new Map<string, string>()
  for (const pfad of notizen.keys()) {
    const blatt = /^(.*\S)\s+Lösung(?:en)?$/i.exec(anzeigename(pfad).normalize('NFC'))?.[1]
    const ziel = blatt && nachName.get(normal(blatt))
    if (ziel && ziel !== pfad) gehoertZu.set(pfad, ziel)
  }

  const muster = [...themen.values()].flatMap((t) => begriffe(t.name).map((b) => ({ id: t.id, muster: alsMuster(b) })))
  const links: Link[] = []
  for (const [pfad, text] of texte) {
    if (!notizen.has(pfad)) continue
    const eigenes = themaVon(pfad)!.id
    const zeilen = textzeilen(text)
    const liste = new Set<number>()
    for (const a of liesAbschnitte(zeilen)) {
      if (bedeutet(a.titel, 'Verknüpfungen')) for (let i = a.von; i < a.bis; i++) liste.add(i)
    }
    zeilen.forEach((roh, i) => {
      if (!roh.trim()) return
      const zeile = lesbar(roh)
      const verlinkt = new Set<string>()
      for (const nach of verweise(roh, pfad, aufloesen)) {
        if (!notizen.has(nach) || nach === pfad) continue
        verlinkt.add(nach)
        links.push({ von: pfad, nach, grund: { art: liste.has(i) ? 'liste' : 'text', pfad, zeile } })
      }
      if (liste.has(i)) return
      const ohneLinks = roh.replace(wikilinkMuster, ' ')
      for (const m of muster) {
        if (m.id === eigenes || !m.muster.test(ohneLinks)) continue
        if ([...verlinkt].some((v) => v.startsWith(`${m.id}/`) || v === m.id)) continue
        links.push({ von: pfad, nach: m.id, grund: { art: 'erwaehnt', pfad, zeile } })
      }
    })
  }
  return { notizen, gehoertZu, links, themen: [...themen.values()] }
}

const spalte = (art: Themenart): string => t(({ bereich: 'graph.bereiche', projekt: 'graph.projekte', wissen: 'graph.wissen' } as const)[art])
const liegtIn = (pfad: string, ordner: string): boolean => pfad === ordner || pfad.startsWith(`${ordner}/`)
/** Notiz, die so heißt wie ihr Ordner */
const istOrdnernotiz = (pfad: string): boolean => normal(anzeigename(pfad)) === normal(dateiname(ordnerVon(pfad)))
/** "03 Lösungen" oder "Wochen" ohne Nummer davor */
const lesename = (name: string): string => anzeigename(name).replace(/^\d{2} (?=\p{L})/u, '')

function alsKnoten(netz: Netz, id: string, art: Themenart, gruppe: string): Knoten {
  const notizen = [...netz.notizen.keys()].filter((p) => liegtIn(p, id))
  const eigene = notizen.filter((p) => !netz.gehoertZu.has(p))
  const haupt = netz.notizen.has(id) ? id : (notizen.find((p) => ordnerVon(p) === id && istOrdnernotiz(p)) ?? '')
  return {
    id,
    name: lesename(dateiname(id)),
    art,
    gruppe,
    notizen,
    haupt: haupt || (notizen.length === 1 ? notizen[0]! : ''),
    geaendert: Math.max(0, ...notizen.map((p) => netz.notizen.get(p)!.geaendert)),
    hatTeile: eigene.filter((p) => p !== haupt).length > 1
  }
}

/** Direkte Teile eines Ordners: Unterordner und Notizen, ohne seine eigene Notiz und ohne Beiblätter */
function teile(netz: Netz, ordner: string): string[] {
  const kinder = new Set<string>()
  for (const p of netz.notizen.keys()) {
    if (!p.startsWith(`${ordner}/`) || netz.gehoertZu.has(p)) continue
    const rest = p.slice(ordner.length + 1).split('/')
    if (rest.length === 1 && istOrdnernotiz(p)) continue
    kinder.add(`${ordner}/${rest[0]}`)
  }
  return [...kinder].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }))
}

/** Übersicht (pfad leer) oder das Innere eines Themas */
export function baueEbene(netz: Netz, pfad: string): Ebene {
  const oben = netz.themen.find((t) => liegtIn(pfad, t.id))
  let knoten: Knoten[]
  let weggelassen = 0
  if (!pfad || !oben) {
    knoten = [...netz.themen]
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .map((x) => {
        // Bereich und Wissen heißen manchmal gleich.
        const doppelt = netz.themen.some((y) => y !== x && normal(y.name) === normal(x.name))
        return { ...alsKnoten(netz, x.id, x.art, spalte(x.art)), name: doppelt && x.art === 'wissen' ? t('graph.nameWissen', { name: x.name }) : x.name }
      })
  } else {
    // Große Ordner aufklappen, solange alles lesbar bleibt. So stehen Wochen und Themen nebeneinander statt ineinander.
    let offen = teile(netz, pfad).map((id) => ({ id, gruppe: '' }))
    for (;;) {
      const ordner = offen
        .filter((o) => !netz.notizen.has(o.id))
        .map((o) => ({ ...o, kinder: teile(netz, o.id) }))
        // Nur Ordner, die weitere Ordner gliedern. Ein Ordner voller Notizen bleibt ein Punkt, bis man ihn öffnet.
        .filter((o) => offen.length === 1 || (o.kinder.length > 1 && gliedert(netz, o.kinder)))
        .filter((o) => o.kinder.length > 0 && offen.length - 1 + o.kinder.length <= HOECHSTENS)
        .sort((a, b) => b.kinder.length - a.kinder.length)[0]
      if (!ordner) break
      const stelle = offen.findIndex((o) => o.id === ordner.id)
      offen.splice(stelle, 1, ...ordner.kinder.map((id) => ({ id, gruppe: lesename(dateiname(ordner.id)) })))
    }
    if (offen.length > HOECHSTENS) {
      const grad = (id: string): number => netz.links.filter((l) => liegtIn(l.von, id) || liegtIn(l.nach, id)).length
      const wichtig = new Set([...offen].sort((a, b) => grad(b.id) - grad(a.id)).slice(0, HOECHSTENS).map((o) => o.id))
      weggelassen = offen.length - HOECHSTENS
      offen = offen.filter((o) => wichtig.has(o.id))
    }
    const gruppiert = offen.some((o) => o.gruppe)
    knoten = offen.map((o) => alsKnoten(netz, o.id, oben.art, o.gruppe || t(gruppiert ? 'graph.weitere' : 'graph.darin')))
    // Ganz unten wird interessant, womit die einzelnen Notizen draußen verbunden sind.
    if (offen.every((o) => netz.notizen.has(o.id))) knoten.push(...nachbarn(netz, knoten, pfad))
  }

  const finde = (p: string): Knoten | undefined => {
    const notiz = netz.gehoertZu.get(p) ?? p
    return knoten.find((k) => liegtIn(notiz, k.id))
  }
  const kanten = new Map<string, Kante>()
  for (const l of netz.links) {
    // Bloße Erwähnungen verbinden Themen, innerhalb eines Themas wären sie nur Rauschen.
    if (pfad && l.grund.art === 'erwaehnt') continue
    const a = finde(l.von)
    const b = finde(l.nach)
    if (!a || !b || a === b) continue
    const [von, nach] = [a.id, b.id].sort() as [string, string]
    const schluessel = `${von}\n${nach}`
    const kante = kanten.get(schluessel) ?? { von, nach, staerke: 0, gruende: [] }
    if (!kante.gruende.some((g) => g.pfad === l.grund.pfad && g.zeile === l.grund.zeile)) {
      kante.gruende.push(l.grund)
      kante.staerke += l.grund.art === 'text' ? 2 : 1
    }
    kanten.set(schluessel, kante)
  }
  const reihenfolge = { text: 0, erwaehnt: 1, liste: 2 }
  for (const k of kanten.values()) k.gruende.sort((x, y) => reihenfolge[x.art] - reihenfolge[y.art])
  return {
    pfad: oben ? pfad : '',
    name: oben ? (pfad === oben.id ? oben.name : lesename(dateiname(pfad))) : t('graph.alleThemen'),
    knoten,
    kanten: [...kanten.values()].sort((a, b) => b.staerke - a.staerke || a.von.localeCompare(b.von)),
    weggelassen
  }
}

/** Enthält der Ordner selbst wieder Ordner? */
const gliedert = (netz: Netz, kinder: readonly string[]): boolean => kinder.some((k) => !netz.notizen.has(k))

/** Verbundene Notizen außerhalb, die am stärksten verbundenen zuerst. Übersichtsnotizen verlinken alles und zählen nicht. */
function nachbarn(netz: Netz, innen: readonly Knoten[], pfad: string): Knoten[] {
  const gewicht = new Map<string, number>()
  const drin = (p: string): boolean => innen.some((k) => liegtIn(netz.gehoertZu.get(p) ?? p, k.id))
  for (const l of netz.links) {
    if (l.grund.art === 'erwaehnt') continue
    for (const [a, b] of [[l.von, l.nach], [l.nach, l.von]] as const) {
      const ziel = netz.gehoertZu.get(b) ?? b
      if (!drin(a) || liegtIn(ziel, pfad)) continue
      if (istOrdnernotiz(ziel) && gliedert(netz, teile(netz, ordnerVon(ziel)))) continue
      gewicht.set(ziel, (gewicht.get(ziel) ?? 0) + (l.grund.art === 'text' ? 2 : 1))
    }
  }
  return [...gewicht]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'de'))
    .slice(0, Math.min(14, HOECHSTENS - innen.length))
    .map(([id]) => ({ ...alsKnoten(netz, id, netz.themen.find((x) => x.id === id)?.art ?? themaVon(id)!.art, t('graph.verbundenMit')), aussen: true }))
}

export interface Punkt {
  x: number
  y: number
  r: number
  /** Wo die Beschriftung steht */
  name: 'unten' | 'links' | 'rechts'
}

/** Viele Knoten werden kleiner gezeichnet, in den äußeren Spalten steht der Name dann daneben. */
export const istVoll = (ebene: Pick<Ebene, 'knoten'>): boolean => ebene.knoten.length > 14

/** Fläche nach Zahl der Notizen, damit große Themen auffallen, ohne den Rest zu erdrücken */
const radius = (k: Knoten, voll: boolean): number =>
  Math.min(voll ? 22 : 46, (voll ? 9 : 15) + Math.sqrt(k.notizen.length) * (voll ? 2.4 : 3.4))

/** Wochen und Tage haben eine Reihenfolge, die man nicht umsortieren darf. */
const zeitlich = (k: Knoten): boolean => /^(?:Woche|TA) \d/.test(k.name)
export const hatReihenfolge = (reihe: readonly Knoten[]): boolean => reihe.filter(zeitlich).length * 2 > reihe.length

/** Von links nach rechts: erst was zeitlich läuft, zuletzt der Rest */
export function spaltenVon(knoten: readonly Knoten[]): { gruppe: string; knoten: Knoten[] }[] {
  const fest = [t('graph.bereiche'), t('graph.projekte'), t('graph.wissen'), t('graph.darin'), 'Wochen']
  const rang = (g: string, reihe: readonly Knoten[]): number =>
    g === t('graph.weitere') ? 99 : hatReihenfolge(reihe) ? -1 : fest.includes(g) ? fest.indexOf(g) : 50
  const gruppen = [...new Set(knoten.map((k) => k.gruppe))].map((gruppe) => {
    const reihe = knoten.filter((k) => k.gruppe === gruppe)
    // Was keinen Platz in der Zeit hat, kommt hinter die Tage und Wochen.
    return { gruppe, knoten: hatReihenfolge(reihe) ? [...reihe.filter(zeitlich), ...reihe.filter((k) => !zeitlich(k))] : reihe }
  })
  return gruppen.sort((a, b) => rang(a.gruppe, a.knoten) - rang(b.gruppe, b.knoten))
}

const KOPF = 44
/** Breite einer Beschriftung, die neben dem Punkt steht */
export const NAMENSBREITE = 150

/**
 * Ordnet die Knoten in Spalten an. Innerhalb einer Spalte rücken Verbundene auf gleiche Höhe, damit sich wenige
 * Linien kreuzen. Ohne Zufall: Dieselben Themen stehen immer an derselben Stelle.
 */
export function ordneAn(
  ebene: Pick<Ebene, 'knoten' | 'kanten'>,
  breite: number,
  mindestens: number
): { orte: Map<string, Punkt>; hoehe: number } {
  const voll = istVoll(ebene)
  const spalten = spaltenVon(ebene.knoten)
  const nachbarn = new Map<string, [string, number][]>(ebene.knoten.map((k) => [k.id, []]))
  for (const k of ebene.kanten) {
    nachbarn.get(k.von)?.push([k.nach, k.staerke])
    nachbarn.get(k.nach)?.push([k.von, k.staerke])
  }

  // Mehrmals zum gewichteten Mittel der Nachbarn sortieren
  const lage = new Map<string, number>()
  const merke = (reihe: readonly Knoten[]): void => reihe.forEach((k, i) => lage.set(k.id, (i + 0.5) / reihe.length))
  spalten.forEach((s) => merke(s.knoten))
  for (let runde = 0; runde < 12; runde++) {
    for (const s of spalten) {
      if (hatReihenfolge(s.knoten)) continue
      const eigene = new Set(s.knoten.map((k) => k.id))
      const mitte = new Map(
        s.knoten.map((k) => {
          const andere = nachbarn.get(k.id)!.filter(([id]) => !eigene.has(id))
          const summe = andere.reduce((n, [, g]) => n + g, 0)
          // Was allein steht, kommt nach unten.
          return [k.id, summe ? andere.reduce((n, [id, g]) => n + lage.get(id)! * g, 0) / summe : 2]
        })
      )
      s.knoten = [...s.knoten].sort((a, b) => mitte.get(a.id)! - mitte.get(b.id)! || a.name.localeCompare(b.name, 'de', { numeric: true }))
      merke(s.knoten)
    }
  }

  const nameVon = (i: number): Punkt['name'] =>
    !voll || spalten.length < 2 ? 'unten' : i === 0 ? 'links' : i === spalten.length - 1 ? 'rechts' : 'unten'
  const platz = (k: Knoten, name: Punkt['name']): number =>
    name === 'unten' ? 2 * radius(k, voll) + (voll ? 46 : 54) : Math.max(2 * radius(k, voll), 34) + 12
  const bedarf = spalten.map((s, i) => s.knoten.reduce((n, k) => n + platz(k, nameVon(i)), 0))
  const hoehe = Math.max(mindestens, KOPF + 16 + Math.max(0, ...bedarf))

  const rand = voll && spalten.length > 1 ? Math.min(NAMENSBREITE + 34, breite * 0.3) : breite / Math.max(1, spalten.length) / 2
  const orte = new Map<string, Punkt>()
  spalten.forEach((s, i) => {
    const name = nameVon(i)
    const x = spalten.length === 1 ? breite / 2 : rand + ((breite - 2 * rand) * i) / (spalten.length - 1)
    // Freien Platz verteilen, aber wenige Knoten nicht beliebig weit auseinanderziehen
    const luft = Math.min(70, (hoehe - KOPF - 16 - bedarf[i]!) / s.knoten.length)
    let y = KOPF + (hoehe - KOPF - 16 - bedarf[i]! - luft * s.knoten.length) / 2 + luft / 2
    for (const k of s.knoten) {
      const r = radius(k, voll)
      const p = platz(k, name)
      orte.set(k.id, { x, y: name === 'unten' ? y + r + 4 : y + p / 2, r, name })
      y += p + luft
    }
  })
  // Eine einzelne volle Spalte läuft in mehreren Reihen nebeneinander.
  if (spalten.length === 1 && spalten[0]!.knoten.length > 6) return imRaster(spalten[0]!.knoten, breite, mindestens, voll)
  return { orte, hoehe }
}

function imRaster(knoten: readonly Knoten[], breite: number, mindestens: number, voll: boolean): { orte: Map<string, Punkt>; hoehe: number } {
  const je = Math.max(1, Math.min(4, Math.floor(breite / 170)))
  const reihen = Math.ceil(knoten.length / je)
  const zeile = Math.max(108, Math.min(150, (mindestens - KOPF) / reihen))
  const oben = Math.max(KOPF + 10, (mindestens - reihen * zeile) / 2 + 20)
  return {
    orte: new Map(
      knoten.map((k, i) => [
        k.id,
        { x: (breite * ((i % je) + 0.5)) / je, y: oben + Math.floor(i / je) * zeile + 24, r: radius(k, voll), name: 'unten' as const }
      ])
    ),
    hoehe: Math.max(mindestens, oben + reihen * zeile + 20)
  }
}

/** Vorschlag von Claude für zwei Themen, die zusammengehören, aber nicht verlinkt sind */
export interface Vorschlag {
  von: string
  nach: string
  grund: string
}

/** Der Grund erscheint in der App, deshalb gilt ihre Sprache. */
export const graphAnweisung = (): string => anweisungIn(sprache(), 'anweisung.graph')

/** Nur Paare aus bekannten, verschiedenen und noch unverbundenen Themen */
export function pruefeVorschlaege(roh: unknown, ids: readonly string[], verbunden: ReadonlySet<string>): Vorschlag[] {
  const liste = (roh as { paare?: unknown } | null)?.paare
  if (!Array.isArray(liste)) return []
  const gesehen = new Set(verbunden)
  return liste.slice(0, 12).flatMap((p: Record<string, unknown> | null): Vorschlag[] => {
    const nummer = (w: unknown): string | undefined => (typeof w === 'string' && /^T\d+$/.test(w) ? ids[Number(w.slice(1)) - 1] : undefined)
    const [a, b] = [nummer(p?.['a']), nummer(p?.['b'])]
    const grund = typeof p?.['grund'] === 'string' ? p['grund'].replace(/\s+/g, ' ').replace(/\[\[|\]\]/g, '').trim().slice(0, 200) : ''
    if (!a || !b || a === b || !grund) return []
    const [von, nach] = [a, b].sort() as [string, string]
    if (gesehen.has(`${von}\n${nach}`)) return []
    gesehen.add(`${von}\n${nach}`)
    return [{ von, nach, grund }]
  })
}

/** Notizen, die eine Ansicht nicht zeigt, nach ihrem Ordner ganz oben. Sonst sähe es so aus, als fehlten sie im Vault. */
export function nichtDabei(alle: Iterable<string>, gezeigt: (pfad: string) => boolean): { ordner: string; anzahl: number }[] {
  const zahl = new Map<string, number>()
  for (const pfad of alle) {
    if (gezeigt(pfad)) continue
    const oben = pfad.includes('/') ? pfad.split('/')[0]! : ''
    zahl.set(oben, (zahl.get(oben) ?? 0) + 1)
  }
  return [...zahl].map(([ordner, anzahl]) => ({ ordner, anzahl })).sort((a, b) => b.anzahl - a.anzahl)
}
