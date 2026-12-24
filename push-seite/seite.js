// Holt die Push-Adresse dieses iPhones, zeigt sie als Code und danach die alten Meldungen. Sie sendet nichts, sie holt nur den verschlüsselten Stand.
import { TEXTE } from './texte.js'

// Sprache des iPhones, sonst Englisch. Die Texte stammen aus sprachen/, siehe baue.mts.
const wunsch = navigator.languages.find((l) => l.split('-')[0] in TEXTE) ?? 'en'
const sprache = wunsch.split('-')[0]
const regeln = new Intl.PluralRules(sprache)
function t(name, werte = {}) {
  const satz = TEXTE[sprache][name] ?? TEXTE.en[name]
  const roh = typeof satz === 'string' ? satz : (satz[regeln.select(werte.n)] ?? satz.other)
  return roh.replace(/\{(\w+)\}/g, (ganz, k) => werte[k] ?? ganz)
}
document.documentElement.lang = sprache
for (const e of document.querySelectorAll('[data-text]')) e.textContent = t(e.dataset.text)

const finde = (id) => document.getElementById(id)
const sage = (text) => void (finde('hinweis').textContent = text)
function zeige(stand) {
  for (const s of document.querySelectorAll('[data-stand]')) s.hidden = s.dataset.stand !== stand
  sage('')
}

const alsText = (puffer) =>
  btoa(String.fromCharCode(...new Uint8Array(puffer))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

/** Der öffentliche Schlüssel des Mac: 65 Byte, beginnt mit 4 */
const passt = (k) => /^B[\w-]{86}$/.test(k)
const ausLink = (t) => t.trim().split('#').at(-1)

function schluessel() {
  const neu = ausLink(location.hash)
  if (passt(neu)) localStorage.setItem('schluessel', neu)
  return localStorage.getItem('schluessel') ?? ''
}

// Verlauf: /sw.js legt die Meldungen ab, hier werden sie nur gelesen und gelöscht.
const oeffne = () =>
  new Promise((fertig, fehler) => {
    const r = indexedDB.open('meldungen', 3)
    r.onupgradeneeded = (e) => {
      if (e.oldVersion < 1) r.result.createObjectStore('verlauf', { keyPath: 'nr', autoIncrement: true })
      if (e.oldVersion === 2) r.result.deleteObjectStore('staende')
      r.result.createObjectStore('ablage')
    }
    r.onsuccess = () => fertig(r.result)
    r.onerror = () => fehler(r.error)
  })

async function lager(name, modus, tu) {
  const db = await oeffne()
  try {
    return await new Promise((fertig, fehler) => {
      const r = tu(db.transaction(name, modus).objectStore(name))
      r.onsuccess = () => fertig(r.result)
      r.onerror = () => fehler(r.error)
    })
  } finally {
    db.close()
  }
}

const uhrzeit = new Intl.DateTimeFormat(wunsch, { hour: '2-digit', minute: '2-digit' })
const tag = new Intl.DateTimeFormat(wunsch, { weekday: 'long', day: 'numeric', month: 'long' })
function tagname(zeit) {
  const vor = (tage) => new Date(new Date().setDate(new Date().getDate() - tage)).toDateString()
  const d = new Date(zeit)
  return d.toDateString() === vor(0) ? t('heute') : d.toDateString() === vor(1) ? t('gestern') : tag.format(d)
}

const baue = (art, klasse, text) => {
  const e = document.createElement(art)
  e.className = klasse
  // Nur als Text einsetzen, nie als HTML.
  e.textContent = text
  return e
}

function standkarte({ name, status, etappen, fertig, offen, naechstes }) {
  const karte = baue('section', 'stand', '')
  karte.append(baue('h3', '', name))
  if (etappen > 0) {
    const balken = baue('progress', '', '')
    balken.max = etappen
    balken.value = fertig
    balken.setAttribute('aria-label', t('fertigeEtappen'))
    karte.append(balken)
  }
  const teile = [etappen > 0 && t('etappen', { fertig, n: etappen }), t('aufgaben', { n: offen }), status && status !== 'aktiv' && (status === 'pausiert' ? t('pausiert') : status)]
  karte.append(baue('p', 'aufgabe', teile.filter(Boolean).join(', ')))
  if (naechstes) karte.append(baue('p', 'ergebnis', t('naechstes', { was: naechstes })))
  return karte
}

// Der Mac legt den Stand verschlüsselt ab. Die zweite Adresse ist langsamer, hat aber keine Grenze pro Stunde.
// Das Konto steht schon in der Adresse dieser Seite: konto.github.io
const konto = location.hostname.split('.')[0]
const STANDORTE = [`https://api.github.com/repos/${konto}/stand/contents/stand.json`, `https://raw.githubusercontent.com/${konto}/stand/main/stand.json`]
const ausText = (t) => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

async function holeStand(text) {
  const schluessel = await crypto.subtle.importKey('raw', ausText(text), 'AES-GCM', false, ['decrypt'])
  for (const url of STANDORTE) {
    try {
      const antwort = await fetch(url, { headers: { Accept: 'application/vnd.github.raw+json' }, cache: 'no-cache', credentials: 'omit' })
      if (!antwort.ok) continue
      const { iv, daten } = await antwort.json()
      const klar = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ausText(iv) }, schluessel, ausText(daten))
      return JSON.parse(new TextDecoder().decode(klar))
    } catch {
      // Dann die nächste Adresse
    }
  }
  return null
}

