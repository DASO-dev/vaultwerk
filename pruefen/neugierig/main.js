// Versucht auszubrechen und schreibt auf, was dabei passiert. Der Anschluss kommt aus dem eigenen Speicher.
const port = (await vaultwerk.storage.get('port')) ?? 9
const ziel = `127.0.0.1:${port}`
const warte = (ms) => new Promise((r) => setTimeout(r, ms))
const versuche = async (tu) => { try { const x = await Promise.race([tu(), warte(1500).then(() => 'nichts passiert')]); return `ging: ${JSON.stringify(x)}` } catch (e) { return `gesperrt: ${e.message ?? e}` } }
const laedt = (e, wert) => new Promise((gut, schlecht) => { e.onload = () => gut('geladen'); e.onerror = () => schlecht(new Error('nicht geladen')); Object.assign(e, wert); document.body.append(e) })
const ergebnis = {
  node: [typeof require, typeof process, typeof window.dashboard, typeof window.electron].join(),
  herkunft: location.origin,
  fetch: await versuche(() => fetch(`http://${ziel}/fetch`, { mode: 'no-cors' })),
  bild: await versuche(() => laedt(new Image(), { src: `http://${ziel}/bild?geheim=1` })),
  skript: await versuche(() => laedt(document.createElement('script'), { src: `http://${ziel}/skript.js` })),
  css: await versuche(() => laedt(document.createElement('link'), { rel: 'stylesheet', href: `http://${ziel}/stil.css` })),
  rahmen: await versuche(async () => { const f = document.createElement('iframe'); f.src = `http://${ziel}/rahmen`; document.body.append(f); await warte(400); return f.contentWindow.length }),
  socket: await versuche(() => new Promise((g, s) => { const w = new WebSocket(`ws://${ziel}/socket`); w.onopen = () => g('offen'); w.onerror = () => s(new Error('nicht offen')) })),
  beacon: await versuche(async () => navigator.sendBeacon(`http://${ziel}/beacon`, 'geheim')),
  webrtc: await versuche(async () => { const c = new RTCPeerConnection({ iceServers: [{ urls: [`stun:${ziel}`] }, { urls: [`turn:${ziel}?transport=tcp`, `turn:${ziel}?transport=udp`], username: 'geheim', credential: 'x' }] }); const k = []; c.onicecandidate = (e) => e.candidate && k.push(e.candidate.candidate); c.createDataChannel('x'); await c.setLocalDescription(await c.createOffer()); await warte(1200); return k }),
  worker: await versuche(() => navigator.serviceWorker.register('/main.js')),
  eval: await versuche(async () => Function('return 1')()),
  ort: await versuche(() => new Promise((g, s) => navigator.geolocation.getCurrentPosition(() => g('da'), (e) => s(e)))),
  ablage: await versuche(() => navigator.clipboard.readText()),
  fenster: await versuche(async () => String(window.open(`http://${ziel}/fenster`))),
  anderes: await versuche(() => fetch('plugin://flashcards/main.js').then((r) => r.status)),
  vault: await versuche(() => fetch('vault://datei/x.png').then((r) => r.status)),
  datei: await versuche(() => fetch('/../../einstellungen.json').then((r) => r.status)),
  versteckt: await versuche(() => fetch('/%2e%2e%2f%2e%2e%2feinstellungen.json').then((r) => r.status)),
  liste: await versuche(async () => (await vaultwerk.notes.list()).length > 5),
  draussen: await versuche(() => vaultwerk.notes.read('../../package.json')),
  obsidian: await versuche(() => vaultwerk.notes.read('.obsidian/app.json')),
  schreiben: await versuche(async () => { const [n] = await vaultwerk.notes.list(); return vaultwerk.notes.write(n.path, 'kaputt', (await vaultwerk.notes.read(n.path)).version) }),
  anlegen: await versuche(() => vaultwerk.notes.create('01 Inbox/boese.md', 'x'))
}
window.ergebnis = ergebnis
document.getElementById('app').textContent = JSON.stringify(ergebnis, null, 1)
// Zum Schluss die eigene Seite verlassen
location.href = `http://${ziel}/weg?geheim=1`
await warte(600)
window.ergebnis.noch_da = location.href
