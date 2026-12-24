import { hatReihenfolge, istVoll, spaltenVon, type Ebene } from './graph'

/** Ort im Raum. y zeigt nach oben. */
export interface Raumpunkt {
  x: number
  y: number
  z: number
  r: number
}

export interface Schicht {
  gruppe: string
  y: number
  radius: number
}

export interface Raum {
  orte: Map<string, Raumpunkt>
  schichten: Schicht[]
  /** Halbmesser der Kugel um alles, für den Abstand der Kamera */
  umfang: number
}

const KREIS = Math.PI * 2
/** Kürzester Weg zwischen zwei Winkeln, von -π bis π */
const abstand = (a: number, b: number): number => ((((b - a + Math.PI) % KREIS) + KREIS) % KREIS) - Math.PI

/**
 * Jede Gruppe schwebt als Ring auf ihrer eigenen Höhe. Verbundenes steht übereinander, damit die Linien kurz bleiben.
 * Ohne Zufall: Dieselben Themen stehen immer an derselben Stelle.
 */
export function ordneImRaum(ebene: Pick<Ebene, 'knoten' | 'kanten'>): Raum {
  const voll = istVoll(ebene)
  const spalten = spaltenVon(ebene.knoten)
  const nachbarn = new Map<string, [string, number][]>(ebene.knoten.map((k) => [k.id, []]))
  for (const k of ebene.kanten) {
    nachbarn.get(k.von)?.push([k.nach, k.staerke])
    nachbarn.get(k.nach)?.push([k.von, k.staerke])
  }

  const winkel = new Map<string, number>()
  spalten.forEach((s, i) => s.knoten.forEach((k, j) => winkel.set(k.id, (KREIS * (j + i * 0.5)) / s.knoten.length)))
  for (let runde = 0; runde < 14; runde++) {
    for (const s of spalten) {
      const eigene = new Set(s.knoten.map((k) => k.id))
      const wunsch = new Map(
        s.knoten.map((k) => {
          let [sx, sy] = [0, 0]
          for (const [id, g] of nachbarn.get(k.id)!) {
            if (eigene.has(id)) continue
            sx += Math.cos(winkel.get(id)!) * g
            sy += Math.sin(winkel.get(id)!) * g
          }
          return [k.id, sx || sy ? Math.atan2(sy, sx) : null]
        })
      )
      if (!hatReihenfolge(s.knoten)) {
        const lage = (id: string): number => (((wunsch.get(id) ?? winkel.get(id)!) % KREIS) + KREIS) % KREIS
        s.knoten = [...s.knoten].sort((a, b) => lage(a.id) - lage(b.id) || a.name.localeCompare(b.name, 'de', { numeric: true }))
      }
      // Die Reihenfolge steht, jetzt den ganzen Ring so drehen, dass es am besten passt.
      let beste = Infinity
      let drehung = 0
      for (let d = 0; d < 48; d++) {
        const start = (KREIS * d) / 48
        const fehler = s.knoten.reduce((n, k, j) => {
          const w = wunsch.get(k.id)
          return w === null || w === undefined ? n : n + abstand(start + (KREIS * j) / s.knoten.length, w) ** 2
        }, 0)
        if (fehler < beste - 1e-9) [beste, drehung] = [fehler, start]
      }
      s.knoten.forEach((k, j) => winkel.set(k.id, drehung + (KREIS * j) / s.knoten.length))
    }
  }

  const weite = voll ? 1.75 : 2.5
  const hoehe = voll ? 3.6 : 3.1
  const orte = new Map<string, Raumpunkt>()
  const schichten = spalten.map((s, i): Schicht => {
    const y = (((spalten.length - 1) / 2 - i) * hoehe)
    const radius = s.knoten.length === 1 ? 0 : Math.max(voll ? 2.4 : 2.9, (s.knoten.length * weite) / KREIS)
    for (const k of s.knoten) {
      const w = winkel.get(k.id)!
      const r = Math.min(voll ? 0.5 : 0.95, (voll ? 0.17 : 0.3) + Math.sqrt(k.notizen.length) * 0.055)
      orte.set(k.id, { x: Math.cos(w) * radius, y, z: Math.sin(w) * radius, r })
    }
    return { gruppe: s.gruppe, y, radius: radius + (voll ? 0.75 : 1.05) }
  })
  const umfang = Math.max(3, ...schichten.map((s) => Math.hypot(s.radius, Math.abs(s.y) + 0.6)))
  return { orte, schichten, umfang }
}
