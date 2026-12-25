/**
 * Stellt einen frischen Mac nach: kleiner Vault mit fremden Ordnern, kein ~/Developer, kein Git, kein Claude, kein Netz.
 * Richtet ihn über die Oberfläche ein, legt Projekte und eine Vorlage an und sucht auf jeder Seite nach Resten wie "undefined".
 * Start: npm run neuer-mac. Das prüft beide Wege durch die Einrichtung. Alles liegt in einem eigenen Ordner, der danach gelöscht wird.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const HIER = import.meta.dirname
/** Zweiter Weg: beim Einrichten "Nur Notizen ansehen" */
const NUR_NOTIZEN = process.argv[2] === 'notizen'
const PORT = NUR_NOTIZEN ? 9362 : 9361
/** Ordner für Bildschirmfotos, sonst entstehen keine */
const BILDER = process.env['BILDER'] ?? ''
const warte = (ms) => new Promise((r) => setTimeout(r, ms))
// Kürzer warten als sonst: Was hier nach vier Sekunden fehlt, kommt nicht mehr.
const helfer = readFileSync(join(HIER, 'hilfe.js'), 'utf8').replace('ms=15000', 'ms=4000')
// Im Benutzerordner, denn nur dort verbindet Vaultwerk Code.
const ort = realpathSync(mkdtempSync(join(HIER, '../node_modules/neuer-mac-')))
const vault = join(ort, 'Obsidian Vault')
const profil = join(ort, 'profil')
const code = join(ort, 'Developer')
for (const o of ['.obsidian', 'Projekte', 'Test']) mkdirSync(join(vault, o), { recursive: true })
writeFileSync(join(vault, 'Test/Einkauf.md'), '- [ ] Milch kaufen\n')
writeFileSync(join(vault, 'Projekte/Umzug.md'), '# Umzug\n\n- [ ] Kartons besorgen\n')
mkdirSync(profil)
writeFileSync(join(profil, 'einstellungen.json'), JSON.stringify({ willkommen: true, 'mitteilungen-gefragt': true, sprache: 'de' }))

const { ELECTRON_RENDERER_URL: _, ...umgebung } = process.env
const app = spawn(join(HIER, '../node_modules/.bin/electron'), ['.', `--user-data-dir=${profil}`, `--remote-debugging-port=${PORT}`, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], {
  cwd: join(HIER, '..'),
  // Mit diesem DEVELOPER_DIR findet macOS keine Entwicklerwerkzeuge.
  env: { ...umgebung, TESTVAULT: relative(join(HIER, '..'), vault), CODEORT: code, DEVELOPER_DIR: join(ort, 'nirgends'), CLAUDE_STAND: 'fehlt', NETZ: 'aus' },
  stdio: 'ignore'
})

