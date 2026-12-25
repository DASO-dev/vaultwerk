import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import '../src/plugins'
import { AlleVaults, type Vaultort } from '../src/main/alle'
import { Ablage } from '../src/main/vault/ablage'
import { aufbau, setzeAufbau, STANDARD } from '../src/shared/aufbau'
import { pluginstaende } from '../src/shared/plugins'
import { moeglicheReiter, setzeMehrereVaults } from '../src/shared/seitenleiste'

let o = ''
const lege = (p: string, text: string): void => {
  mkdirSync(dirname(join(o, p)), { recursive: true })
  writeFileSync(join(o, p), text)
}
const englisch = { ...STANDARD, inbox: '01 Inbox', projekte: 'Projects', bereiche: '', ressourcen: '', tagesnotizen: 'Daily', sprache: 'en' }
const orte = (): Vaultort[] =>
  [['haupt', 'a', STANDARD], ['zwei', 'b', englisch], ['weg', 'fehlt', STANDARD]].map(([id, name, a], i) => ({
    id: id as string, name: name as string, pfad: join(o, name as string), aktiv: i === 0, aufbau: a as typeof STANDARD, plugins: {}, ablage: new Ablage(join(o, name as string), join(o, 'backups', name as string))
  }))

beforeEach(() => {
  o = realpathSync(mkdtempSync(join(tmpdir(), 'alle-test-')))
  lege('a/05 Daily Notes/2026-12-23.md', '## Offen\n- [ ] **Hier weitermachen:** Erstes\n- [ ] Gleicher Text\n- [x] fertig\n')
  lege('a/02 Projekte/Haus/Haus.md', '---\nstatus: aktiv\n---\n## Termine\n- 2026-12-25 Bau\n## Nächste Schritte\n- [ ] Dach\n')
  lege('b/Daily/2026-12-24.md', '## Open\n- [ ] Gleicher Text\n')
  lege('b/Projects/Boat.md', '---\nstatus: active\n---\n## Next steps\n- [ ] Paint\n')
  lege('b/02 Projekte/Nein.md', '## Nächste Schritte\n- [ ] zählt hier nicht\n')
})
afterEach(() => {
  rmSync(o, { recursive: true })
  setzeAufbau(STANDARD)
  setzeMehrereVaults(false)
})

it('liest jeden Vault mit seinem eigenen Aufbau und stellt danach den offenen wieder her', async () => {
  const [a, b, weg] = await new AlleVaults(orte).lies('2026-12-24')
  expect([a!.weitermachen?.text, a!.gruppen.flatMap((g) => g.aufgaben.filter((x) => !x.erledigt).map((x) => x.text)), a!.projekte.map((p) => [p.name, p.schritt]), a!.termine.map((x) => x.titel)]).toEqual([
    '**Hier weitermachen:** Erstes', ['**Hier weitermachen:** Erstes', 'Gleicher Text'], [['Haus', 'Dach']], ['Bau']
  ])
  expect([b!.gruppen.flatMap((g) => g.aufgaben.map((x) => x.text)), b!.projekte.map((p) => [p.name, p.schritt])]).toEqual([['Gleicher Text'], [['Boat', 'Paint']]])
  // Ein fehlender Vault stört die anderen nicht.
  expect([weg!.fehler !== '', weg!.projekte]).toEqual([true, []])
  expect([aufbau(), pluginstaende()]).toEqual([STANDARD, {}])
  await expect(async () => new AlleVaults(orte).lies('gestern')).rejects.toThrow()
})

it('hakt im richtigen Vault ab und sichert dort', async () => {
  const alle = new AlleVaults(orte)
  const aufgabe = (await alle.lies('2026-12-24'))[1]!.gruppen[0]!.aufgaben[0]!
  expect(await alle.hakeAb('zwei', aufgabe.pfad, aufgabe, true)).toBe(true)
  expect(readFileSync(join(o, 'b/Daily/2026-12-24.md'), 'utf8')).toBe('## Open\n- [x] Gleicher Text\n')
  expect(readFileSync(join(o, 'a/05 Daily Notes/2026-12-23.md'), 'utf8')).toContain('- [ ] Gleicher Text')
  expect([readdirSync(join(o, 'backups')), existsSync(join(o, 'backups/b', readdirSync(join(o, 'backups/b'))[0]!, 'Daily/2026-12-24.md'))]).toEqual([['b'], true])
  // Abgehaktes bleibt dabei, damit es sich auf der Seite zurücknehmen lässt.
  expect((await alle.lies('2026-12-24'))[1]!.gruppen[0]!.aufgaben.map((x) => x.erledigt)).toEqual([true])
  expect(await alle.hakeAb('zwei', aufgabe.pfad, aufgabe, false)).toBe(true)

  expect(await alle.hakeAb('fremd', aufgabe.pfad, aufgabe, true)).toBe(false)
  expect(await alle.hakeAb('zwei', aufgabe.pfad, { ...aufgabe, kern: '- [ ] gibt es nicht' }, true)).toBe(false)
  await expect(alle.hakeAb('zwei', '../a/05 Daily Notes/2026-12-23.md', aufgabe, true)).rejects.toThrow()
})

it('zeigt den Reiter erst ab dem zweiten Vault', () => {
  expect(moeglicheReiter(() => true)).not.toContain('alle')
  setzeMehrereVaults(true)
  expect(moeglicheReiter(() => true).slice(0, 2)).toEqual(['heute', 'alle'])
})
