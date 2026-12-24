import { spawn, execFile } from 'node:child_process'
import { access, mkdir, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { baueFrage, baueSchema, einsortierAnweisung, pruefeAntwort, type Ziel } from '../shared/einsortieren'
import { graphAnweisung, pruefeVorschlaege, type Themenart } from '../shared/graph'
import type { Claudestand, Entwurfsergebnis, Sortierergebnis, Vorschlagsergebnis } from '../shared/schnittstelle'
import { baueEntwurfsfrage, ENTWURF_SCHEMA, entwurfsAnweisung, liesAntworten, pruefeEntwurf } from '../shared/vorlagenbau'
import { t } from '../shared/sprache'

const ORTE = [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']
/** Länger wartet niemand auf eine Antwort im Chat. */
const GEDULD = 90_000

let programm: string | null = null

/** Aus dem Programme-Ordner gestartet kennt die App den Suchpfad der Shell nicht. */
export async function findeClaude(): Promise<string | null> {
  if (programm) return programm
  for (const ort of ORTE) {
    const pfad = join(ort, 'claude')
    if (await access(pfad, constants.X_OK).then(() => true, () => false)) return (programm = pfad)
  }
  const gefunden = await new Promise<string>((fertig) =>
    execFile('/bin/zsh', ['-ilc', 'command -v claude'], { timeout: 8000 }, (_, aus) => fertig(String(aus).trim().split('\n').at(-1) ?? ''))
  )
  return gefunden.startsWith('/') ? (programm = gefunden) : null
}

export const umgebung = (): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: [...ORTE, process.env['PATH'] ?? '', '/usr/bin', '/bin'].join(delimiter)
})

/** Ordnet Fehlermeldungen von Claude Code einem verständlichen Satz zu. */
export function deuteFehler(text: string): string {
  if (/log ?in|authenticat|api key|oauth|401/i.test(text)) return t('claude.abgemeldet')
  if (/limit|quota|429|overloaded|529/i.test(text)) return t('claude.kontingent')
  if (/network|connect|fetch failed|ENOTFOUND|ECONN|offline|timed? ?out/i.test(text)) return t('claude.keinNetz')
  return t('claude.unklar')
}

/**
 * Lässt Claude eine Nachricht aufteilen. Claude läuft ohne Werkzeuge, ohne eigene Einstellungen und in einem leeren
 * Ordner: Es kann nichts lesen, nichts ändern und nichts starten, nur antworten.
 */
export async function sortiere(
  nachricht: unknown,
  ziele: readonly Ziel[],
  heute: string,
  ordner: string,
  beispiel?: string
): Promise<Sortierergebnis> {
  const text = typeof nachricht === 'string' ? nachricht.trim() : ''
  if (!text) return { art: 'fehler', text: t('claude.leer') }
  if (text.length > 20_000) return { art: 'fehler', text: t('claude.zuViel') }
  const antwort = await frage({ anweisung: einsortierAnweisung(), schema: baueSchema(ziele), eingabe: baueFrage(ziele, text, heute) }, ordner, beispiel)
  if (antwort.art === 'fehler') return antwort
  const gedanken = pruefeAntwort(antwort.daten, ziele)
  return gedanken.length ? { art: 'fertig', gedanken } : { art: 'fehler', text: t('claude.nichtsZuSortieren') }
}

interface Thema {
  id: string
  name: string
  art: Themenart
  beschreibung: string
}

/** Sucht Paare von Themen, die zusammengehören. Claude sieht nur Namen und Kurzbeschreibungen. */
export async function schlageVor(
  themen: readonly Thema[],
  verbunden: readonly [string, string][],
  ordner: string,
  beispiel?: string
): Promise<Vorschlagsergebnis> {
  if (!Array.isArray(themen) || themen.length < 2 || themen.length > 80) return { art: 'fehler', text: t('claude.zweiThemen') }
  const ids = themen.map((t) => t.id)
  const nummer = (id: string): string => `T${ids.indexOf(id) + 1}`
  const paare = verbunden.filter(([a, b]) => ids.includes(a) && ids.includes(b))
  const eingabe = [
    t('anweisung.themen'),
    ...themen.map((x) => `${nummer(x.id)} ${x.art} ${t('anweisung.name', { name: x.name })}${x.beschreibung && `: ${x.beschreibung}`}`),
    '',
    t('anweisung.schonVerbunden', { paare: paare.map(([a, b]) => `${nummer(a)}-${nummer(b)}`).join(', ') || t('anweisung.nichts') })
  ].join('\n')
  const kennung = { type: 'string', enum: ids.map(nummer) }
  const schema = {
    type: 'object',
    additionalProperties: false,
    required: ['paare'],
    properties: {
      paare: {
        type: 'array',
        items: { type: 'object', additionalProperties: false, required: ['a', 'b', 'grund'], properties: { a: kennung, b: kennung, grund: { type: 'string' } } }
      }
    }
  }
  const antwort = await frage({ anweisung: graphAnweisung(), schema, eingabe }, ordner, beispiel)
  if (antwort.art === 'fehler') return antwort
  return { art: 'fertig', vorschlaege: pruefeVorschlaege(antwort.daten, ids, new Set(paare.map((p) => [...p].sort().join('\n')))) }
}

