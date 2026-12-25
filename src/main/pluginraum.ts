import { ipcMain, session, webContents, type BrowserWindow, type Session, type WebContents } from 'electron'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { plugintypen, type Manifest, type Recht } from '../shared/fremdplugins'
import { istAn, findePlugin, pluginwert } from '../shared/plugins'
import type { Eintrag, GeleseneNotiz, Speicherergebnis } from '../shared/schnittstelle'
import { sprache } from '../shared/sprache'
import type { Ablagefach } from './einstellungen'
import type { Fremdplugins } from './fremdplugins'

/** Bei jedem Schreiben entsteht eine Sicherung. Mehr als das braucht kein ehrliches Plugin. */
const SCHREIBEN = { hoechstens: 30, in: 10_000 }
const SPEICHER = 1_000_000
const NOTIZ = 2_000_000

export interface Pluginumfeld {
  plugins: Fremdplugins
  /** Eigener Speicher der Plugins für diesen Vault */
  fach: Ablagefach
  eintraege: () => readonly Eintrag[]
  lies: (pfad: string) => Promise<GeleseneNotiz | null>
  speichere: (pfad: string, text: string, version: string | null) => Promise<Speicherergebnis>
  oeffne: (pfad: string) => void
  hinweis: (text: string) => void
}

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "webrtc 'block'"
].join('; ')

const seite = (m: Manifest): string => `<!doctype html>
<html lang="${sprache()}">
<head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>${m.id}</title><link rel="stylesheet" href="/vaultwerk.css"><link rel="stylesheet" href="/style.css"></head>
<body><div id="app"></div><script type="module" src="/main.js"></script></body>
</html>`

/** Grundlage, damit ein Plugin ohne eigenes CSS schon passt. Die Farben kommen aus dem Theme der App. */
const GRUNDLAGE = `:root{color-scheme:light dark;font:14px/1.45 var(--vw-font,system-ui,sans-serif);color:var(--vw-text);background:transparent}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;padding:40px 32px 32px}
h1{margin:0 0 4px;font-size:30px;font-weight:700;letter-spacing:-.02em}
h2{margin:0 0 10px;font-size:15px;font-weight:600}
p{margin:0 0 8px}
.muted{color:var(--vw-text-muted)}
.card{padding:20px;border:1px solid var(--vw-line);border-radius:var(--vw-radius);background:var(--vw-card)}
button{height:28px;padding:0 13px;border:0;border-radius:min(14px,var(--vw-radius));background:var(--vw-hover);color:inherit;font:inherit;font-weight:500}
button.primary{background:var(--vw-accent);color:var(--vw-on-accent);font-weight:600}
input,select,textarea{padding:6px 10px;border:1px solid var(--vw-line);border-radius:min(9px,var(--vw-radius));background:var(--vw-card);color:inherit;font:inherit}
a{color:var(--vw-accent)}
:focus-visible{outline:2px solid var(--vw-accent);outline-offset:2px}
`

