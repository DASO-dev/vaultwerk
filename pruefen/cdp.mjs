// Aufruf: node cdp.mjs 'JS-Ausdruck' [bild.png]
import { writeFileSync } from 'node:fs'
const [, , js, bild] = process.argv
const seiten = await (await fetch('http://127.0.0.1:9333/json')).json()
const ws = new WebSocket(seiten.find((s) => s.type === 'page' && !s.url.includes('#')).webSocketDebuggerUrl)
await new Promise((r) => (ws.onopen = r))
let n = 0
const ruf = (method, params = {}) => new Promise((r) => { const id = ++n; const h = (e) => { const d = JSON.parse(e.data); if (d.id === id) { ws.removeEventListener('message', h); r(d.result ?? d.error) } }; ws.addEventListener('message', h); ws.send(JSON.stringify({ id, method, params })) })
if (js) console.log(JSON.stringify((await ruf('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true })), null, 1))
if (bild) { await new Promise((r) => setTimeout(r, 500)); writeFileSync(bild, Buffer.from((await ruf('Page.captureScreenshot', { format: 'png' })).data, 'base64')) }
ws.close()
