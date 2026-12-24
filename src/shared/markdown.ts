export interface Eigenschaft {
  name: string
  /** Liste bei [a, b] oder eingerückten Strichen, sonst Text */
  wert: string | string[]
  /** Bereich nach dem Doppelpunkt bis zum Zeilenende */
  von: number
  bis: number
  /** false bei Formen, die sich nicht sicher in einer Zeile ändern lassen */
  aenderbar: boolean
}

export interface Kopf {
  /** Ende des Frontmatters inklusive Zeilenumbruch, 0 wenn es keins gibt */
  ende: number
  eigenschaften: Eigenschaft[]
}

function ohneAnfuehrung(roh: string): string {
  const t = roh.trim()
  if (/^'.*'$/.test(t)) return t.slice(1, -1).replaceAll("''", "'")
  if (!/^".*"$/.test(t)) return t
  try {
    return String(JSON.parse(t))
  } catch {
    return t.slice(1, -1)
  }
}

/** Liest die Eigenschaften am Anfang einer Notiz. Verändert nichts. */
export function liesKopf(text: string): Kopf {
  const treffer = /^---\r?\n(?:([\s\S]*?)\r?\n)??---[ \t]*(?:\r?\n|$)/.exec(text)
  if (!treffer) return { ende: 0, eigenschaften: [] }
  const eigenschaften: Eigenschaft[] = []
  let stelle = text.indexOf('\n') + 1
  for (const zeile of (treffer[1] ?? '').split('\n')) {
    const anfang = stelle
    stelle += zeile.length + 1
    const paar = /^([^\s:#-][^:]*):(?:[ \t]+(.*))?$/.exec(zeile.replace(/\r$/, ''))
    if (paar) {
      const roh = (paar[2] ?? '').trim()
      const liste = /^\[(.*)\]$/.exec(roh)
      const inAnfuehrung = /^(["']).*\1$/.test(roh)
      eigenschaften.push({
        name: paar[1]!.trim(),
        wert: liste ? liste[1]!.split(',').map(ohneAnfuehrung).filter(Boolean) : ohneAnfuehrung(roh),
        von: anfang + paar[1]!.length + 1,
        bis: anfang + zeile.replace(/\r$/, '').length,
        aenderbar: liste
          ? !/[[\]{}#]|(["'])[^"']*,[^"']*\1/.test(liste[1]!)
          : inAnfuehrung || !/^[[{|>&*!%@`"']|(^|\s)#/.test(roh)
      })
      continue
    }
    const letzte = eigenschaften.at(-1)
    if (letzte && zeile.trim()) {
      // Mehrzeiliger Wert
      letzte.aenderbar = false
      const punkt = /^\s*-\s+(.*)$/.exec(zeile)
      if (punkt) {
        if (!Array.isArray(letzte.wert)) letzte.wert = letzte.wert ? [letzte.wert] : []
        letzte.wert.push(ohneAnfuehrung(punkt[1]!))
      }
    }
  }
  return { ende: treffer[0].length, eigenschaften }
}

/** Schreibt einen Wert so, dass YAML ihn wieder als denselben Text liest. */
function alsYaml(wert: string, inListe = false): string {
  const heikel =
    /^[\s[\]{}|>&*!%@`"'#,?-]|:(\s|$)|\s#|\s$/.test(wert) || /[\n\t\\]/.test(wert) || (inListe && /[,[\]{}]/.test(wert))
  return heikel && !/^-?\d+([.,]\d+)?$/.test(wert) ? JSON.stringify(wert) : wert
}

/** Änderung für genau einen Wert im Frontmatter. null, wenn nichts zu tun oder es nicht sicher möglich ist. */
export function setzeEigenschaft(text: string, nummer: number, name: string, eingabe: string): Aenderung | null {
  const e = liesKopf(text).eigenschaften[nummer]
  const neu = eingabe.replace(/\s*\n\s*/g, ' ').trim()
  if (!e || e.name !== name || !e.aenderbar) return null
  if (neu === (Array.isArray(e.wert) ? e.wert.join(', ') : e.wert)) return null
  const alt = text.slice(e.von, e.bis).trim()
  let roh: string
  if (Array.isArray(e.wert)) {
    roh = `[${neu.split(',').map((t) => t.trim()).filter(Boolean).map((t) => alsYaml(t, true)).join(', ')}]`
  } else if (/^".*"$/.test(alt)) roh = JSON.stringify(neu)
  else if (/^'.*'$/.test(alt)) roh = `'${neu.replaceAll("'", "''")}'`
  else roh = alsYaml(neu)
  return { from: e.von, to: e.bis, insert: roh ? ` ${roh}` : '' }
}

/** Teilt eine Tabellenzeile an | und lässt \| in Ruhe. */
export function zerlegeTabellenzeile(zeile: string): string[] {
  const innen = zeile.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  return innen.split(/(?<!\\)\|/).map((zelle) => zelle.trim().replaceAll('\\|', '|'))
}

export interface Aenderung {
  from: number
  to: number
  insert: string
}

/** Kleinste zusammenhängende Änderung von alt nach neu. So bleiben Cursor und Scrollposition stehen. */
export function kleinsteAenderung(alt: string, neu: string): Aenderung | null {
  if (alt === neu) return null
  const kuerzer = Math.min(alt.length, neu.length)
  let vorn = 0
  while (vorn < kuerzer && alt[vorn] === neu[vorn]) vorn++
  let hinten = 0
  while (hinten < kuerzer - vorn && alt[alt.length - 1 - hinten] === neu[neu.length - 1 - hinten]) hinten++
  return { from: vorn, to: alt.length - hinten, insert: neu.slice(vorn, neu.length - hinten) }
}

/** Trägt den Code-Ordner in die Eigenschaften ein oder ersetzt ihn. Der Rest der Notiz bleibt gleich. */
export function verbindeCode(text: string, code: string): string {
  // Sonderzeichen hätten in den Eigenschaften eine eigene Bedeutung.
  const wert = /^[\p{L}\p{N}~/._ -]+$/u.test(code) && !/\s$/.test(code) ? code : JSON.stringify(code)
  const { ende, eigenschaften } = liesKopf(text)
  const alt = eigenschaften.find((e) => e.name === 'code')
  if (alt) return `${text.slice(0, alt.von)} ${wert}${text.slice(alt.bis)}`
  if (!ende) return `---\ncode: ${wert}\n---\n\n${text}`
  const schluss = text.slice(0, ende).lastIndexOf('---')
  return `${text.slice(0, schluss)}code: ${wert}\n${text.slice(schluss)}`
}
