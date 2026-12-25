import type { Linkfund } from '../shared/vonlink'
import { liesGithubLink } from '../shared/vonlink'
import { t } from '../shared/sprache'
import type { Hole } from './bibliothek'

export interface Linkdatei {
  pfad: string
  daten: Uint8Array
}
export type Linkergebnis = { art: 'gefunden'; name: string; dateien: Linkdatei[] } | { art: 'auswahl'; funde: Linkfund[] }

interface Baumeintrag {
  path: string
  type: string
  mode: string
  size?: number
}
const GRENZE = { dateien: 100, groesse: 5_000_000, funde: 200 }

/**
 * Lädt einen Ordner aus einem öffentlichen Repository, erkannt an einer Datei darin (SKILL.md oder plugin.json).
 * Alles kommt aus demselben Commit, und nur von GitHub. Ausgeführt oder gespeichert wird hier nichts.
 * @param gewaehlt Pfad aus einer früheren Auswahl, null beim ersten Mal
 */
export async function ladeVonLink(eingabe: string, kennzeichen: string, gewaehlt: string | null, hole: Hole | null): Promise<Linkergebnis> {
  const ziel = liesGithubLink(eingabe)
  if (!ziel) throw new Error(t('link.keinGithub'))
  if (!hole) throw new Error(t('link.netz'))
  const { besitzer, ablage, stand } = ziel
  const frage = async (weg: string): Promise<Record<string, unknown>> => {
    const daten = await hole(`https://api.github.com/repos/${besitzer}/${ablage}/${weg}`, 20_000_000).catch((e: Error) => {
      const antwort = /Antwort (\d+)/.exec(e.message)?.[1]
      throw new Error(t(antwort === '404' || antwort === '422' ? 'link.nichtDa' : antwort === '403' || antwort === '429' ? 'link.zuOft' : 'link.netz'))
    })
    return JSON.parse(Buffer.from(daten).toString('utf8')) as Record<string, unknown>
  }
  const commit = String((await frage(`commits/${encodeURIComponent(stand || 'HEAD')}`))['sha'])
  if (!/^[0-9a-f]{40,64}$/.test(commit)) throw new Error(t('link.nichtDa'))
  const baum = ((await frage(`git/trees/${commit}?recursive=1`))['tree'] ?? []) as Baumeintrag[]

  const unter = (pfad: string, ordner: string): boolean => !ordner || pfad.startsWith(`${ordner}/`)
  const suche = gewaehlt ?? ziel.pfad
  const ordner = baum
    .filter((e) => e.type === 'blob' && e.path.split('/').at(-1) === kennzeichen && unter(e.path, suche))
    .map((e) => e.path.split('/').slice(0, -1).join('/'))
  if (!ordner.length) throw new Error(t('link.nichtsDrin', { datei: kennzeichen }))
  // Liegt es genau an der genannten Stelle, zählt nur das, auch wenn darunter noch andere liegen.
  const genau = ordner.includes(suche) && (gewaehlt !== null || suche !== '' || ordner.length === 1) ? suche : ordner.length === 1 ? ordner[0]! : null
  if (genau === null) {
    return { art: 'auswahl', funde: ordner.slice(0, GRENZE.funde).map((pfad) => ({ name: pfad.split('/').at(-1) || ablage, pfad })).sort((a, b) => a.name.localeCompare(b.name)) }
  }

  const eintraege = baum.filter((e) => e.type !== 'tree' && unter(e.path, genau) && !e.path.slice(genau ? genau.length + 1 : 0).split('/').some((x) => x.startsWith('.')))
  if (eintraege.some((e) => e.type !== 'blob' || e.mode === '120000')) throw new Error(t('link.verweis'))
  if (eintraege.length > GRENZE.dateien || eintraege.reduce((n, e) => n + (e.size ?? 0), 0) > GRENZE.groesse) throw new Error(t('link.zuGross'))
  const dateien = await Promise.all(
    eintraege.map(async (e) => ({
      pfad: genau ? e.path.slice(genau.length + 1) : e.path,
      daten: await hole(`https://raw.githubusercontent.com/${besitzer}/${ablage}/${commit}/${e.path.split('/').map(encodeURIComponent).join('/')}`, GRENZE.groesse).catch(() => {
        throw new Error(t('link.netz'))
      })
    }))
  )
  return { art: 'gefunden', name: genau.split('/').at(-1) || ablage, dateien }
}
