import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Writes index.json and the tables in README.md from everything in this folder. Run: npm run library
 * A test compares the result, so nobody can change a file without the checksum showing it.
 */
const HERE = import.meta.dirname
type Json = Record<string, unknown>

const folders = (path: string): string[] =>
  existsSync(path) ? readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []

function files(path: string, prefix = ''): string[] {
  return readdirSync(path, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .flatMap((e) => (e.isDirectory() ? files(join(path, e.name), `${prefix}${e.name}/`) : [`${prefix}${e.name}`]))
    .sort()
}
const checksums = (path: string): Record<string, string> =>
  Object.fromEntries(files(path).map((f) => [f, createHash('sha256').update(readFileSync(join(path, f))).digest('hex')]))
const json = (path: string): Json => JSON.parse(readFileSync(path, 'utf8')) as Json
/** One line from the frontmatter of SKILL.md */
const field = (text: string, name: string): string => (new RegExp(`^\\s*${name}:\\s*(.+)$`, 'm').exec(/^---\n([^]*?)\n---/.exec(text)?.[1] ?? '')?.[1] ?? '').replace(/^"(.*)"$/, '$1')

interface Skill { name: string; category: string; summary?: Record<string, string>; description: string; author: string; files: Record<string, string> }

function collect(): { plugins: { manifest: Json; files: Record<string, string> }[]; themes: Json[]; skills: Skill[] } {
  const plugins = folders(join(HERE, 'plugins')).map((id) => ({ manifest: json(join(HERE, 'plugins', id, 'plugin.json')), files: checksums(join(HERE, 'plugins', id)) }))
  const themes = readdirSync(join(HERE, 'themes')).filter((n) => n.endsWith('.json')).sort().map((n) => json(join(HERE, 'themes', n)))
  // Short texts for people. The description in SKILL.md is for Claude and stays English.
  const summaries = json(join(HERE, 'skills', 'summaries.json')) as Record<string, Record<string, string>>
  const skills = folders(join(HERE, 'skills')).map((name): Skill => {
    const text = readFileSync(join(HERE, 'skills', name, 'SKILL.md'), 'utf8')
    return { name, category: field(text, 'category'), ...(summaries[name] ? { summary: summaries[name] } : {}), description: field(text, 'description'), author: field(text, 'author'), files: checksums(join(HERE, 'skills', name)) }
  })
  return { plugins, themes, skills }
}

export const buildIndex = (): string => `${JSON.stringify({ format: 1, ...collect() }, null, 2)}\n`

const english = (text: unknown): string => (typeof text === 'string' ? text : String((text as Json)?.['en'] ?? ''))
const table = (head: string[], rows: string[][]): string => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')

/** Everything between the two markers is generated, the rest is written by hand. */
export function buildReadme(): string {
  const { plugins, themes, skills } = collect()
  const access: Record<string, string> = { 'notes.read': 'reads notes', 'notes.write': 'changes notes' }
  const list = [
    `## Plugins (${plugins.length})`,
    table(['Plugin', 'What it does', 'Access'], plugins.map(({ manifest: m }) => [`[${english(m['name'])}](plugins/${String(m['id'])})`, english(m['description']), (m['permissions'] as string[]).map((p) => access[p] ?? p).join(', ') || 'none'])),
    `## Skills (${skills.length})`,
    table(['Skill', 'What it does', 'Category'], skills.map((s) => [`[${s.name}](skills/${s.name}/SKILL.md)`, s.summary?.['en'] ?? s.description, s.category])),
    `## Themes (${themes.length})`,
    table(['Theme', 'Author'], themes.map((x) => [`[${english(x['name'])}](themes/${String(x['id'])}.json)`, String(x['author'] ?? '')]))
  ].join('\n\n')
  const text = readFileSync(join(HERE, 'README.md'), 'utf8')
  return text.replace(/(<!-- list -->\n)[^]*(<!-- \/list -->)/, (_, a: string, b: string) => `${a}\n${list}\n\n${b}`)
}

if (process.argv[1] === import.meta.filename) {
  const index = buildIndex()
  writeFileSync(join(HERE, 'index.json'), index)
  writeFileSync(join(HERE, 'README.md'), buildReadme())
  const { plugins, themes, skills } = JSON.parse(index) as Record<string, unknown[]>
  console.log(`index.json: ${plugins!.length} plugins, ${themes!.length} themes, ${skills!.length} skills`)
}