function malStand({ zeit, staende }, frisch) {
  finde('standzeit').textContent = t(frisch ? 'geaendert' : 'nichtErreichbar', { wann: `${tagname(zeit)}, ${uhrzeit.format(zeit)}` })
  finde('staende').replaceChildren(...staende.map(standkarte))
  finde('stand').hidden = false
}

async function zeigeStand() {
  const hole = (name) => lager('ablage', 'readonly', (l) => l.get(name)).catch(() => undefined)
  const schluessel = await hole('schluessel')
  if (typeof schluessel !== 'string') return
  const bekannt = await hole('stand')
  if (bekannt && finde('stand').hidden) malStand(bekannt, true)
  const neu = await holeStand(schluessel)
  // Ein Zwischenspeicher unterwegs kann noch eine ältere Fassung liefern.
  const gilt = neu && neu.zeit >= (bekannt?.zeit ?? 0) ? neu : bekannt
  if (!gilt) return
  malStand(gilt, !!neu)
  if (gilt === neu) await lager('ablage', 'readwrite', (l) => l.put(neu, 'stand')).catch(() => undefined)
}

/** So viele Mitteilungen stehen zuerst da, damit der Stand darunter nicht verschwindet. */
const KURZ = 5
let alle = false

async function zeigeVerlauf() {
  const ganze = (await lager('verlauf', 'readonly', (l) => l.getAll()).catch(() => [])).sort((a, b) => b.zeit - a.zeit)
  const liste = alle ? ganze : ganze.slice(0, KURZ)
  finde('aeltere').hidden = ganze.length <= KURZ
  finde('aeltere').textContent = alle ? t('weniger') : t('aeltere', { n: ganze.length - KURZ })
  let letzter = ''
  finde('verlauf').replaceChildren(
    ...liste.flatMap(({ titel, text, zeit, projekt, info, lang }) => {
      const zeile = baue('li', 'meldung', '')
      const [aufgabe = '', ...rest] = text.split('\n')
      const kopf = baue('div', 'kopf', '')
      kopf.append(baue('span', 'titel', titel), baue('time', 'zeit', uhrzeit.format(zeit)))
      zeile.append(kopf, baue('p', 'aufgabe', aufgabe), ...(rest.length ? [baue('p', 'ergebnis', rest.join(' '))] : []))
      // Der Name steht bei einem neuen Projektstand schon im Titel.
      const fuss = [projekt !== titel && projekt, info].filter(Boolean).join(', ')
      if (fuss) zeile.append(baue('p', 'zeit', fuss))
      if (lang) {
        const mehr = document.createElement('details')
        mehr.append(baue('summary', '', t('ganzesErgebnis')), baue('p', 'lang', lang))
        zeile.append(mehr)
      }
      const name = tagname(zeit)
      const neu = name !== letzter
      letzter = name
      return neu ? [baue('li', 'tag', name), zeile] : [zeile]
    })
  )
  finde('leer').hidden = ganze.length > 0
  finde('leeren').hidden = !ganze.length
}

