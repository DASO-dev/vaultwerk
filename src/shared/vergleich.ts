export interface Vergleichszeile {
  text: string
  anders: boolean
}

/** Markiert in beiden Fassungen die Zeilen, die in der anderen fehlen. */
export function vergleicheZeilen(a: string, b: string): [Vergleichszeile[], Vergleichszeile[]] {
  const links = a.split('\n')
  const rechts = b.split('\n')
  let vorn = 0
  while (vorn < links.length && vorn < rechts.length && links[vorn] === rechts[vorn]) vorn++
  let hinten = 0
  const kuerzer = Math.min(links.length, rechts.length) - vorn
  while (hinten < kuerzer && links.at(-1 - hinten) === rechts.at(-1 - hinten)) hinten++

  const l = links.slice(vorn, links.length - hinten)
  const r = rechts.slice(vorn, rechts.length - hinten)
  const gleichL = new Set<number>()
  const gleichR = new Set<number>()
  // Bei sehr großen Unterschieden gilt der ganze mittlere Teil als anders.
  if (l.length * r.length <= 4_000_000) {
    const breite = r.length + 1
    const laenge = new Uint32Array((l.length + 1) * breite)
    for (let i = l.length - 1; i >= 0; i--) {
      for (let j = r.length - 1; j >= 0; j--) {
        laenge[i * breite + j] =
          l[i] === r[j]
            ? laenge[(i + 1) * breite + j + 1]! + 1
            : Math.max(laenge[(i + 1) * breite + j]!, laenge[i * breite + j + 1]!)
      }
    }
    for (let i = 0, j = 0; i < l.length && j < r.length; ) {
      if (l[i] === r[j]) {
        gleichL.add(i++)
        gleichR.add(j++)
      } else if (laenge[(i + 1) * breite + j]! >= laenge[i * breite + j + 1]!) i++
      else j++
    }
  }
  const markiere = (zeilen: string[], mitte: number, gleich: Set<number>): Vergleichszeile[] =>
    zeilen.map((text, i) => ({ text, anders: i >= vorn && i < vorn + mitte && !gleich.has(i - vorn) }))
  return [markiere(links, l.length, gleichL), markiere(rechts, r.length, gleichR)]
}
