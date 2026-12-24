/**
 * Ein Gehirn aus Formeln: zwei Hälften mit Windungen, Kleinhirn und Hirnstamm.
 * x zeigt nach rechts, y nach oben, z nach vorn. Alles ist fest berechnet, ohne Zufall und ohne fremdes 3D-Modell.
 */
export type Vektor = [number, number, number]

/** Fester Zufall: dieselbe Zahl ergibt immer dasselbe. */
export function streue(saat: number): () => number {
  let s = saat >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const tafel = ((): Uint8Array => {
  const zufall = streue(7)
  const p = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1))
    ;[p[i], p[j]] = [p[j]!, p[i]!]
  }
  return Uint8Array.from([...p, ...p])
})()

const weich = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10)
const misch = (a: number, b: number, t: number): number => a + (b - a) * t
function steigung(h: number, x: number, y: number, z: number): number {
  const u = (h & 15) < 8 ? x : y
  const v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v)
}

/** Weiches Rauschen zwischen etwa -1 und 1 */
export function rauschen(x: number, y: number, z: number): number {
  const [X, Y, Z] = [Math.floor(x) & 255, Math.floor(y) & 255, Math.floor(z) & 255]
  const [a, b, c] = [x - Math.floor(x), y - Math.floor(y), z - Math.floor(z)]
  const [u, v, w] = [weich(a), weich(b), weich(c)]
  const t = (i: number): number => tafel[i]!
  const [A, B] = [t(X) + Y, t(X + 1) + Y]
  const [AA, AB, BA, BB] = [t(A) + Z, t(A + 1) + Z, t(B) + Z, t(B + 1) + Z]
  return misch(
    misch(
      misch(steigung(t(AA), a, b, c), steigung(t(BA), a - 1, b, c), u),
      misch(steigung(t(AB), a, b - 1, c), steigung(t(BB), a - 1, b - 1, c), u),
      v
    ),
    misch(
      misch(steigung(t(AA + 1), a, b, c - 1), steigung(t(BA + 1), a - 1, b, c - 1), u),
      misch(steigung(t(AB + 1), a, b - 1, c - 1), steigung(t(BB + 1), a - 1, b - 1, c - 1), u),
      v
    ),
    w
  )
}

const glocke = (d: number, breite: number): number => Math.exp(-(d * d) / (breite * breite))

/** Tiefe der Furchen, 0 auf den Windungen und 1 ganz unten. Die Nulllinien des Rauschens ergeben die Schlängel. */
function furche(x: number, y: number, z: number): number {
  const v = 0.55
  const wx = x + v * rauschen(x * 1.7 + 9.1, y * 1.7, z * 1.7)
  const wy = y + v * rauschen(x * 1.7, y * 1.7 + 4.7, z * 1.7)
  const wz = z + v * rauschen(x * 1.7, y * 1.7, z * 1.7 + 2.3)
  const grob = glocke(rauschen(wx * 3.7, wy * 3.7, wz * 3.1), 0.12)
  const fein = glocke(rauschen(wx * 6.4 + 20, wy * 6.4, wz * 5.6), 0.1)
  return Math.min(1, grob + 0.5 * fein)
}