const funde = []
let schritte = 0
let jetzt = 'Start'
const ende = Date.now() + 50_000
try {
  let ws
  for (let i = 0; i < 60 && !ws; i++) {
    const seite = (await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => [])).find((s) => s.type === 'page' && !s.url.includes('#'))
    if (seite) ws = new WebSocket(seite.webSocketDebuggerUrl)
    else await warte(500)
  }
  if (!ws) throw new Error('Die App ist nicht gestartet.')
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
    // Lädt die Seite mittendrin neu, kommt nie eine Antwort.
    setTimeout(() => r({ exceptionDetails: { text: `keine Antwort bei: ${jetzt}` } }), 8000)
    ws.send(JSON.stringify({ id: nr, method, params }))
  })
  const js = async (text) => {
    const r = await ruf('Runtime.evaluate', { expression: `(async () => {${helfer}\n${text}})()`, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0])
    return r.result?.value
  }
  /** Ein Schritt in der Oberfläche. Danach darf nirgends ein Rest aus der Technik stehen. */
  const schritt = async (name, text) => {
    if (Date.now() > ende) throw new Error(`Zu langsam, abgebrochen vor: ${name}`)
    schritte++
    jetzt = name
    try {
      await js(text)
      await warte(350)
      const reste = await js(`
        const texte = [document.body.innerText, ...[...document.querySelectorAll('[aria-label],[title],[placeholder]')].flatMap((e) => ['aria-label', 'title', 'placeholder'].map((a) => e.getAttribute(a) ?? ''))]
        return [...new Set(texte.flatMap((t) => t.split('\\n')).filter((z) => /undefined|\\bNaN\\b|\\[object|\\bnull\\b|„“|“”|\\{[a-z]+\\}|Invalid Date/.test(z)))]`)
      funde.push(...reste.map((z) => `${name}: ${z}`))
    } catch (e) {
      funde.push(`${name}: ${e.message}`)
    }
    if (BILDER) {
      const { data } = await ruf('Page.captureScreenshot', { format: 'png' })
      if (data) writeFileSync(join(BILDER, `${String(schritte).padStart(2, '0')} ${name}.png`), Buffer.from(data, 'base64'))
    }
  }
  const pruefe = (gut, was) => gut || funde.push(was)
  await ruf('Runtime.enable')
  await ruf('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false })
  const gehe = (r) => `(await bis(() => [...document.querySelectorAll('.leiste button')].find((x) => x.textContent.trim().startsWith('${r}')))).click()`
  const feld = (frage, wert) => `{ const l = await bis(() => [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === '${frage}')); tippe(document.getElementById(l.htmlFor), ${JSON.stringify(wert)}); await w(60) }`

  await schritt('Einrichten', "await bis(() => document.querySelector('dialog.einrichtung[open]'))")
  if (NUR_NOTIZEN) {
    await schritt('Nur Notizen', "k('Nur Notizen ansehen'); await w(1500); await bis(() => !document.querySelector('dialog.einrichtung[open]'))")
    pruefe(readdirSync(vault).filter((n) => !n.startsWith('.')).sort().join() === 'Projekte,Test', `Trotz „Nur Notizen“ entstanden: ${readdirSync(vault).join()}`)
    for (const s of await js("await bis(() => document.querySelector('.leiste button.reiter')); return [...document.querySelectorAll('.leiste button.reiter')].map((b) => b.textContent.trim())")) {
      await schritt(s, gehe(s))
      await js("const d = document.querySelector('dialog[open]'); if (d) { d.close(); await w(300) }")
    }
    pruefe(!(await js("(await bis(() => document.querySelector('.leiste button.reiter'))).click(); await w(300); return document.body.innerText.includes('Leg deine erste Tagesnotiz an')")), 'Heute verlangt eine Tagesnotiz, für die es keinen Ordner und keinen Knopf gibt.')
    await schritt('Neue Notiz', `${gehe('Notizen')}; await w(300); k('Neue Notiz'); ${feld('Name', 'Idee')}`)
    await schritt('Notiz angelegt', "document.querySelector('dialog[open] button[type=submit]').click(); await bis(() => !document.querySelector('dialog[open]'))")
    pruefe(existsSync(join(vault, 'Idee.md')), 'Die neue Notiz fehlt.')
    throw new Error('')
  }
  await schritt('Einrichten Projekte', "k('Weiter', document.querySelector('dialog.einrichtung')); await bis(() => document.querySelector('dialog.einrichtung h2').textContent.includes('Projekte'))")
  await schritt('Eingerichtet', "k('Einrichten', document.querySelector('dialog.einrichtung')); await w(1500); await bis(() => !document.querySelector('dialog.einrichtung[open]'))")
  pruefe(readdirSync(vault).filter((n) => !n.startsWith('.')).sort().join() === 'Inbox,Projekte,Tagesnotizen,Test', `Ordner nach dem Einrichten: ${readdirSync(vault).join()}`)
  for (const s of ['Heute', 'Projekte', 'Brain Dump', 'Graph', 'Notizen', 'Erweiterungen', 'Einstellungen', 'Suche']) {
    await schritt(s, `${gehe(s)}`)
    await js("const d = document.querySelector('dialog[open]'); if (d) { d.close(); await w(300) }")
  }
  await schritt('Claude installieren', `${gehe('Einstellungen')}; const z = await bis(() => [...document.querySelectorAll('.einstellung')].find((e) => e.textContent.includes('Claude und Berechtigungen'))); z.querySelector('button').click(); await bis(() => document.querySelector('dialog.willkommen[open] .claude-schritte')); await w(300)`)
  pruefe(await js("return document.querySelector('.claude-schritte')?.innerText.includes('claude.ai/install.sh')"), 'Die Zeile zum Installieren von Claude fehlt.')
  pruefe(await js("return [...document.querySelectorAll('.claude-schritte li')].every((l) => l.clientWidth > 300 && l.clientHeight < 130)"), 'Die Schritte für Claude sind zusammengequetscht.')
  await js("document.querySelectorAll('dialog[open]').forEach((d) => d.close()); await w(300)")
  await js(gehe('Erweiterungen'))
  for (const s of ['Designs', 'Skills', 'Plugins']) await schritt(s, `k('${s}'); await w(300)`)
  pruefe(!(await js("return document.querySelector('.leiste').innerText.includes('Ausbildung') || !!document.querySelector('.erweiterungsliste')?.innerText.includes('Ausbildung')")), 'Das Plugin Ausbildung erscheint in einem fremden Vault.')

  await schritt('Neues Projekt', `${gehe('Projekte')}; await w(300); k('Neues Projekt')`)
  await schritt('Fragen', "k('Aus Fragen erstellen'); await w(300)")
  await schritt('Fragen ausgefüllt', `${feld('Für welche Art von Projekten ist die Vorlage?', 'Website')} ${feld('Was ist das Ziel?', 'Website ist online')} ${feld('Welche Schritte wiederholen sich jedes Mal?', 'Entwurf, Bauen, Abnahme')} ${feld('Was ist bei jedem Projekt anders?', 'Kunde, Termin, Budget')} [...document.querySelectorAll('fieldset label')].find((l) => l.textContent.trim() === 'ja').click(); await w(60)`)
  await schritt('Entwurf', "[...document.querySelectorAll('button')].find((b) => /entwerfen|Ohne Claude|Entwurf/.test(b.textContent)).click(); await bis(() => /Entwurf, noch/.test(document.body.innerText))")
  await schritt('Vorlage angelegt', "k('Vorlage anlegen'); (await bis(() => [...document.querySelectorAll('.vorlagen button')].find((b) => b.querySelector('strong').textContent === 'Website'))).click()")
  await schritt('Vertipptes Jahr', `${feld('Wie heißt das Projekt?', 'Büro Seite')} ${feld('Was ist das Ziel?', 'Seite für Kunden')} ${feld('Kunde?', 'Muster')} ${feld('Budget?', '500')} ${feld('Termin?', '7288-02-27')} await w(100); k('Vorschau')`)
  pruefe(await js("return document.body.innerText.includes('7288')"), 'Das Jahr 7288 geht ohne Nachfrage durch.')
  await schritt('Vorschau', `${feld('Termin?', '2027-02-27')} k('Vorschau'); await bis(() => /noch ist nichts angelegt/.test(document.body.innerText)); window.scrollTo(0, 9999)`)
  pruefe(!existsSync(code), 'Der Ordner für Code entsteht schon bei der Vorschau.')
  await schritt('Projekt angelegt', "k('Anlegen'); await bis(() => document.querySelector('.projektflaeche h1')?.textContent.includes('Büro Seite') && !/noch ist nichts/.test(document.body.innerText)); await w(700)")
  pruefe(existsSync(join(code, 'buero-seite/CLAUDE.md')), 'Der Ordner für Code fehlt.')
  pruefe(!existsSync(join(code, 'buero-seite/.git')), 'Git lief, obwohl es fehlen sollte.')
  pruefe(existsSync(join(vault, 'Projekte/Büro Seite/Büro Seite.md')), 'Die Projektnotiz fehlt.')
  for (const s of ['Gespräch', 'Übersicht']) await schritt(`Projekt ${s}`, `k('${s}', document.querySelector('.projektflaeche')); await w(400)`)
  pruefe(!(await js("return document.body.innerText.includes('Diesen Ordner gibt es nicht')")), 'Der neue Ordner für Code wird nicht gefunden.')
  await schritt('Heute am Ende', gehe('Heute'))
  ws.close()
} catch (e) {
  if (e.message) funde.push(String(e.message))
} finally {
  app.kill()
  await Promise.race([new Promise((r) => app.once('exit', r)), warte(5000)])
  rmSync(ort, { recursive: true, force: true })
}
for (const f of funde) console.log(f)
console.log(`${schritte} Schritte, ${funde.length} Funde`)
process.exitCode = funde.length ? 1 : 0