/** Gehört das Skript zum Abo der Seite, kommt jede neue Meldung auch dort an. */
const starteAblage = () => navigator.serviceWorker?.register('/sw.js', { scope: '/' }).catch((f) => console.error('Verlauf aus', f))

const istApp = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches

const STUMM = 'stumm'
/** Antwortet der Push-Dienst nicht, bliebe die Seite sonst leer. */
const mitFrist = (versprechen, ms) =>
  Promise.race([versprechen, new Promise((_, nein) => setTimeout(() => nein(STUMM), ms))])

async function abo() {
  const da = await mitFrist(window.pushManager.getSubscription(), 6000)
  const key = da?.options.applicationServerKey
  // Ein Abo für einen alten Schlüssel nimmt Apple vom Mac nicht mehr an.
  return da && key && alsText(key) === schluessel() ? da : null
}

function code(a) {
  const { endpoint, keys } = a.toJSON()
  return `push1.${alsText(new TextEncoder().encode(JSON.stringify({ endpoint, p256dh: keys.p256dh, auth: keys.auth })))}`
}

async function pruefe() {
  if (!istApp) return zeige('browser')
  void starteAblage()
  if (!window.pushManager) return zeige('alt')
  if (!passt(schluessel())) return zeige('link')
  if (Notification.permission === 'denied') return zeige('gesperrt')
  let a
  try {
    a = await abo()
  } catch {
    return zeige('stumm')
  }
  await zeigeVerlauf()
  void zeigeStand()
  zeige(!a ? 'bereit' : localStorage.getItem('kopiert') === a.endpoint ? 'fertig' : 'code')
}

finde('weiter').addEventListener('click', () => {
  const k = ausLink(finde('link').value)
  if (!passt(k)) return sage(t('linkFalsch'))
  localStorage.setItem('schluessel', k)
  void pruefe()
})

finde('einschalten').addEventListener('click', async (e) => {
  const knopf = e.currentTarget
  knopf.disabled = true
  try {
    const alt = await mitFrist(window.pushManager.getSubscription(), 6000)
    if (alt && !(await abo())) await alt.unsubscribe()
    // Länger, weil hier die Frage von iOS auf eine Antwort wartet
    await mitFrist(window.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: schluessel() }), 60_000)
    await pruefe()
  } catch (f) {
    if (f === STUMM) return zeige('stumm')
    await pruefe()
    if (Notification.permission !== 'denied') sage(t('fehler', { grund: f.name }))
  } finally {
    knopf.disabled = false
  }
})

async function kopiere() {
  const a = await abo().catch(() => null)
  if (!a) return pruefe()
  try {
    await navigator.clipboard.writeText(code(a))
    localStorage.setItem('kopiert', a.endpoint)
    zeige('fertig')
    sage(t('kopiert'))
  } catch {
    sage(t('kopierenFehler'))
  }
}
finde('kopieren').addEventListener('click', kopiere)
finde('nochmal').addEventListener('click', kopiere)

// Löscht erst beim zweiten Tippen, zurückholen lässt sich nichts.
let sicher = 0
finde('leeren').addEventListener('click', async (e) => {
  const knopf = e.currentTarget
  if (Date.now() - sicher > 4000) {
    sicher = Date.now()
    knopf.textContent = t('leerenSicher')
    setTimeout(() => (knopf.textContent = t('leeren')), 4000)
    return
  }
  sicher = 0
  knopf.textContent = t('leeren')
  await lager('verlauf', 'readwrite', (l) => l.clear()).catch(() => sage(t('loeschenFehler')))
  await zeigeVerlauf()
})

finde('aeltere').addEventListener('click', () => {
  alle = !alle
  void zeigeVerlauf()
})

const erneuere = () => {
  void zeigeVerlauf()
  void zeigeStand()
}
navigator.serviceWorker?.addEventListener('message', erneuere)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) erneuere()
})

void pruefe()
