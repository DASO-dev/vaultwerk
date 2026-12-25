/**
 * Bedient alle Plugins aus der Bibliothek und die Seite der Skills in der echten App, mit einer Kopie des Demo-Vaults.
 * Prüft, ob sie laden, ob Klicks das Richtige tun und ob beim Schreiben wirklich nur eine Zeile anders ist.
 * Start: npm run erweiterungen. Angabe "dark" prüft das dunkle Aussehen, "en" Englisch. BILDER=<Ordner> legt Fotos ab.
 */
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const HIER = import.meta.dirname
const DUNKEL = process.argv.includes('dark')
const EN = process.argv.includes('en')
const PORT = 9364 + Number(DUNKEL) + 2 * Number(EN)
const BILDER = process.env['BILDER'] ?? ''
const warte = (ms) => new Promise((r) => setTimeout(r, ms))
const helfer = ['hilfe.js', 'ansehen.js'].map((d) => readFileSync(join(HIER, d), 'utf8')).join('\n').replace('ms=15000', 'ms=5000')
const ort = realpathSync(mkdtempSync(join(HIER, '../node_modules/erweiterungen-')))
const [vault, profil] = [join(ort, 'vault'), join(ort, 'profil')]
cpSync(join(HIER, EN ? '../demo-vault-en' : '../demo-vault'), vault, { recursive: true })
const tag = (n) => {
  const d = new Date(Date.now() - n * 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const lege = (pfad, text, alt = 0) => {
  mkdirSync(join(ort, pfad, '..'), { recursive: true })
  writeFileSync(join(ort, pfad), text)
  if (alt) utimesSync(join(ort, pfad), new Date(Date.now() - alt * 86_400_000), new Date(Date.now() - alt * 86_400_000))
}
lege(`vault/05 Daily Notes/${tag(7)}.md`, '# Vor einer Woche\n\n- Tomaten gegossen\n')
lege('vault/Prüfung/Aufgaben.md', `---\nstatus: aktiv\ntags: [prüfung]\n---\n\nEins\n- [ ] Erste Aufgabe ${tag(2)}\n- [ ] Zweite Aufgabe\n\n[[Gibt es nicht]] und [[Prüfung/Aufgaben]]\n`)
for (const n of [1, 2, 3, 4]) lege(`vault/Prüfung/Alt ${n}.md`, `Eine alte Notiz mit genug Text, damit es sich lohnt, sie noch einmal zu lesen. Nummer ${n}.\n`, 100 + n)
const plugins = readdirSync(join(HIER, '../library/plugins'))
cpSync(join(HIER, '../library/plugins'), join(profil, 'plugins'), { recursive: true })
writeFileSync(join(profil, 'plugins/quellen.json'), JSON.stringify(Object.fromEntries(plugins.map((p) => [p, 'bibliothek']))))
writeFileSync(join(profil, 'plugins.json'), JSON.stringify(Object.fromEntries(plugins.map((p) => [p, { an: true }]))))
writeFileSync(join(profil, 'einstellungen.json'), JSON.stringify({ willkommen: true, 'mitteilungen-gefragt': true, sprache: EN ? 'en' : 'de' }))
const SKILL = '---\nname: x\ndescription: Prüft etwas.\n---\nInhalt\n'
lege('profil/claude/skills/plain-language/SKILL.md', SKILL)
lege('profil/claude/plugins/cache/expo/1/skills/expo-router/SKILL.md', SKILL)
lege('profil/claude/plugins/installed_plugins.json', JSON.stringify({ version: 2, plugins: { 'expo@laden': [{ scope: 'user', installPath: join(profil, 'claude/plugins/cache/expo/1') }] } }))
lege('profil/claude/skills/synced/konto/pdf/SKILL.md', SKILL)

const { ELECTRON_RENDERER_URL: _, ...umgebung } = process.env
const app = spawn(join(HIER, '../node_modules/.bin/electron'), ['.', `--user-data-dir=${profil}`, `--remote-debugging-port=${PORT}`, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], {
  cwd: join(HIER, '..'),
  env: { ...umgebung, TESTVAULT: relative(join(HIER, '..'), vault) },
  stdio: 'ignore'
})
const funde = []
const ende = Date.now() + 55_000
let geprueft = 0
try {
  let ws
  for (let i = 0; i < 60 && !ws; i++) {
    const seite = (await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => [])).find((s) => s.type === 'page' && !s.url.includes('#'))
    if (seite) ws = new WebSocket(seite.webSocketDebuggerUrl)
    else await warte(300)
  }
  if (!ws) throw new Error('Die App ist nicht gestartet.')
  await new Promise((r) => (ws.onopen = r))
  let nr = 0
  const offen = new Map()
  ws.onmessage = (e) => {
    const d = JSON.parse(e.data)
    if (d.id) offen.get(d.id)?.(d.result ?? d.error)
    if (d.method === 'Runtime.exceptionThrown') funde.push(`Fehler: ${d.params.exceptionDetails.exception?.description?.split('\n')[0]}`)
  }
  const ruf = (method, params = {}) => new Promise((r) => {
    offen.set(++nr, r)
    setTimeout(() => r({ exceptionDetails: { text: 'keine Antwort' } }), 9000)
    ws.send(JSON.stringify({ id: nr, method, params }))
  })
  const js = async (text) => {
    if (Date.now() > ende) throw new Error('Zu langsam, abgebrochen')
    const r = await ruf('Runtime.evaluate', { expression: `(async () => {${helfer}\n${text}})()`, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0])
    return r.result?.value
  }
  /** Führt etwas im Plugin selbst aus. */
  const drin = (text) => js(`return await document.querySelector('webview').executeJavaScript(${JSON.stringify(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const $ = (s) => document.querySelector(s); const $$ = (s) => [...document.querySelectorAll(s)]; const bis = async (f) => { for (let i = 0; i < 60; i++) { try { const x = f(); if (x) return x } catch {} await w(50) } throw new Error('nicht eingetreten: ' + f) }; ${text} })()`)})`)
  const foto = async (name) => {
    if (!BILDER) return
    const { data } = await ruf('Page.captureScreenshot', { format: 'png' })
    if (data) writeFileSync(join(BILDER, `${name}.png`), Buffer.from(data, 'base64'))
  }
  const pruefe = (gut, was) => gut || funde.push(was)
  const zeilen = (pfad) => readFileSync(join(vault, pfad), 'utf8').split('\n')
  const anders = (a, b) => a.length === b.length && a.filter((z, i) => z !== b[i]).length
  await ruf('Runtime.enable')
  await ruf('Emulation.setDeviceMetricsOverride', { width: 1100, height: 860, deviceScaleFactor: 0, mobile: false })
  await js(`await bis(() => document.querySelector('.leiste button.reiter')); document.documentElement.style.background = 'light-dark(#e1e8ef, #161d26)'; await window.dashboard.setzeErscheinung('${DUNKEL ? 'dark' : 'light'}'); await w(300)`)

  const proben = {
    'all-tasks': async () => {
      const [vorher] = [zeilen('Prüfung/Aufgaben.md')]
      await drin("const box = await bis(() => $$('label').find((l) => l.textContent.includes('Erste Aufgabe'))); box.querySelector('input').click(); await bis(() => !$$('label').some((l) => l.textContent.includes('Erste Aufgabe')))")
      const jetzt = zeilen('Prüfung/Aufgaben.md')
      pruefe(anders(vorher, jetzt) === 1 && jetzt.some((z) => z.startsWith('- [x] Erste')), 'all-tasks: Abhaken ändert nicht genau eine Zeile')
      await drin("const s = $('input[type=search]'); s.value = 'zweite'; s.dispatchEvent(new Event('input')); await w(50); if ($$('li').length !== 1) throw new Error('Suche findet ' + $$('li').length)")
    },
    'status-board': async () => {
      const vorher = zeilen('Prüfung/Aufgaben.md')
      await drin("const a = await bis(() => $$('article').find((x) => x.textContent.includes('Aufgaben'))); const s = a.querySelector('select'); s.value = [...s.options].map((o) => o.value).find((v) => v !== s.value) ?? s.value; s.dispatchEvent(new Event('change')); await w(500)")
      const jetzt = zeilen('Prüfung/Aufgaben.md')
      pruefe(anders(vorher, jetzt) === 1 && jetzt[1].startsWith('status: ') && jetzt[1] !== vorher[1], `status-board: ${jetzt[1]}`)
    },
    'note-table': () => drin("await bis(() => $('tbody tr')); const erste = () => $('tbody tr td').textContent; $$('th button')[0].click(); await w(80); const a = erste(); $$('th button')[0].click(); await w(80); if (a === erste()) throw new Error('Sortieren ändert nichts')"),
    'month-calendar': () => drin(`const t = await bis(() => $('.today')); if (!$$('.dots i').length) throw new Error('keine Punkte'); $$('header button')[0].click(); await w(60); $$('header button')[1].click(); await w(60); if (!$('.today')) throw new Error('Heute fehlt')`),
    'on-this-day': () => drin("await bis(() => document.body.innerText.includes('Tomaten gegossen'))"),
    rediscover: () => drin("await bis(() => $$('.card').length === 3); const vorher = $$('.card h2').map((x) => x.textContent); $('.primary').click(); await bis(() => $$('.card h2').some((x) => !vorher.includes(x.textContent)))"),
    'tag-explorer': () => drin("const b = await bis(() => $$('.cloud button').find((x) => x.textContent.startsWith('#prüfung'))); b.click(); await bis(() => $$('li').some((x) => x.textContent === 'Aufgaben'))"),
    'broken-links': async () => {
      await drin("const li = await bis(() => $$('li').find((x) => x.textContent.includes('Gibt es nicht'))); if (document.body.innerText.includes('Prüfung/Aufgaben')) throw new Error('hält einen guten Link für tot'); void li.querySelector(':scope > button').click(); await w(200)")
      await warte(400)
      pruefe(existsSync(join(vault, 'Prüfung/Gibt es nicht.md')), 'broken-links: Die Notiz entsteht nicht')
    },
    habits: () => drin("const i = await bis(() => $('form input')); i.value = 'Lesen'; $('form').requestSubmit(); await bis(() => $$('.box').length === 14); $$('.box').at(-1).click(); await w(80); $$('.box').at(-2).click(); await bis(() => /^2 /.test($('.run').textContent)); await w(300); if ((await vaultwerk.storage.get('habits'))[0].done.length !== 2) throw new Error('nicht gemerkt')"),
    'focus-timer': () => drin("(await bis(() => $('.primary'))).click(); await bis(() => $('.ring strong').textContent.startsWith('24:')); await vaultwerk.storage.set('running', { kind: 'work', end: Date.now() - 1000 }); if (!$('.timer button')) throw new Error('kein Knopf')"),
    'writing-goal': async () => {
      await drin("await bis(() => $('.today')); await w(200)")
      writeFileSync(join(vault, 'Prüfung/Neu.md'), 'eins zwei drei vier fünf\n')
      await drin("await bis(() => /^5 /.test($('.today h2').textContent))")
    },
    flashcards: () => drin("await bis(() => $('h1'))"),
    'vault-stats': () => drin("await bis(() => $('.bars li'))")
  }
  for (const id of plugins) {
    geprueft++
    const { name } = JSON.parse(readFileSync(join(HIER, '../library/plugins', id, 'plugin.json'), 'utf8'))
    try {
      await js(`(await bis(() => [...document.querySelectorAll('.leiste button.reiter')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(name[EN ? 'en' : 'de'])})))).click(); await bis(() => document.querySelector('webview[src="plugin://${id}/"]')?.dataset.bereit); await w(150)`)
      if (!proben[id]) funde.push(`${id}: keine Probe`)
      await proben[id]?.()
      // Der Fokus-Timer zählt auch eine Runde, die ohne ihn zu Ende ging.
      const reste = await drin("await bis(() => $('h1')); const breit = $$('#app *').filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline' && e.clientWidth).map((e) => 'zu breit: ' + e.className + ' ' + e.textContent.slice(0, 30)); const rest = document.body.innerText.split('\\n').filter((z) => /undefined|\\bNaN\\b|\\[object|\\bnull\\b|Invalid Date/.test(z)); return [...breit, ...rest, ...(document.documentElement.scrollWidth > innerWidth + 1 ? ['Seite zu breit'] : [])].slice(0, 5)")
      funde.push(...reste.map((r) => `${id}: ${r}`))
    } catch (e) {
      funde.push(`${id}: ${e.message}`)
    }
    await foto(id)
  }

  const erweiterungen = EN ? 'Extensions' : 'Erweiterungen'
  const ansicht = async (name, text) => {
    geprueft++
    await js(text).catch((e) => funde.push(`${name}: ${e.message}`))
    await js('await w(250)')
    funde.push(...(await js('return [...pruefe(), ...kontrast()]')).map((f) => `${name}: ${f}`))
    await foto(name)
  }
  await ansicht('seite-plugins', `gehe('${erweiterungen}'); await bis(() => document.querySelectorAll('.erweiterungsliste > li').length >= ${plugins.length})`)
  await ansicht('seite-plugins-bibliothek', "document.querySelector('.bibliothek-titel').scrollIntoView(); if (document.querySelectorAll('.bibliothek-karten [data-da]').length !== 13) throw new Error('nicht alle als vorhanden erkannt')")
  await ansicht('seite-skills', "k('Skills'); await bis(() => document.querySelectorAll('.skillfremde').length === 2 && document.querySelector('.bibliothek-karten li')); document.querySelector('.skillfremde').open = true; if (!document.querySelector('.bibliothek-karten [data-da]').textContent.includes('plain-language')) throw new Error('vorhandener Skill nicht erkannt')")
  await ansicht('plugins-suche', `k('Plugins'); await bis(() => document.querySelectorAll('.bibliothek-karten li').length > 12); const s = document.querySelector('.bibliothek-filter input'); tippe(s, 'a'); await w(60); tippe(s, '${EN ? 'calen' : 'kalen'}'); await w(100); const n = document.querySelectorAll('.bibliothek-karten li').length; if (!n || n > 12) throw new Error('Suche findet ' + n); s.scrollIntoView({ block: 'start' })`)
  await ansicht('eigener-skill', `k('Skills'); await bis(() => document.querySelector('.skillfremde')); k('${EN ? 'Add your own' : 'Eigenes hinzufügen'}'); await bis(() => document.querySelector('dialog.eigene[open]'))`)
  await ansicht('eigener-skill-schreiben', `document.querySelector('.eigene-wege button').click(); const [n, a, b] = await bis(() => { const f = [...document.querySelectorAll('.eigene .fragen :is(input, textarea)')]; return f.length === 3 && f }); tippe(n, 'Rechnungen prüfen'); tippe(a, 'Wenn ich "Rechnungen": schreibe'); tippe(b, '- Summe prüfen'); await w(100)`)
  await ansicht('eigener-skill-vorschau', "document.querySelector('.eigene .fragen .knopf').click(); await bis(() => document.querySelector('dialog.skillfenster[open]')?.textContent.includes('rechnungen-pruefen'))")
  await js(`k('${EN ? 'For all projects' : 'Für alle Projekte'}', document.querySelector('dialog.skillfenster')); await bis(() => [...document.querySelectorAll('.skillliste strong')].some((x) => x.textContent === 'rechnungen-pruefen'))`)
  pruefe(existsSync(join(profil, 'claude/skills/rechnungen-pruefen/SKILL.md')), 'Der eigene Skill entsteht nicht.')
  ws.close()
} catch (e) {
  funde.push(String(e.message))
} finally {
  app.kill()
  await Promise.race([new Promise((r) => app.once('exit', r)), warte(5000)])
  rmSync(ort, { recursive: true, force: true })
}
for (const f of funde) console.log(f)
console.log(`${geprueft} Ansichten bedient, ${funde.length} Funde`)
process.exitCode = funde.length ? 1 : 0
