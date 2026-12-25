import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Ablagefach } from '../src/main/einstellungen'
import { liesSkillordner, Skills } from '../src/main/skills'
import { istSkillAn, mitSkill, skillbeschreibung } from '../src/shared/skills'

const SKILL = '---\nname: probe\ndescription: Macht etwas.\n---\nInhalt\n'
let o = ''
let weg: string[] = []
const code = (): string => join(o, 'code')
const lies = (p: string): unknown => JSON.parse(readFileSync(join(o, p), 'utf8'))
const lege = (p: string, text = SKILL): void => {
  mkdirSync(join(o, p, '..'), { recursive: true })
  writeFileSync(join(o, p), text)
}
const baue = (): Skills =>
  new Skills({ claude: join(o, 'claude'), fach: new Ablagefach(join(o, 'e.json')), papierkorb: (p) => Promise.resolve(void (weg.push(p), rmSync(p, { recursive: true }))) })

beforeEach(() => {
  o = realpathSync(mkdtempSync(join(tmpdir(), 'skills-test-')))
  weg = []
  mkdirSync(code())
  lege('claude/skills/deutsch/SKILL.md')
  lege('claude/skills/englisch/SKILL.md')
})
afterEach(() => rmSync(o, { recursive: true }))

describe('Beschreibung', () => {
  it('versteht die üblichen Schreibweisen', () => {
    const b = (kopf: string): string => skillbeschreibung(`---\nname: x\n${kopf}\nmetadata:\n  a: b\n---\n`)
    expect([b('description: Kurz'), b('description: "Mit \\"Zitat\\""'), b("description: 'Es''s'"), b('description: >-\n  Zwei\n  Zeilen'), b('description: Lang\n  geht weiter')]).toEqual(['Kurz', 'Mit "Zitat"', "Es's", 'Zwei Zeilen', 'Lang geht weiter'])
    expect([b('x: y'), skillbeschreibung('ohne Kopf')]).toEqual(['', ''])
  })
})

describe('Schalten', () => {
  it('kennt die Reihenfolge der Einstellungen', () => {
    const aus = { skillOverrides: { a: 'off' } }
    expect([istSkillAn('a'), istSkillAn('a', aus), istSkillAn('a', aus, { skillOverrides: { a: 'on' } }), istSkillAn('a', { skillOverrides: { a: 'name-only' } }), istSkillAn('a', null, { skillOverrides: 5 })]).toEqual([true, false, true, true, true])
    expect(mitSkill({ x: 1 }, 'a', false)).toEqual({ x: 1, skillOverrides: { a: 'off' } })
    expect(mitSkill({ x: 1, skillOverrides: { a: 'off' } }, 'a', true)).toEqual({ x: 1 })
    expect(mitSkill({}, 'a', true, aus)).toEqual({ skillOverrides: { a: 'on' } })
  })

  it('ändert nur das eine Projekt und lässt andere Einstellungen stehen', async () => {
    mkdirSync(join(o, 'zweites'))
    mkdirSync(join(code(), '.git/info'), { recursive: true })
    writeFileSync(join(code(), '.git/info/exclude'), '# x')
    lege('code/.claude/settings.local.json', '{"permissions":{"allow":["Bash(ls)"]},"skillOverrides":{"fremd":"name-only"}}')
    const s = baue()
    for (let i = 0; i < 2; i++) expect(await s.schalte(code(), 'deutsch', false)).toEqual({ art: 'gut' })
    expect(lies('code/.claude/settings.local.json')).toEqual({ permissions: { allow: ['Bash(ls)'] }, skillOverrides: { fremd: 'name-only', deutsch: 'off' } })
    expect(readFileSync(join(code(), '.git/info/exclude'), 'utf8')).toBe('# x\n**/.claude/settings.local.json\n')
    expect(readdirSync(join(code(), '.claude'))).toEqual(['settings.local.json'])
    const stand = async (c: string) => (await s.liste(c)).map((x) => [x.name, x.an])
    expect(await stand(code())).toEqual([['deutsch', false], ['englisch', true]])
    expect(await stand(join(o, 'zweites'))).toEqual([['deutsch', true], ['englisch', true]])
  })

  it('überschreibt keine beschädigten Einstellungen', async () => {
    lege('code/.claude/settings.local.json', '{ kaputt')
    expect((await baue().schalte(code(), 'deutsch', false)).art).toBe('fehler')
    expect(readFileSync(join(code(), '.claude/settings.local.json'), 'utf8')).toBe('{ kaputt')
    expect((await baue().schalte(code(), '../x', false)).art).toBe('fehler')
  })
})