/** Kennung aus der Adresse plugin://<id>/ */
const idAus = (url: string): string => /^plugin:\/\/([a-z][a-z0-9-]{1,39})\/(?:[?#].*)?$/.exec(url)?.[1] ?? ''

/**
 * Hier laufen installierte Plugins: jedes in einem eigenen Prozess mit eigenem Speicherbereich, ohne Node, ohne
 * Internet und ohne Zugriff auf die Oberfläche der App. Was es will, geht über wenige Befehle, und jeder davon prüft
 * im Hauptprozess, wer fragt und was erlaubt wurde.
 */
export class Pluginraum {
  /** Welche Ansicht zu welchem Plugin gehört. Nur der Hauptprozess trägt hier ein. */
  private readonly raeume = new Map<number, string>()
  private readonly geschrieben = new Map<string, number[]>()
  /** Speicherbereich und das Plugin, dem er gehört */
  private readonly bereiche = new Map<Session, string>()

  constructor(
    private readonly umfeld: Pluginumfeld,
    private readonly preload: string
  ) {}

  /** Lässt im Fenster nur Ansichten von installierten, eingeschalteten Plugins zu und legt fest, wie sie laufen. */
  sichere(fenster: BrowserWindow): void {
    fenster.webContents.on('will-attach-webview', (ereignis, einstellungen, werte) => {
      const id = idAus(String(werte['src']))
      const plugin = id && this.umfeld.plugins.finde(id) ? findePlugin(id) : undefined
      if (!plugin || !istAn(plugin)) return ereignis.preventDefault()
      const partition = `plugin-${id}`
      this.bereiteVor(id, session.fromPartition(partition))
      // Was die Oberfläche mitschickt, zählt nicht. Es gilt nur, was hier steht.
      for (const k of Object.keys(einstellungen)) delete (einstellungen as Record<string, unknown>)[k]
      Object.assign(einstellungen, {
        partition,
        preload: this.preload,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        nodeIntegrationInWorker: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
        plugins: false,
        spellcheck: false,
        enableWebSQL: false
      })
      werte['partition'] = partition
      delete werte['allowpopups']
    })
    fenster.webContents.on('did-attach-webview', (_, inhalt) => {
      // Ohne Proxy darf auch WebRTC nicht hinaus, und einen Proxy gibt es nicht.
      inhalt.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
      inhalt.setWindowOpenHandler(() => ({ action: 'deny' }))
      const id = inhalt.id
      const plugin = this.bereiche.get(inhalt.session)
      if (!plugin) return inhalt.close()
      this.raeume.set(id, plugin)
      inhalt.on('will-frame-navigate', (e) => e.preventDefault())
      inhalt.on('will-redirect', (e) => e.preventDefault())
      inhalt.once('destroyed', () => this.raeume.delete(id))
    })
  }

  private bereiteVor(id: string, sitzung: Session): void {
    if (this.bereiche.has(sitzung)) return
    this.bereiche.set(sitzung, id)
    sitzung.setPermissionRequestHandler((_, __, antwort) => antwort(false))
    sitzung.setPermissionCheckHandler(() => false)
    sitzung.setDevicePermissionHandler(() => false)
    sitzung.on('will-download', (e) => e.preventDefault())
    // Drei Riegel gegen das Internet: die Regeln der Seite, dieser Filter und ein Proxy, den es nicht gibt.
    sitzung.webRequest.onBeforeRequest((anfrage, antwort) => antwort({ cancel: !anfrage.url.startsWith(`plugin://${id}/`) && !/^(?:data|blob):/.test(anfrage.url) }))
    void sitzung.setProxy({ mode: 'fixed_servers', proxyRules: '127.0.0.1:9', proxyBypassRules: '<-loopback>' })
    sitzung.protocol.handle('plugin', (anfrage) => this.liefere(id, anfrage.url))
  }

  private async liefere(id: string, adresse: string): Promise<Response> {
    const url = new URL(adresse)
    const manifest = this.umfeld.plugins.finde(id)
    if (url.host !== id || !manifest) return new Response(null, { status: 403 })
    const pfad = decodeURIComponent(url.pathname.slice(1))
    const antwort = (inhalt: string | Uint8Array<ArrayBuffer>, typ: string): Response =>
      new Response(inhalt, {
        headers: { 'content-type': `${typ}; charset=utf-8`, 'content-security-policy': CSP, 'x-dns-prefetch-control': 'off', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }
      })
    if (!pfad) return antwort(seite(manifest), 'text/html')
    if (pfad === 'vaultwerk.css') return antwort(GRUNDLAGE, 'text/css')
    const datei = this.umfeld.plugins.datei(id, pfad)
    try {
      if (!datei) throw new Error('Nicht erlaubt')
      return antwort(new Uint8Array(await readFile(datei)), plugintypen[pfad.split('.').at(-1)!.toLowerCase()]!)
    } catch {
      return pfad === 'style.css' ? antwort('', 'text/css') : new Response(null, { status: 404 })
    }
  }

  /** Die Befehle für Plugins. Wer fragt, steht im Absender, nicht in der Frage. */
  starte(): void {
    const befehl = <A extends unknown[]>(name: string, recht: Recht | null, tu: (m: Manifest, ...werte: A) => unknown): void => {
      ipcMain.handle(`plugin-api:${name}`, async (e, ...werte: unknown[]) => {
        const id = this.raeume.get(e.sender.id)
        const manifest = id ? this.umfeld.plugins.finde(id) : null
        const plugin = id ? findePlugin(id) : undefined
        if (!manifest || !plugin || !istAn(plugin) || e.senderFrame !== e.sender.mainFrame) throw new Error('Not allowed')
        if (recht && !manifest.permissions.includes(recht)) throw new Error(`Missing permission: ${recht}`)
        return tu(manifest, ...(werte as A))
      })
    }
    const u = this.umfeld
    const text = (wert: unknown, laenge: number): string => {
      if (typeof wert !== 'string' || wert.length > laenge) throw new Error('Invalid value')
      return wert
    }
    const schreibe = async (m: Manifest, pfad: unknown, inhalt: unknown, version: string | null): Promise<unknown> => {
      this.zaehle(m.id)
      const e = await u.speichere(text(pfad, 1000), text(inhalt, NOTIZ), version)
      return e.art === 'gespeichert' ? { ok: true, version: e.version } : { ok: false, reason: e.fremd ? 'changed' : 'missing' }
    }
    befehl('info', null, (m) => ({ id: m.id, version: m.version, language: sprache(), permissions: m.permissions }))
    befehl('setting', null, (m, feld: unknown) => (m.settings.some((s) => s.id === feld) ? pluginwert(m.id, String(feld)) : null))
    befehl('notes.list', 'notes.read', () => u.eintraege().filter((e) => e.art === 'notiz').map((e) => ({ path: e.pfad, modified: e.geaendert, size: e.groesse })))
    befehl('notes.read', 'notes.read', async (_, pfad: unknown) => {
      const n = await u.lies(text(pfad, 1000))
      return n && { text: n.text, version: n.version, writable: n.schreibbar }
    })
    befehl('notes.write', 'notes.write', (m, pfad: unknown, inhalt: unknown, version: unknown) => schreibe(m, pfad, inhalt, text(version, 100)))
    befehl('notes.create', 'notes.write', (m, pfad: unknown, inhalt: unknown) => schreibe(m, pfad, inhalt, null))
    befehl('open', null, (_, pfad: unknown) => {
      const ziel = u.eintraege().find((e) => e.pfad === pfad && e.art === 'notiz')
      if (ziel) u.oeffne(ziel.pfad)
      return !!ziel
    })
    befehl('notify', null, (m, satz: unknown) => u.hinweis(`${findePlugin(m.id)?.name() ?? m.id}: ${text(satz, 300).replace(/\s+/g, ' ')}`))
    befehl('storage.get', null, async (m, name: unknown) => ((await u.fach.lies(m.id)) as Record<string, unknown> | undefined)?.[text(name, 100)] ?? null)
    befehl('storage.set', null, async (m, name: unknown, wert: unknown) => {
      const neu = { ...((await u.fach.lies(m.id)) as Record<string, unknown> | undefined), [text(name, 100)]: wert }
      if (JSON.stringify(neu).length > SPEICHER) throw new Error('Storage is full')
      await u.fach.setze(m.id, neu)
    })
  }

  private zaehle(id: string): void {
    const jetzt = Date.now()
    const zuletzt = (this.geschrieben.get(id) ?? []).filter((x) => x > jetzt - SCHREIBEN.in)
    if (zuletzt.length >= SCHREIBEN.hoechstens) throw new Error('Too many changes, please slow down')
    this.geschrieben.set(id, [...zuletzt, jetzt])
  }

  /** Sagt Plugins, die lesen dürfen, welche Notizen sich geändert haben. */
  meldeAenderung(pfade: readonly string[]): void {
    const notizen = pfade.filter((p) => /\.md$/i.test(p))
    if (!notizen.length) return
    for (const [nr, id] of this.raeume) {
      if (this.umfeld.plugins.finde(id)?.permissions.includes('notes.read')) webContents.fromId(nr)?.send('plugin-api:changed', notizen)
    }
  }

  async vergiss(id: string): Promise<void> {
    await this.umfeld.fach.setze(id, undefined)
  }
}

/** Alle übrigen Befehle der App sind für Plugins gesperrt, auch wenn eines aus seinem Preload ausbräche. */
export function sperreFuerPlugins(): void {
  const istPlugin = (inhalt: WebContents): boolean => inhalt.getType() === 'webview'
  const handle = ipcMain.handle.bind(ipcMain)
  ipcMain.handle = (kanal, tu) =>
    handle(kanal, (e, ...werte) => {
      if (!kanal.startsWith('plugin-api:') && istPlugin(e.sender)) throw new Error('Not allowed')
      return tu(e, ...werte) as unknown
    })
  const on = ipcMain.on.bind(ipcMain)
  ipcMain.on = (kanal, tu) => on(kanal, (e, ...werte: unknown[]) => void (istPlugin(e.sender) ? (e.returnValue = null) : tu(e, ...werte)))
}

export const pluginPreload = (ordner: string): string => join(ordner, '../preload/plugin.js')
