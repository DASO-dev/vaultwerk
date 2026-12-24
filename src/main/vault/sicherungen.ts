import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { zerlegeSicherung, type Sicherung } from '../../shared/sicherungen'
import type { GeleseneNotiz } from '../../shared/schnittstelle'
import { entschluessele } from './ablage'

/** Alle Dateien darunter. Verknüpfungen bleiben außen vor, sonst führten sie aus dem Ordner hinaus. */
async function dateien(ordner: string, unter = ''): Promise<string[]> {
  const eintraege = await readdir(join(ordner, unter), { withFileTypes: true })
  const gefunden = await Promise.all(
    eintraege.map((e) => {
      const pfad = unter ? `${unter}/${e.name}` : e.name
      return e.isDirectory() ? dateien(ordner, pfad) : e.isFile() ? [pfad] : []
    })
  )
  return gefunden.flat()
}

/** Alle aufgehobenen Stände. Liest nur Namen, keine Inhalte. */
export async function listeSicherungen(ordner: string): Promise<Sicherung[]> {
  const alle = await dateien(ordner).catch((fehler: NodeJS.ErrnoException) => {
    // Es wurde noch nie etwas gesichert.
    if (fehler.code === 'ENOENT') return []
    throw fehler
  })
  return alle.flatMap((id) => zerlegeSicherung(id) ?? [])
}

/** Nur was in der Liste steht, lässt sich lesen. So führt kein Pfad aus dem Sicherungsordner hinaus. */
export async function liesSicherung(ordner: string, id: unknown): Promise<GeleseneNotiz | null> {
  const treffer = (await listeSicherungen(ordner)).find((s) => s.id === id)
  return treffer ? entschluessele(await readFile(join(ordner, treffer.id))) : null
}
