import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SKRIPT = join(__dirname, '../install.sh')
let basis = ''
let quelle = ''
let ziel = ''

/** Kleine Attrappe statt der echten App, mit gültiger Signatur */
function baueApp(ordner: string, version: string, kennung = 'local.vaultwerk', programm = '#!/bin/sh\nexit 0\n'): string {
  const app = join(ordner, 'Vaultwerk.app')
  mkdirSync(join(app, 'Contents/MacOS'), { recursive: true })
  writeFileSync(join(app, 'Contents/MacOS/Vaultwerk'), programm)
  chmodSync(join(app, 'Contents/MacOS/Vaultwerk'), 0o755)
  writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${kennung}</string><key>CFBundleExecutable</key><string>Vaultwerk</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`)
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' })
  return app
}
function packe(app: string): void {
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--norsrc', '--noextattr', '--keepParent', app, join(quelle, 'Vaultwerk.zip')])
  writeFileSync(join(quelle, 'Vaultwerk.zip.sha256'), execFileSync('/usr/bin/shasum', ['-a', '256', 'Vaultwerk.zip'], { cwd: quelle }))
}
/** Wie beim Nutzer: Das Skript kommt über die Pipe in die Shell. */
const installiere = (umgebung: Record<string, string> = {}) => {
  const r = spawnSync('/bin/zsh', [], { input: readFileSync(SKRIPT), encoding: 'utf8', env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: basis, VAULTWERK_DIR: ziel, VAULTWERK_SOURCE: `file://${quelle}`, ...umgebung } })
  return { code: r.status, aus: r.stdout, fehler: r.stderr }
}
const version = (): string => /ShortVersionString<\/key><string>([^<]+)/.exec(readFileSync(join(ziel, 'Vaultwerk.app/Contents/Info.plist'), 'utf8'))![1]!

beforeEach(() => {
  basis = realpathSync(mkdtempSync(join(tmpdir(), 'install-test-')))
  quelle = join(basis, 'quelle')
  ziel = join(basis, 'Meine Programme')
  for (const o of [quelle, ziel, join(basis, 'neu'), join(basis, 'alt')]) mkdirSync(o)
  packe(baueApp(join(basis, 'neu'), '2.0.0'))
})
afterEach(() => rmSync(basis, { recursive: true, force: true }))

describe('install.sh', () => {
  it('installiert neu und ersetzt eine alte Version, ohne Reste zu hinterlassen', () => {
    const erst = installiere()
    expect([erst.code, version()]).toEqual([0, '2.0.0'])
    expect(erst.aus).toContain(`Vaultwerk 2.0.0 is installed in ${ziel}.`)
    rmSync(join(ziel, 'Vaultwerk.app'), { recursive: true })
    cpSync(baueApp(join(basis, 'alt'), '1.0.0'), join(ziel, 'Vaultwerk.app'), { recursive: true })
    expect([version(), installiere().code, version()]).toEqual(['1.0.0', 0, '2.0.0'])
    expect(readdirSync(ziel)).toEqual(['Vaultwerk.app'])
  })

  it('ändert nichts, wenn mit dem Download etwas nicht stimmt', () => {
    cpSync(baueApp(join(basis, 'alt'), '1.0.0'), join(ziel, 'Vaultwerk.app'), { recursive: true })
    const versuche: [string, () => void][] = [
      ['a different app', () => packe(baueApp(join(basis, 'fremd'), '9.0.0', 'com.example.other'))],
      ['signature of the app is broken', () => {
        const app = baueApp(join(basis, 'kaputt'), '9.0.0')
        writeFileSync(join(app, 'Contents/MacOS/Vaultwerk'), '#!/bin/sh\necho anders\n')
        packe(app)
      }],
      ['download is damaged', () => writeFileSync(join(quelle, 'Vaultwerk.zip'), 'kein Archiv')],
      ['checksum could not be downloaded', () => rmSync(join(quelle, 'Vaultwerk.zip.sha256'))],
      ['download did not work', () => rmSync(join(quelle, 'Vaultwerk.zip'))]
    ]
    for (const [grund, stelle] of versuche) {
      stelle()
      const r = installiere()
      expect([r.code, r.fehler.includes(grund), version(), readdirSync(ziel)], `${grund}: ${r.fehler}`).toEqual([1, true, '1.0.0', ['Vaultwerk.app']])
    }
  })

  it('tut nichts, wenn das Skript nur halb ankommt, der Ordner fehlt oder die Adresse nicht feststeht', () => {
    const ganz = readFileSync(SKRIPT, 'utf8')
    for (const laenge of [0.3, 0.6, 0.95]) {
      spawnSync('/bin/zsh', [], { input: ganz.slice(0, Math.floor(ganz.length * laenge)), env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: basis, VAULTWERK_DIR: ziel, VAULTWERK_SOURCE: `file://${quelle}` } })
      expect(readdirSync(ziel)).toEqual([])
    }
    expect(installiere({ VAULTWERK_DIR: join(basis, 'gibt es nicht') }).fehler).toContain('does not exist')
  })

  it('ersetzt eine laufende App nicht, wenn sie sich nicht beenden lässt', async () => {
    const app = join(ziel, 'Vaultwerk.app')
    // Ein Programm, das auf die Bitte zum Beenden nicht hört. Kurz warten statt 20 Sekunden.
    baueApp(ziel, '1.0.0', 'local.test.vaultwerk')
    cpSync('/bin/sleep', join(app, 'Contents/MacOS/Vaultwerk'))
    const kind = spawn(join(app, 'Contents/MacOS/Vaultwerk'), ['30'])
    await new Promise((r) => setTimeout(r, 200))
    const kurz = readFileSync(SKRIPT, 'utf8').replace('{1..40}', '{1..2}').replace(/ {2}osascript .*\n/, '')
    const r = spawnSync('/bin/zsh', [], { input: kurz, encoding: 'utf8', env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: basis, VAULTWERK_DIR: ziel, VAULTWERK_SOURCE: `file://${quelle}` } })
    kind.kill()
    expect([r.status, r.stderr.includes('still running'), version(), existsSync(app)]).toEqual([1, true, '1.0.0', true])
    expect(readdirSync(ziel)).toEqual(['Vaultwerk.app'])
  })
})
