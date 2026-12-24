import { readFileSync, renameSync } from 'node:fs'
import { basename } from 'node:path'

type Melde = (dateien: string[]) => void
let gefunden: string[] = []
let melde: Melde | null = null
let uhr: NodeJS.Timeout | null = null

const sage = (): void => {
  if (!melde || !gefunden.length) return
  // Kurz sammeln, damit bei mehreren Dateien nur eine Meldung kommt.
  uhr ??= setTimeout(() => {
    uhr = null
    const alle = gefunden
    gefunden = []
    melde?.(alle)
  }, 1000)
}

/** Wer Bescheid sagt, sobald es ein Fenster gibt. Was vorher auffiel, kommt gleich danach. */
export function beiBeschaedigtem(rueckruf: Melde): void {
  melde = rueckruf
  sage()
}

/** Legt eine beschädigte Einstellungsdatei beiseite, damit das nächste Speichern sie nicht überschreibt. */
export function legeBeiseite(datei: string): void {
  const ziel = `${datei}.beschaedigt-${Date.now()}`
  renameSync(datei, ziel)
  console.error('Beschädigte Einstellungen', basename(ziel))
  gefunden.push(ziel)
  sage()
}

/** Kleine JSON-Datei ohne Warten. undefined, wenn sie fehlt, nicht lesbar oder beschädigt ist */
export function liesJsonDatei(datei: string): unknown {
  let text: string
  try {
    text = readFileSync(datei, 'utf8')
  } catch {
    return undefined
  }
  try {
    return JSON.parse(text)
  } catch {
    legeBeiseite(datei)
    return undefined
  }
}