/** Punkt auf der Oberfläche einer Gehirnhälfte. d ist eine Richtung der Länge 1, seite -1 links und 1 rechts. */
export function rinde(d: Vektor, seite: -1 | 1): { ort: Vektor; furche: number } {
  const [dx, dy, dz] = d
  const aussen = dx * seite
  let x = dx * 0.47
  let y = dy * 0.54
  let z = dz * 0.92
  // Innen liegen die Hälften flach aneinander.
  if (aussen < 0) x *= 0.42
  // Vorn und hinten schmaler, unten flacher
  const ende = Math.abs(dz) ** 3
  x *= 1 - 0.24 * ende
  y *= dz > 0 ? 1 - 0.22 * ende : 1 - 0.12 * ende
  if (dy < 0) y *= 0.62
  // Der Scheitel liegt etwas hinter der Mitte, die Stirn fällt sanft ab.
  if (dy > 0) y *= 1 + 0.06 * glocke(dz + 0.25, 0.6)
  // Schläfenlappen: Wulst unten außen, darüber die lange Furche
  const schlaefe = aussen > 0 ? glocke(Math.hypot(aussen - 0.75, dy + 0.5, dz - 0.22), 0.55) : 0
  x += seite * 0.09 * schlaefe
  y -= 0.17 * schlaefe
  z += 0.08 * schlaefe
  const spalt = aussen > 0.35 ? glocke(dy + 0.16 - 0.22 * (0.45 - dz), 0.075) * glocke(dz - 0.18, 0.55) : 0
  const f = Math.min(1, Math.max(furche(x + seite * 3, y, z), spalt))
  const tiefe = 1 - 0.105 * f * (aussen < -0.2 ? 0.35 : 1) - 0.05 * spalt
  return { ort: [seite * 0.245 + x * tiefe, 0.1 + y * tiefe, z * tiefe], furche: f }
}

export function kleinhirn(d: Vektor): { ort: Vektor; furche: number } {
  const [dx, dy, dz] = d
  // Feine waagerechte Lamellen statt Windungen, in der Mitte eine Kerbe
  const lamelle = Math.abs(Math.sin(dy * 17 + 1.6 * rauschen(dx * 2.2, dy * 2, dz * 2.2)))
  const f = (1 - lamelle) ** 2.2
  const kerbe = 0.14 * glocke(dx, 0.2)
  const s = 1 - 0.05 * f - kerbe
  return { ort: [dx * 0.43 * s, -0.31 + dy * 0.205 * s, -0.55 + dz * 0.29 * s], furche: f }
}

function stamm(d: Vektor): { ort: Vektor; furche: number } {
  const [dx, dy, dz] = d
  const t = (1 - dy) / 2
  const rund = Math.sqrt(Math.max(0, 1 - dy * dy)) ** 0.35
  const l = Math.hypot(dx, dz) || 1
  const weite = (0.105 - 0.035 * t + 0.035 * glocke(t - 0.32, 0.16)) * rund
  return { ort: [(dx / l) * weite, -0.16 - t * 0.74, -0.2 - t * 0.16 + (dz / l) * weite], furche: 0 }
}

export interface Netzform {
  orte: Float32Array
  /** 0 auf den Windungen, 1 in den Furchen */
  furchen: Float32Array
  dreiecke: Uint32Array
}

/** Dreiecksnetz des ganzen Gehirns. feinheit 1 ergibt rund 90 000 Punkte. */
export function baueGehirn(feinheit = 1): Netzform {
  const orte: number[] = []
  const furchen: number[] = []
  const dreiecke: number[] = []
  const flaeche = (form: (d: Vektor) => { ort: Vektor; furche: number }, laengs: number, quer: number, gespiegelt = false): void => {
    const start = orte.length / 3
    for (let i = 0; i <= quer; i++) {
      const phi = (Math.PI * i) / quer
      for (let j = 0; j <= laengs; j++) {
        const theta = (2 * Math.PI * (j % laengs)) / laengs
        // Die Pole liegen vorn und hinten, dort fällt die Enge des Netzes nicht auf.
        const p = form([Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi)])
        orte.push(...p.ort)
        furchen.push(p.furche)
        if (i === quer || j === laengs) continue
        const a = start + i * (laengs + 1) + j
        const b = a + laengs + 1
        if (gespiegelt) dreiecke.push(a, a + 1, b, a + 1, b + 1, b)
        else dreiecke.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  const n = (zahl: number): number => Math.max(8, Math.round(zahl * feinheit))
  flaeche((d) => rinde(d, -1), n(190), n(210))
  flaeche((d) => rinde(d, 1), n(190), n(210))
  flaeche(kleinhirn, n(110), n(90))
  // Der Stamm braucht die Pole oben und unten.
  flaeche(([x, y, z]) => stamm([x, z, y]), n(32), n(28), true)
  return { orte: Float32Array.from(orte), furchen: Float32Array.from(furchen), dreiecke: Uint32Array.from(dreiecke) }
}
