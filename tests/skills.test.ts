import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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
    expect((await s.liste(code()))[0]).toEqual({ name: 'probe', beschreibung: 'Macht etwas.', ort: 'projekt', an: true, vonHier: true })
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
