import { inInbox, unter, aufbau } from './aufbau'
import { textzeilen } from './aufgaben'
import { kleinhirn, rinde, streue, type Vektor } from './gehirn'
import { themaVon, type Themenart } from './graph'
import { verweise, type Aufloesung } from './links'
import { anzeigename, dateiname, ordnerVon, normal } from './pfad'
import { lesbar } from './suche'
import { t } from './sprache'

/** alltag: Tagesnotizen, Inbox und Kontext. Sie sitzen im Kleinhirn. */
export type Zellart = Themenart | 'alltag'

export interface Zelle {
  pfad: string
  name: string
  /** Zum Beispiel "Ausbildung" oder "Tagesnotizen" */
  thema: string
  art: Zellart
  geaendert: number
  ort: Vektor
}

export interface Bahn {
  /** Notiz, in der der Link steht, und Notiz, auf die er zeigt. Nummern der Zellen */
  von: number
  nach: number
  zeile: string
}

export interface Hirn {
  zellen: Zelle[]
  bahnen: Bahn[]
  /** Bahnen jeder Zelle */
  anschluss: number[][]
  themen: { name: string; art: Zellart; zellen: number[]; mitte: Vektor }[]
}

const alltag: [(pfad: string) => boolean, () => string][] = [
  [(pfad) => !!unter(pfad, aufbau().tagesnotizen), () => t('gehirn.tagesnotizen')],
  [inInbox, () => t('gehirn.inbox')],
  [(pfad) => !!unter(pfad, '00 Kontext') || !!unter(pfad, '00 Context'), () => t('gehirn.kontext')]
]
const reihenfolge: Zellart[] = ['projekt', 'bereich', 'wissen', 'alltag']

/**
 * Jede Notiz wird eine Zelle. Vorn liegen die Projekte, in der Mitte die Bereiche, hinten das Wissen, im Kleinhirn der
 * Alltag. Notizen aus demselben Ordner sitzen beieinander.
 */
export function baueHirn(
  texte: ReadonlyMap<string, string>,
  geaendert: (pfad: string) => number,
  aufloesen: (ziel: string) => Aufloesung
): Hirn {
  const alleNamen = new Set([...texte.keys()].map(normal))
  const gibt = (notiz: string): boolean => alleNamen.has(normal(notiz))
  const roh = [...texte.keys()].flatMap((pfad) => {
    const t = themaVon(pfad, gibt)
    const a = alltag.find(([passt]) => passt(pfad))
    if (!t && !a) return []
    return [{ pfad, name: anzeigename(dateiname(pfad)), thema: t?.name ?? a![1](), art: (t?.art ?? 'alltag') as Zellart, gegend: t ? `${t.id}\n${ordnerVon(pfad)}` : a![1]() }]
  })
  roh.sort((a, b) => reihenfolge.indexOf(a.art) - reihenfolge.indexOf(b.art) || a.gegend.localeCompare(b.gegend, 'de', { numeric: true }) || a.pfad.localeCompare(b.pfad, 'de'))

  const gegenden = [...new Set(roh.filter((z) => z.art !== 'alltag').map((z) => z.gegend))]
  const zufall = streue(42)
  const wackel = (): number => zufall() + zufall() + zufall() - 1.5
  const zellen = roh.map(({ gegend, ...z }): Zelle => {
    let ort: Vektor
    if (z.art === 'alltag') {
      const d: Vektor = [wackel(), wackel(), wackel()]
      const l = Math.hypot(...d) || 1
      const tief = 0.55 + 0.4 * zufall()
      const p = kleinhirn([d[0] / l, d[1] / l, d[2] / l]).ort
      ort = [p[0] * tief, -0.31 + (p[1] + 0.31) * tief, -0.55 + (p[2] + 0.55) * tief]
    } else {
      // Von der Stirn nach hinten aufgereiht, dabei gleichmäßig um die Längsachse verteilt
      const i = gegenden.indexOf(gegend)
      const vorn = 1 - (2 * (i + 0.5)) / gegenden.length
      const w = i * 2.399963 + 0.7
      const quer = Math.sqrt(1 - vorn * vorn)
      const anzahl = roh.filter((x) => x.gegend === gegend).length
      const weite = 0.2 + 0.055 * Math.sqrt(anzahl)
      const d: Vektor = [Math.cos(w) * quer + wackel() * weite, Math.sin(w) * quer * 0.9 + 0.12 + wackel() * weite, vorn + wackel() * weite * 0.7]
      const l = Math.hypot(...d) || 1
      const seite = d[0] < 0 ? -1 : 1
      const p = rinde([d[0] / l, d[1] / l, d[2] / l], seite).ort
      const tief = 0.62 + 0.33 * Math.cbrt(zufall())
      ort = [seite * 0.05 + (p[0] - seite * 0.05) * tief, 0.08 + (p[1] - 0.08) * tief, p[2] * tief]
    }
    return { ...z, geaendert: geaendert(z.pfad), ort }
  })

  const nummer = new Map(zellen.map((z, i) => [z.pfad, i]))
  const bahnen: Bahn[] = []
  const gesehen = new Set<string>()
  zellen.forEach(({ pfad }, von) => {
    for (const zeile of textzeilen(texte.get(pfad)!)) {
      for (const ziel of verweise(zeile, pfad, aufloesen)) {
        const nach = nummer.get(ziel)
        if (nach === undefined || nach === von || gesehen.has(`${von} ${nach}`)) continue
        gesehen.add(`${von} ${nach}`)
        bahnen.push({ von, nach, zeile: lesbar(zeile) })
      }
    }
  })
  const anschluss: number[][] = zellen.map(() => [])
  bahnen.forEach((b, i) => {
    anschluss[b.von]!.push(i)
    anschluss[b.nach]!.push(i)
  })

  // Bereich und Wissen heißen manchmal gleich.
  const doppelt = new Set(zellen.filter((z) => z.art !== 'wissen').map((z) => z.thema))
  for (const z of zellen) if (z.art === 'wissen' && doppelt.has(z.thema)) z.thema = t('graph.nameWissen', { name: z.thema })
  const namen = [...new Map(zellen.map((z) => [`${z.art}\n${z.thema}`, z])).values()]
  const themen = namen.map(({ thema, art }) => {
    const eigene = zellen.flatMap((z, i) => (z.thema === thema && z.art === art ? [i] : []))
    const mitte = [0, 1, 2].map((a) => eigene.reduce((n, i) => n + zellen[i]!.ort[a]!, 0) / eigene.length) as Vektor
    return { name: thema, art, zellen: eigene, mitte }
  })
  return { zellen, bahnen, anschluss, themen }
}

