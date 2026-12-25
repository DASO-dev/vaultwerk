import { istPluginpfad, liesManifest, liesText, PLUGINDATEIEN, type Manifest, type Uebersetzt } from './fremdplugins'
import { SKILLNAME } from './skills'
import { liesTheme, type Theme } from './themes'

/** Datei mit ihrer SHA-256-Prüfsumme */
export type Pruefliste = Record<string, string>

export interface Bibliothek {
  plugins: { manifest: Manifest; dateien: Pruefliste }[]
  themes: Theme[]
  /** kurz: für Menschen, in mehreren Sprachen. beschreibung: aus SKILL.md, für Claude */
  skills: { name: string; gruppe: string; kurz: Uebersetzt | null; beschreibung: string; autor: string; dateien: Pruefliste }[]
}

/** Bibliothek und woher sie kam. mitgeliefert: Stand beim Bauen der App, ohne Internet */
export interface Bibliotheksstand extends Bibliothek {
  quelle: 'netz' | 'mitgeliefert'
}

const SUMME = /^[0-9a-f]{64}$/
/** Skills dürfen auch Skripte enthalten. Sie werden vor dem Hinzufügen ganz gezeigt. */
const istSkillpfad = (pfad: string): boolean => pfad.length <= 200 && /^[\w][\w.-]*(?:\/[\w][\w.-]*)*$/.test(pfad) && !pfad.includes('..')

function liesPruefliste(roh: unknown, erlaubt: (pfad: string) => boolean, noetig: string): Pruefliste | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null
  const paare = Object.entries(roh)
  const gut = paare.length <= PLUGINDATEIEN && paare.every(([p, s]) => erlaubt(p) && typeof s === 'string' && SUMME.test(s)) && noetig in roh
  return gut ? (Object.fromEntries(paare) as Pruefliste) : null
}

const gruppe = (wert: unknown): string => (typeof wert === 'string' && /^[a-z]{1,20}$/.test(wert) ? wert : '')
const liste = (wert: unknown): Record<string, unknown>[] => (Array.isArray(wert) ? wert.slice(0, 1000).filter((x) => x && typeof x === 'object') : [])
const einmal = <T>(alle: T[], id: (x: T) => string): T[] => alle.filter((x, i) => alle.findIndex((y) => id(y) === id(x)) === i)

/** Liest index.json. Was nicht stimmt, fehlt einfach. null, wenn es gar keine Bibliothek ist */
export function liesBibliothek(roh: unknown): Bibliothek | null {
  if (!roh || typeof roh !== 'object' || (roh as { format?: unknown }).format !== 1) return null
  const r = roh as Record<string, unknown>
  return {
    plugins: einmal(
      liste(r['plugins']).flatMap((p) => {
        const manifest = liesManifest(p['manifest'])
        const dateien = liesPruefliste(p['files'], istPluginpfad, 'plugin.json')
        return manifest && dateien ? [{ manifest, dateien }] : []
      }),
      (p) => p.manifest.id
    ),
    themes: einmal(liste(r['themes']).flatMap((x) => liesTheme(x) ?? []), (x) => x.id),
    skills: einmal(
      liste(r['skills']).flatMap((s) => {
        const dateien = liesPruefliste(s['files'], istSkillpfad, 'SKILL.md')
        const name = s['name']
        return typeof name === 'string' && SKILLNAME.test(name) && dateien
          ? [{ name, gruppe: gruppe(s['category']), kurz: liesText(s['summary'], 300), beschreibung: String(s['description'] ?? '').slice(0, 500), autor: String(s['author'] ?? '').slice(0, 60), dateien }]
          : []
      }),
      (s) => s.name
    )
  }
}
