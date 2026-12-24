import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'

/**
 * Baut aus demo/de und demo/en frische Vaults mit erfundenen Notizen. Alle Tage zählen ab heute, damit die Startseite
 * immer gefüllt ist: @-1@ wird zu gestern (JJJJ-MM-TT), auch in Dateinamen.
 * Aufruf: npm run demo
 */
const MARKE = '.demo-vault'
const HIER = import.meta.dirname

const zwei = (n: number): string => String(n).padStart(2, '0')
function tag(heute: string, abstand: number): string {
  const [jahr = 0, monat = 1, t = 1] = heute.split('-').map(Number)
  const d = new Date(jahr, monat - 1, t + abstand)
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
}
export const fuelle = (text: string, heute: string, code = ''): string =>
  text.replace(/@([+-]\d+)@/g, (_, n: string) => tag(heute, Number(n))).replaceAll('@CODE@', code)

/** Löscht nur, was dieses Skript selbst angelegt hat. */
function leere(ziel: string): void {
  if (existsSync(ziel) && !existsSync(join(ziel, MARKE))) throw new Error(`${ziel} ist kein Demo-Ordner und bleibt unverändert.`)
  rmSync(ziel, { recursive: true, force: true })
  mkdirSync(ziel, { recursive: true })
  writeFileSync(join(ziel, MARKE), 'Wird bei jedem "npm run demo" neu gebaut.\n')
}

export function baueVault(ziel: string, heute: string, code = '~/Developer', sprache: 'de' | 'en' = 'de'): void {
  leere(ziel)
  cpSync(join(HIER, sprache), ziel, { recursive: true })
  for (const e of readdirSync(ziel, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || !e.name.endsWith('.md')) continue
    const alt = join(e.parentPath, e.name)
    const text = readFileSync(alt, 'utf8')
    writeFileSync(alt, fuelle(text, heute, code))
    const neu = join(e.parentPath, fuelle(e.name, heute))
    if (neu !== alt) renameSync(alt, neu)
    // Zuletzt geändert am jüngsten Tag, der in der Notiz steht. Sonst sähe im Graph alles neu aus.
    const tage = [...text.matchAll(/@-(\d+)@/g)].map((t) => Number(t[1]))
    const wann = new Date(`${tag(heute, -Math.min(...(tage.length ? tage : [60])))}T18:00:00`)
    utimesSync(neu, wann, wann)
  }
  // Daran erkennt Obsidian einen Vault.
  mkdirSync(join(ziel, '.obsidian'))
  writeFileSync(join(ziel, '.obsidian/app.json'), '{}\n')
}

interface Beispielcode {
  ordner: string
  /** Tage ab heute, Datei, Inhalt, Satz */
  schritte: [number, string, string, string][]
  /** Noch nicht gespeicherte Datei */
  offen: [string, string]
}

/** Kleiner Code-Ordner mit Git-Verlauf */
function baueCode(ziel: string, heute: string, { ordner, schritte, offen }: Beispielcode): void {
  const app = join(ziel, ordner)
  mkdirSync(app)
  const wer = { NAME: 'Mika Sommer', EMAIL: 'mika@example.com' }
  const git = (wann: string, ...befehl: string[]): void =>
    void execFileSync('/usr/bin/git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...befehl], {
      cwd: app,
      env: {
        PATH: process.env['PATH'], HOME: process.env['HOME'],
        GIT_AUTHOR_NAME: wer.NAME, GIT_AUTHOR_EMAIL: wer.EMAIL, GIT_AUTHOR_DATE: wann,
        GIT_COMMITTER_NAME: wer.NAME, GIT_COMMITTER_EMAIL: wer.EMAIL, GIT_COMMITTER_DATE: wann
      }
    })
  git('', 'init', '-q', '-b', 'main')
  for (const [abstand, datei, inhalt, satz] of schritte) {
    writeFileSync(join(app, datei), inhalt)
    git('', 'add', datei)
    git(`${tag(heute, abstand)}T18:20:00`, 'commit', '-q', '-m', satz)
  }
  writeFileSync(join(app, offen[0]), offen[1])
}

const deutsch: Beispielcode = {
  ordner: 'rezepte-app',
  schritte: [
    [-24, 'README.md', '# Rezepte App\n\nSchlägt aus den Vorräten ein Rezept vor.\n', 'Projekt angelegt'],
    [-17, 'rezepte.ts', 'export interface Rezept {\n  name: string\n  zutaten: string[]\n}\n', 'Rezepte aus Textdateien lesen'],
    [-10, 'liste.ts', "import type { Rezept } from './rezepte'\n\nexport const namen = (alle: Rezept[]): string[] => alle.map((r) => r.name).sort()\n", 'Liste mit allen Rezepten'],
    [-3, 'vorraete.ts', 'export const vorraete = new Map<string, number>()\n', 'Vorräte eintragen und löschen'],
    [-2, 'mengen.ts', "export const inGramm = (menge: string): number => {\n  const [zahl = '0', einheit] = menge.replace(',', '.').split(' ')\n  return Number(zahl) * (einheit === 'kg' ? 1000 : 1)\n}\n", 'Komma in Mengen richtig lesen']
  ],
  offen: ['einkauf.ts', '// Einkaufsliste, noch nicht fertig\n']
}
const englisch: Beispielcode = {
  ordner: 'recipe-app',
  schritte: [
    [-24, 'README.md', '# Recipe App\n\nSuggests a recipe from your pantry.\n', 'Start the project'],
    [-17, 'recipes.ts', 'export interface Recipe {\n  name: string\n  ingredients: string[]\n}\n', 'Read recipes from text files'],
    [-10, 'list.ts', "import type { Recipe } from './recipes'\n\nexport const names = (all: Recipe[]): string[] => all.map((r) => r.name).sort()\n", 'Show a list of all recipes'],
    [-3, 'pantry.ts', 'export const pantry = new Map<string, number>()\n', 'Add and remove pantry items'],
    [-2, 'amounts.ts', "export const inGrams = (amount: string): number => {\n  const [value = '0', unit] = amount.split(' ')\n  return Number(value) * (unit === 'kg' ? 1000 : 1)\n}\n", 'Read decimals correctly']
  ],
  offen: ['shopping.ts', '// Shopping list, not finished yet\n']
}

if (import.meta.main) {
  const wurzel = resolve(HIER, '..')
  const jetzt = new Date()
  const heute = `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`
  const code = join(wurzel, 'demo-code')
  const kurz = code.startsWith(homedir() + sep) ? `~${code.slice(homedir().length)}` : code
  baueVault(join(wurzel, 'demo-vault'), heute, kurz)
  baueVault(join(wurzel, 'demo-vault-en'), heute, kurz, 'en')
  leere(code)
  baueCode(code, heute, deutsch)
  baueCode(code, heute, englisch)
  console.log(`Demo-Vaults für ${heute} gebaut`)
}