export interface Welle {
  /** Stufe jeder Zelle: 0 die gewählte, 1 direkt verbunden. -1 wird nicht erreicht */
  stufen: number[]
  /** Bahnen in der Reihenfolge des Signals. gegen: Der Link zeigt andersherum, das Signal kommt also herein. */
  wege: { bahn: number; stufe: number; gegen: boolean }[]
}

/** Über Zellen mit so vielen Bahnen läuft das Signal nicht weiter, sonst leuchtet sofort alles. */
const KNOTENPUNKT = 22

/** Wie sich ein Signal von einer Notiz über die Links ausbreitet */
export function breiteAus(hirn: Hirn, start: number, tiefe = 3): Welle {
  const stufen = hirn.zellen.map(() => -1)
  const wege: Welle['wege'] = []
  const benutzt = new Set<number>()
  if (!hirn.zellen[start]) return { stufen, wege }
  stufen[start] = 0
  let rand = [start]
  for (let stufe = 0; stufe < tiefe && rand.length; stufe++) {
    const naechste: number[] = []
    for (const zelle of rand) {
      if (stufe > 0 && (hirn.anschluss[zelle]!.length > KNOTENPUNKT || hirn.zellen[zelle]!.art === 'alltag')) continue
      for (const nr of hirn.anschluss[zelle]!) {
        if (benutzt.has(nr)) continue
        const b = hirn.bahnen[nr]!
        const andere = b.von === zelle ? b.nach : b.von
        // Rückwege zu schon Erreichtem würden das Bild nur füllen.
        if (stufen[andere] !== -1 && stufen[andere]! <= stufe) continue
        benutzt.add(nr)
        wege.push({ bahn: nr, stufe, gegen: b.nach === zelle })
        if (stufen[andere] === -1) {
          stufen[andere] = stufe + 1
          naechste.push(andere)
        }
      }
    }
    rand = naechste
  }
  return { stufen, wege }
}

/** Reihenfolge der letzten Bearbeitung, 0 für die älteste und 1 für die neueste Notiz */
export function verlauf(hirn: Hirn): { rang: number[]; zeiten: number[] } {
  const folge = hirn.zellen.map((z, i) => [z.geaendert, i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const rang = hirn.zellen.map(() => 0)
  folge.forEach(([, i], r) => (rang[i] = folge.length > 1 ? r / (folge.length - 1) : 1))
  return { rang, zeiten: folge.map(([zeit]) => zeit) }
}