/** Fragt nur, ob jemand angemeldet ist. Name und Adresse des Kontos bleiben hier. */
export function deuteStand(ausgabe: string): Claudestand {
  try {
    const { loggedIn } = JSON.parse(ausgabe) as { loggedIn?: unknown }
    return loggedIn === true ? 'bereit' : loggedIn === false ? 'abgemeldet' : 'unklar'
  } catch {
    return 'unklar'
  }
}

export async function liesClaudestand(): Promise<Claudestand> {
  const claude = await findeClaude()
  if (!claude) return 'fehlt'
  // Ohne Anmeldung endet der Befehl mit einem Fehler, die Antwort steht trotzdem in der Ausgabe.
  return new Promise((fertig) => execFile(claude, ['auth', 'status'], { timeout: 15_000, env: umgebung() }, (_, aus) => fertig(deuteStand(String(aus)))))
}

/** Leer, wenn Claude geantwortet hat, sonst der Grund */
export async function probiere(ordner: string, beispiel?: string): Promise<string> {
  const schema = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } }
  const antwort = await frage({ anweisung: t('anweisung.probe'), schema, eingabe: t('anweisung.probeEingabe') }, ordner, beispiel)
  return antwort.art === 'fehler' ? antwort.text : ''
}

/** Claude sieht nur die Antworten aus dem Fragebogen und den eigenen Entwurf. */
export async function entwirf(antworten: unknown, entwurf: unknown, hinweis: unknown, ordner: string, beispiel?: string): Promise<Entwurfsergebnis> {
  const a = liesAntworten(antworten)
  if (!a.name) return { art: 'fehler', text: t('claude.wofuerFehlt') }
  const bisher = entwurf ? pruefeEntwurf(entwurf, a) : null
  const antwort = await frage(
    { anweisung: entwurfsAnweisung(), schema: ENTWURF_SCHEMA, eingabe: baueEntwurfsfrage(a, bisher, typeof hinweis === 'string' ? hinweis.slice(0, 2000) : '') },
    ordner,
    beispiel
  )
  if (antwort.art === 'fehler') return antwort
  const neu = pruefeEntwurf(antwort.daten, a)
  return neu ? { art: 'fertig', entwurf: neu } : { art: 'fehler', text: t('claude.keinEntwurf') }
}

interface Auftrag {
  anweisung: string
  schema: object
  eingabe: string
}

async function frage(
  auftrag: Auftrag,
  ordner: string,
  beispiel?: string
): Promise<{ art: 'antwort'; daten: unknown } | { art: 'fehler'; text: string }> {
  // Nur für Prüfungen: eine feste Antwort statt Claude
  const roh = beispiel ? await readFile(beispiel, 'utf8') : await rufe(auftrag, ordner)
  if (roh === null) return { art: 'fehler', text: t('claude.nichtDa') }
  try {
    const antwort = JSON.parse(roh) as { is_error?: boolean; result?: string; structured_output?: unknown }
    if (antwort.is_error) return { art: 'fehler', text: deuteFehler(String(antwort.result)) }
    return { art: 'antwort', daten: antwort.structured_output }
  } catch {
    return { art: 'fehler', text: deuteFehler(roh) }
  }
}

async function rufe({ anweisung, schema, eingabe }: Auftrag, ordner: string): Promise<string | null> {
  const claude = await findeClaude()
  if (!claude) return null
  await mkdir(ordner, { recursive: true })
  const argumente = [
    '-p',
    '--safe-mode',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--tools',
    '',
    '--model',
    'sonnet',
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(schema),
    '--system-prompt',
    anweisung
  ]
  return new Promise((fertig) => {
    const kind = spawn(claude, argumente, {
      cwd: ordner,
      env: umgebung(),
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: GEDULD
    })
    let aus = ''
    let fehler = ''
    // Mit setEncoding wartet ein Umlaut, der genau zwischen zwei Stücken liegt, auf seine zweite Hälfte.
    kind.stdout.setEncoding('utf8').on('data', (d: string) => (aus += d))
    kind.stderr.setEncoding('utf8').on('data', (d: string) => (fehler += d))
    kind.on('error', (e) => fertig(e.message))
    kind.on('close', (_, signal) => fertig(aus.trim() || fehler || (signal ? 'timeout' : 'leer')))
    // Beendet sich Claude sofort, ist die Leitung schon zu. Der Grund steht dann in der Ausgabe.
    kind.stdin.on('error', () => undefined)
    kind.stdin.end(eingabe)
  })
}
