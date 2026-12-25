import { readFileSync, writeFileSync } from 'node:fs'

/**
 * Stellt in Electron ab, was nur Entwickler brauchen: als Node starten, Startangaben für Node und den Debugger beim
 * Start. Sonst könnte ein anderes Programm die Freigaben von Vaultwerk mitbenutzen. Muss vor dem Signieren laufen.
 * Aufruf: node paket/schalter.mts <Electron Framework>
 */
const MARKE = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'
const AUS = { 0: 'RunAsNode', 2: 'NodeOptions', 3: 'NodeCliInspect' }

const datei = process.argv[2]!
const daten = readFileSync(datei)
const stelle = daten.indexOf(MARKE)
if (stelle < 0 || daten.indexOf(MARKE, stelle + 1) >= 0) throw new Error('Schalter nicht eindeutig gefunden')
const [fassung, anzahl] = [daten[stelle + MARKE.length], daten[stelle + MARKE.length + 1]!]
if (fassung !== 1) throw new Error(`Unbekannte Fassung ${fassung}`)
for (const [nr, name] of Object.entries(AUS)) {
  if (Number(nr) >= anzahl) throw new Error(`${name} fehlt`)
  daten[stelle + MARKE.length + 2 + Number(nr)] = '0'.charCodeAt(0)
}
writeFileSync(datei, daten)
