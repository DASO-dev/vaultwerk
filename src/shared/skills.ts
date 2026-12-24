/** Ein Skill für Claude Code: ein Ordner mit SKILL.md. Der Ordnername ist sein Name. */
export interface Skill {
  name: string
  beschreibung: string
  /** projekt: liegt im Code-Ordner. alle: liegt in ~/.claude/skills und gilt überall */
  ort: 'projekt' | 'alle'
  an: boolean
  /** Über die App hinzugefügt, nur dann lässt er sich hier wieder entfernen */
  vonHier: boolean
}

export interface Skilldatei {
  pfad: string
  text: string
}

/** Alles, was in einem Skill steckt, zum Ansehen vor dem Hinzufügen */
export interface Skillinhalt {
  name: string
  beschreibung: string
  dateien: Skilldatei[]
}

export type Skillergebnis = { art: 'gut' } | { art: 'fehler'; text: string }

export const SKILLNAME = /^[a-z0-9][a-z0-9-]{0,63}$/

/** Beschreibung aus dem Kopf von SKILL.md. Versteht auch Texte über mehrere Zeilen. Leer, wenn sie fehlt */
export function skillbeschreibung(text: string): string {
  const kopf = /^---\r?\n([^]*?)\r?\n---/.exec(text)?.[1]?.split(/\r?\n/) ?? []
  const i = kopf.findIndex((z) => /^description:/.test(z))
  if (i < 0) return ''
  const erste = kopf[i]!.slice('description:'.length).trim()
  const weitere: string[] = []
  for (const z of kopf.slice(i + 1)) {
    if (!/^\s+\S/.test(z) && z.trim()) break
    weitere.push(z.trim())
  }
  const roh = [/^[|>][+-]?$/.test(erste) ? '' : erste, ...weitere].join(' ').replace(/\s+/g, ' ').trim()
  const zitat = /^(["'])(.*)\1$/.exec(roh)
  return zitat ? zitat[2]!.replaceAll(zitat[1] === '"' ? '\\"' : "''", zitat[1]!) : roh
}

/** Gilt der Skill? Fehlt ein Eintrag, ist er an. Spätere Einstellungen gehen vor. */
export const istSkillAn = (name: string, ...einstellungen: readonly unknown[]): boolean => {
  const wert = einstellungen.map((e) => overridesAus(e)[name]).filter((w) => w !== undefined).at(-1)
  return wert !== 'off'
}

function overridesAus(einstellungen: unknown): Record<string, unknown> {
  const o = einstellungen && typeof einstellungen === 'object' ? (einstellungen as Record<string, unknown>)['skillOverrides'] : null
  return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : {}
}

/**
 * Neue Fassung der eigenen Projekteinstellungen von Claude Code. Alles andere darin bleibt.
 * andere: Einstellungen, die vorher gelten. Ist der Skill dort aus, braucht es hier ein ausdrückliches "on".
 */
export function mitSkill(eigene: Record<string, unknown>, name: string, an: boolean, ...andere: readonly unknown[]): Record<string, unknown> {
  const { [name]: _, ...rest } = overridesAus(eigene)
  const neu = an ? (istSkillAn(name, ...andere) ? rest : { ...rest, [name]: 'on' }) : { ...rest, [name]: 'off' }
  const { skillOverrides: __, ...ohne } = eigene
  return Object.keys(neu).length ? { ...ohne, skillOverrides: neu } : ohne
}
