/**
 * Geht alle Seiten in mehreren Designs, hell und dunkel, in großem und kleinem Fenster durch und meldet, was nicht passt:
 * überlappender oder abgeschnittener Text, zu wenig Kontrast, Knöpfe unter der Ziehfläche und Fehler in der Konsole.
 * Start: npm run oberflaeche. Arbeitet nur mit dem Demo-Vault und einem eigenen Profil, das danach gelöscht wird.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HIER = import.meta.dirname
/** "light" oder "dark" prüft nur die eine Hälfte, dazu "gross" oder "klein" nur ein Viertel. So laufen alle gleichzeitig. */
const TEILE = ['light', 'dark'].filter((e) => !process.argv[2] || e === process.argv[2])
const PORT = 9360 + (TEILE[0] === 'light' ? 0 : 3) + (process.argv[3] === 'klein' ? 10 : 0)
const DESIGNS = ['vaultwerk', 'control-room', 'newspaper', 'dock', 'terminal']
const GROESSEN = [[1240, 860], [820, 560]].filter((_, i) => !process.argv[3] || i === (process.argv[3] === 'klein' ? 1 : 0))
const SEITEN = {
  Heute: "gehe('Heute')",
  Projekt: "gehe('Projekte'); await bis(() => document.querySelector('.projektflaeche h1')); [...document.querySelectorAll('.projektflaeche .umschalter button')].find((b) => b.textContent === 'Übersicht')?.click()",
  Gespräch: "k('Gespräch')",
  'Brain Dump': "gehe('Brain Dump')",
  Notizen: "gehe('Notizen')",
  'Neue Notiz': "k('Neue Notiz')",
  // In 3D verblassen Schilder mit Absicht, je weiter hinten sie stehen.
  Graph: "localStorage.setItem('graph-ansicht', 'flach'); gehe('Graph'); await bis(() => document.querySelector('.graph-kopf'))",
  Suche: "document.querySelector('.leiste-unten .reiter')?.click()",
  Plugins: "gehe('Erweiterungen'); [...document.querySelectorAll('.erweiterungen .umschalter button')].find((b) => b.textContent === 'Plugins')?.click()",
  Designs: "gehe('Erweiterungen'); [...document.querySelectorAll('.erweiterungen .umschalter button')].find((b) => b.textContent === 'Designs')?.click()",
  Skills: "gehe('Erweiterungen'); [...document.querySelectorAll('.erweiterungen .umschalter button')].find((b) => b.textContent === 'Skills')?.click()",
  Einstellungen: "gehe('Einstellungen')"
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms))
const helfer = ['hilfe.js', 'region.js', 'ansehen.js'].map((d) => readFileSync(join(HIER, d), 'utf8')).join('\n')

async function verbinde() {
  for (let i = 0; i < 60; i++) {
    const seiten = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => [])
    const seite = seiten.find((s) => s.type === 'page' && !s.url.includes('#'))
    if (seite) return new WebSocket(seite.webSocketDebuggerUrl)
    await warte(500)
  }
  throw new Error('Die App ist nicht gestartet.')
}

const profil = mkdtempSync(join(tmpdir(), 'vaultwerk-oberflaeche-'))
writeFileSync(join(profil, 'einstellungen.json'), JSON.stringify({ willkommen: true, 'mitteilungen-gefragt': true, sprache: 'de' }))
const { ELECTRON_RENDERER_URL: _, ...umgebung } = process.env
const app = spawn(join(HIER, '../node_modules/.bin/electron'), ['.', `--user-data-dir=${profil}`, `--remote-debugging-port=${PORT}`, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], {
  cwd: join(HIER, '..'),
  env: umgebung,
  stdio: 'ignore'
})

const funde = []
let geprueft = 0
try {
  const ws = await verbinde()
  await new Promise((r) => (ws.onopen = r))
  let nr = 0
  const offen = new Map()
  ws.onmessage = (e) => {
    const d = JSON.parse(e.data)
    if (d.id) return offen.get(d.id)?.(d.result ?? d.error)
    if (d.method === 'Runtime.exceptionThrown') funde.push(`Fehler: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`)
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') funde.push(`Konsole: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`)
  }
  const ruf = (method, params = {}) => new Promise((r) => {
    offen.set(++nr, r)
    ws.send(JSON.stringify({ id: nr, method, params }))
  })
  const js = async (code) => {
    const r = await ruf('Runtime.evaluate', { expression: `(async () => {${helfer}\n${code}})()`, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result?.value
  }
  await ruf('Runtime.enable')
  await js("await bis(() => document.querySelector('.projektstaende li')); document.documentElement.style.background = 'light-dark(#e1e8ef, #161d26)'")
  for (const erscheinung of TEILE) {
    for (const [width, height] of GROESSEN) {
      await ruf('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
      for (const design of DESIGNS) {
        await js(`await window.dashboard.setzeErscheinung('${erscheinung}'); await window.dashboard.waehleTheme('${design}'); await w(200)`)
        for (const [seite, weg] of Object.entries(SEITEN)) {
          const wo = `${seite}, ${design}, ${erscheinung === 'light' ? 'hell' : 'dunkel'}, ${width} x ${height}`
          const gefunden = await js(`${weg}; await w(300); const r = [...pruefe(), ...kontrast()]; const b = blockiert().split('blockiert: ')[1]; if (b !== 'nichts') r.push('unter der Ziehfläche: ' + b); const d = document.querySelector('dialog[open]'); if (d) { d.close(); await w(120) } return r`).catch((e) => [String(e.message).split('\n')[0]])
          geprueft++
          funde.push(...gefunden.map((f) => `${wo}: ${f}`))
        }
      }
    }
  }
  ws.close()
} catch (e) {
  funde.push(String(e.message))
} finally {
  app.kill()
  await Promise.race([new Promise((r) => app.once('exit', r)), warte(5000)])
  rmSync(profil, { recursive: true, force: true })
}
for (const f of funde) console.log(f)
console.log(`${geprueft} Ansichten geprüft, ${funde.length} Funde`)
process.exitCode = funde.length ? 1 : 0
