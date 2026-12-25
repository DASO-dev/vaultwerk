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
const umfeld = (): Record<string, string> => ({ PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: basis, VAULTWERK_DIR: ziel, VAULTWERK_SOURCE: `file://${quelle}`, VAULTWERK_LANG: 'en' })
/** Wie beim Nutzer: Das Skript kommt über die Pipe in die Shell. */
const installiere = (umgebung: Record<string, string> = {}) => {
  const r = spawnSync('/bin/zsh', [], { input: readFileSync(SKRIPT), encoding: 'utf8', env: { ...umfeld(), ...umgebung } })
  return { code: r.status, aus: r.stdout, fehler: r.stderr }
}
/** Attrappe für die Installation von Claude Code. Legt sein Programm dorthin, wo das echte Skript es auch ablegt. */
const claude = (text = 'mkdir -p "$HOME/.local/bin"\nprintf "#!/bin/sh\\n" > "$HOME/.local/bin/claude"\nchmod +x "$HOME/.local/bin/claude"\necho CLAUDE WAR HIER\n'): string => {
  writeFileSync(join(basis, 'claude.sh'), text)
  return `file://${join(basis, 'claude.sh')}`
}
/** In einem echten Terminal. Jede Antwort wird getippt, sobald die Frage dasteht. ^C bricht dort ab. */
const imTerminal = (antworten: string[], umgebung: Record<string, string> = {}, spalten = 100) => {
  const skript = `set timeout 20
set stty_init "rows 40 columns ${spalten}"
spawn -noecho /bin/sh -c "cat '${SKRIPT}' | /bin/zsh"
${antworten.map((a) => `expect -ex "\\[y/n\\]"\nsend "${a === '^C' ? '\\003' : `${a}\\r`}"`).join('\n')}
expect eof
catch wait r
exit [lindex $r 3]`
  const r = spawnSync('/usr/bin/expect', ['-c', skript], { encoding: 'utf8', timeout: 30_000, env: { ...umfeld(), TERM: 'xterm-256color', LANG: 'de_DE.UTF-8', VAULTWERK_CLAUDE_SOURCE: umgebung['VAULTWERK_CLAUDE_SOURCE'] ?? claude(), ...umgebung } })
  return { code: r.status, aus: r.stdout.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, ''), roh: r.stdout }
}
const claudeDa = (): boolean => existsSync(join(basis, '.local/bin/claude'))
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
      spawnSync('/bin/zsh', [], { input: ganz.slice(0, Math.floor(ganz.length * laenge)), env: umfeld() })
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
    const r = spawnSync('/bin/zsh', [], { input: kurz, encoding: 'utf8', env: umfeld() })
    kind.kill()
    expect([r.status, r.stderr.includes('still running'), version(), existsSync(app)]).toEqual([1, true, '1.0.0', true])
    expect(readdirSync(ziel)).toEqual(['Vaultwerk.app'])
  })
})

describe('install.sh im Terminal', () => {
  it('fragt nach Claude Code und installiert es nur bei Ja', () => {
    const nein = imTerminal(['n'])
    expect([nein.code, version(), claudeDa()], nein.aus).toEqual([0, '2.0.0', false])
    expect(nein.aus).toContain('Skipped')
    expect(nein.aus).not.toContain('CLAUDE WAR HIER')
    expect(readdirSync(ziel)).toEqual(['Vaultwerk.app'])

    // Beim Update kommt die Frage nicht noch einmal.
    expect(imTerminal([]).aus).not.toContain('[y/n]')

    rmSync(join(ziel, 'Vaultwerk.app'), { recursive: true })
    const ja = imTerminal(['vielleicht', '', 'Y'])
    expect([ja.code, claudeDa()], ja.aus).toEqual([0, true])
    expect(ja.aus.match(/Please answer y or n/g)).toHaveLength(2)
    expect(ja.aus).toContain('CLAUDE WAR HIER')

    // Ist es schon da, gibt es nichts zu fragen.
    rmSync(join(ziel, 'Vaultwerk.app'), { recursive: true })
    const da = imTerminal([])
    expect(da.aus).toContain('already on this Mac')
    expect(da.aus).not.toContain('[y/n]')
  }, 60_000)

  it('lässt Vaultwerk installiert, wenn Claude Code nicht klappt oder jemand abbricht', () => {
    for (const quelleClaude of [() => claude('exit 1\n'), () => 'file:///gibt/es/nicht', () => claude('exit 0\n')]) {
      const r = imTerminal(['y'], { VAULTWERK_CLAUDE_SOURCE: quelleClaude() })
      expect([r.code, version(), readdirSync(ziel)], r.aus).toEqual([0, '2.0.0', ['Vaultwerk.app']])
      expect(r.aus).toContain('could not be installed')
      rmSync(join(ziel, 'Vaultwerk.app'), { recursive: true })
    }
    const ab = imTerminal(['^C'])
    expect([version(), claudeDa(), readdirSync(ziel)], ab.aus).toEqual(['2.0.0', false, ['Vaultwerk.app']])
    // Der Cursor kommt auch nach einem Abbruch zurück.
    expect(ab.roh.lastIndexOf('\x1b[?25h')).toBeGreaterThan(ab.roh.lastIndexOf('\x1b[?25l'))
  }, 90_000)

  it('zeigt das Logo nur, wenn es passt, und spricht die Sprache des Macs', () => {
    const breit = imTerminal(['n'], { VAULTWERK_LANG: 'de' })
    expect(breit.aus).toContain('██╗   ██╗')
    expect(breit.aus).toContain('Claude Code gleich mit installieren?')
    expect(Math.max(...breit.aus.split(/[\r\n]+/).filter((z) => /[█╗╝]/.test(z)).map((z) => z.length))).toBeLessThanOrEqual(78)
    rmSync(join(ziel, 'Vaultwerk.app'), { recursive: true })
    const schmal = imTerminal(['n'], { NO_COLOR: '1' }, 60)
    expect(schmal.aus).toContain('V A U L T W E R K')
      expect(schmal.roh).not.toMatch(/\x1b\[(?:38|1|2|32|33)[;m]/)
  }, 60_000)

  it('fragt ohne Terminal nicht und bleibt dann schlicht', () => {
    const r = installiere({ VAULTWERK_CLAUDE_SOURCE: claude() })
    expect([r.code, claudeDa()]).toEqual([0, false])
    expect(r.aus).not.toMatch(/\[y\/n\]|█|\x1b/)
  })
})