describe('Hinzufügen', () => {
  it('schreibt genau das Gezeigte, nie über Vorhandenes, und entfernt nur Eigenes', async () => {
    lege('neu/probe/SKILL.md')
    lege('neu/probe/hilfe/mehr.md', 'Mehr')
    const s = baue()
    const inhalt = await liesSkillordner(join(o, 'neu/probe'))
    expect([inhalt.name, inhalt.beschreibung, inhalt.dateien.map((d) => d.pfad)]).toEqual(['probe', 'Macht etwas.', ['SKILL.md', 'hilfe/mehr.md']])
    expect(await s.fuegeHinzu(code(), inhalt)).toEqual({ art: 'gut' })
    expect((await s.fuegeHinzu(code(), inhalt)).art).toBe('fehler')
    expect(readFileSync(join(code(), '.claude/skills/probe/hilfe/mehr.md'), 'utf8')).toBe('Mehr')
    expect(readdirSync(join(code(), '.claude/skills'))).toEqual(['probe'])
    expect((await s.liste(code()))[0]).toEqual({ name: 'probe', beschreibung: 'Macht etwas.', ort: 'projekt', quelle: '', an: true, vonHier: true })
    expect((await s.entferne(null, 'deutsch')).art).toBe('fehler')
    expect(await s.entferne(code(), 'probe')).toEqual({ art: 'gut' })
    expect([weg, existsSync(join(code(), '.claude/skills/probe')), existsSync(join(o, 'claude/skills/deutsch'))]).toEqual([[join(code(), '.claude/skills/probe')], false, true])
  })

  it('nimmt nichts an, was man nicht prüfen kann', async () => {
    lege('neu/leer/README.md')
    lege('neu/Groß/SKILL.md')
    lege('neu/binaer/SKILL.md')
    writeFileSync(join(o, 'neu/binaer/x.bin'), Buffer.from([1, 0, 2]))
    lege('neu/link/SKILL.md')
    symlinkSync('/etc/hosts', join(o, 'neu/link/hosts'))
    for (const n of ['leer', 'Groß', 'binaer', 'link', 'fehlt']) await expect(liesSkillordner(join(o, 'neu', n)), n).rejects.toThrow()
    const s = baue()
    for (const pfad of ['../boese.md', '/tmp/x', 'a//b', '']) {
      expect((await s.fuegeHinzu(code(), { name: 'x', beschreibung: '', dateien: [{ pfad: 'SKILL.md', text: '' }, { pfad, text: '' }] })).art, pfad).toBe('fehler')
    }
    expect(existsSync(join(code(), '.claude'))).toBe(false)
  })
})

describe('Schon vorhandene', () => {
  const plugins = (wert: object): void => lege('claude/plugins/installed_plugins.json', JSON.stringify({ version: 2, plugins: wert }))
  const ort = (p: string): string => join(o, 'claude/plugins/cache', p)
  const stand = async (c: string | null) => (await baue().liste(c)).filter((x) => x.ort === 'plugin' || x.ort === 'konto').map((x) => [x.quelle, x.name, x.an])

  it('erkennt Skills aus Plugins von Claude Code und ob das Plugin an ist', async () => {
    lege('claude/plugins/cache/expo/1/skills/router/SKILL.md')
    lege('claude/plugins/cache/expo/1/skills/ohne/README.md')
    lege('claude/plugins/cache/expo/1/mehr/extra/SKILL.md')
    lege('claude/plugins/cache/expo/1/.claude-plugin/plugin.json', '{"name":"expo","skills":["./mehr/","../../../../../geheim"]}')
    lege('claude/plugins/cache/nur/1/skills/dort/SKILL.md')
    lege('geheim/boese/SKILL.md')
    lege('claude/settings.json', '{"enabledPlugins":{"expo@laden":true,"nur@laden":false}}')
    plugins({ 'expo@laden': [{ scope: 'user', installPath: ort('expo/1') }], 'nur@laden': [{ scope: 'project', projectPath: code(), installPath: ort('nur/1') }], 'fremd@x': [{ scope: 'user', installPath: join(o, 'geheim') }], 'kaputt@x': 5 })
    expect(await stand(null)).toEqual([['expo', 'extra', true], ['expo', 'router', true]])
    lege('code/.claude/settings.json', '{"enabledPlugins":{"nur@laden":true,"expo@laden":false}}')
    expect(await stand(code())).toEqual([['expo', 'extra', false], ['expo', 'router', false], ['nur', 'dort', true]])
    expect((await baue().lies(null, 'router', 'plugin', 'expo')).dateien).toEqual([{ pfad: 'SKILL.md', text: SKILL }])
    await expect(baue().lies(null, 'router', 'plugin', 'anders')).rejects.toThrow()
  })

  it('erkennt die vom Konto bei claude.ai und nimmt den neuesten Abgleich', async () => {
    lege('claude/skills/synced/alt/pdf/SKILL.md')
    lege('claude/skills/synced/neu/docx/SKILL.md')
    lege('claude/skills/synced/.bucket-neu/x/SKILL.md')
    utimesSync(join(o, 'claude/skills/synced/alt'), 1, 1)
    expect(await stand(null)).toEqual([['', 'docx', true]])
    expect((await baue().liste(null)).filter((x) => x.ort === 'alle').map((x) => x.name)).toEqual(['deutsch', 'englisch'])
    expect((await baue().entferne(null, 'docx')).art).toBe('fehler')
  })

  it('kommt ohne Claude Code oder mit beschädigten Dateien aus', async () => {
    lege('claude/plugins/installed_plugins.json', '{ kaputt')
    expect(await stand(code())).toEqual([])
    expect(await new Skills({ claude: join(o, 'nirgends'), fach: new Ablagefach(join(o, 'e.json')), papierkorb: () => Promise.resolve() }).liste(null)).toEqual([])
  })
})
