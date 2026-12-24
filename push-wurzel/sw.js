// Legt jede eintreffende Mitteilung auf diesem Gerät ab, damit die Seite sie später zeigen kann. Sendet nichts.
// Liegt oben auf der Adresse, weil iOS das Push-Abo der Seite nur einem Skript für "/" zuordnet.
const HOECHSTENS = 100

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

async function merke(eintrag, schluessel) {
  const db = await oeffne()
  await new Promise((fertig, fehler) => {
    const t = db.transaction(['verlauf', 'ablage'], 'readwrite')
    const lager = t.objectStore('verlauf')
    lager.add(eintrag)
    const alle = lager.getAllKeys()
    alle.onsuccess = () => alle.result.slice(0, -HOECHSTENS).forEach((nr) => lager.delete(nr))
    // Als Text: Einen CryptoKey aus dem Hintergrund legt Safari in iOS 27 still als null ab.
    if (schluessel) t.objectStore('ablage').put(schluessel, 'schluessel')
    t.oncomplete = fertig
    t.onerror = t.onabort = () => fehler(t.error)
  })
  db.close()
  for (const fenster of await self.clients.matchAll({ type: 'window' })) fenster.postMessage('neu')
}

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  // iOS bringt die fertige Mitteilung mit und zeigt sie selbst an, auch wenn hier etwas schiefgeht.
  const fertige = e.notification
  const n = fertige ?? e.data?.json()?.notification
  if (!n) return
  const { zeit = Date.now(), projekt = '', info = '', lang = '', schluessel } = n.data ?? {}
  const eintrag = { titel: n.title, text: n.body ?? '', zeit, projekt, info, lang }
  const arbeit = [merke(eintrag, schluessel).catch((f) => console.error('Nicht abgelegt', f))]
  if (!fertige) arbeit.push(self.registration.showNotification(n.title, { body: n.body, lang: n.lang, data: n.data }))
  e.waitUntil(Promise.all(arbeit))
})
