import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, screen, Tray } from 'electron'
import { join } from 'node:path'
import type { Einstellungen, Kuerzel } from '../shared/schnittstelle'
import type { Ablagefach } from './einstellungen'
import { t } from '../shared/sprache'
import { symbol1, symbol2 } from './leistensymbol'

const STANDARD: Kuerzel = { taste: 'Control+Alt+N', name: 'Ctrl + Option + N' }
/** Mindestens Cmd, Ctrl oder Option, damit normales Tippen nie etwas auslöst */
const erlaubt = /^(?=.*(?:Command|Control|Alt)\+)(?:(?:Command|Control|Alt|Shift)\+){1,4}(?:[A-Z0-9]|F(?:[1-9]|1[0-9])|Space)$/

type Panel = 'schnell' | 'leiste'

interface Optionen {
  /** Getrennter Speicherbereich des offenen Vaults */
  partition: string
  fach: Ablagefach
  /** Lädt die Oberfläche in ein Fenster. teil bestimmt, was sie zeigt. */
  lade: (fenster: BrowserWindow, teil: Panel) => void
  zeigeDashboard: (pfad?: string) => void
  /** Offene Aufgaben von heute */
  zaehle: () => Promise<number>
  /** In der Testkopie nur auf Wunsch, sonst stört sie die echte App. */
  aktiv: boolean
}

/** Schnellnotiz, Symbol in der Menüleiste und die Einstellungen dazu */
export class Extras {
  private tray: Tray | null = null
  private kuerzel = STANDARD
  private angemeldet = false
  private leiste = true
  private readonly panels = new Map<Panel, BrowserWindow>()
  private verstecktUm = 0

  constructor(private readonly o: Optionen) {
    ipcMain.handle('extras:lesen', () => this.stand())
    ipcMain.handle('extras:kuerzel', (_, k: Kuerzel) => this.setzeKuerzel(k))
    ipcMain.handle('extras:leiste', (_, an: unknown) => this.setzeLeiste(an === true))
    ipcMain.handle('extras:autostart', (_, an: unknown) => {
      if (o.aktiv && app.isPackaged) app.setLoginItemSettings({ openAtLogin: an === true })
      return this.stand()
    })
    ipcMain.handle('extras:schnellnotiz', () => {
      this.panels.get('leiste')?.hide()
      this.zeigeSchnellnotiz()
    })
    ipcMain.handle('extras:dashboard', (_, pfad: unknown) => {
      this.panels.get('leiste')?.hide()
      o.zeigeDashboard(typeof pfad === 'string' ? pfad : undefined)
    })
    ipcMain.handle('extras:schliessen', (e) => BrowserWindow.fromWebContents(e.sender)?.hide())
    ipcMain.handle('extras:hoehe', (e, hoehe: unknown) => {
      const panel = this.panels.get('leiste')
      if (typeof hoehe !== 'number' || !panel || panel.webContents !== e.sender) return
      panel.setSize(panel.getSize()[0]!, Math.round(Math.min(620, Math.max(120, hoehe))))
    })
  }

  async starte(): Promise<void> {
    const k = await this.o.fach.lies('kuerzel')
    if (istKuerzel(k)) this.kuerzel = k
    this.leiste = (await this.o.fach.lies('leiste')) !== false
    if (!this.o.aktiv) return
    this.angemeldet = this.melde(this.kuerzel)
    this.baueLeiste()
    app.on('will-quit', () => globalShortcut.unregisterAll())
  }

  /** Beim automatischen Start bleibt das Fenster zu, wenn das Symbol den Weg zurück bietet. */
  startetVersteckt(): boolean {
    return this.o.aktiv && this.leiste && app.isPackaged && app.getLoginItemSettings().wasOpenedAtLogin
  }

  private stand(): Einstellungen {
    const { status, openAtLogin } = app.getLoginItemSettings()
    return {
      kuerzel: this.kuerzel,
      kuerzelAktiv: this.angemeldet,
      leiste: this.leiste,
      autostart: status === 'requires-approval' ? 'freigeben' : openAtLogin ? 'an' : 'aus'
    }
  }

  private melde(k: Kuerzel): boolean {
    try {
      return globalShortcut.register(k.taste, () => this.schalteSchnellnotiz())
    } catch {
      return false
    }
  }

  /** Klappt das neue Kürzel nicht, bleibt das alte. */
  private async setzeKuerzel(k: unknown): Promise<boolean> {
    if (!istKuerzel(k)) return false
    if (k.taste === this.kuerzel.taste && this.angemeldet) return true
    if (this.o.aktiv) {
      if (!this.melde(k)) return false
      if (this.angemeldet) globalShortcut.unregister(this.kuerzel.taste)
      this.angemeldet = true
    }
    this.kuerzel = { taste: k.taste, name: k.name }
    await this.o.fach.setze('kuerzel', this.kuerzel)
    return true
  }

  private async setzeLeiste(an: boolean): Promise<void> {
    this.leiste = an
    await this.o.fach.setze('leiste', an)
    this.baueLeiste()
  }

  private baueLeiste(): void {
    if (!this.o.aktiv || !this.leiste) {
      this.tray?.destroy()
      this.tray = null
      this.panels.get('leiste')?.hide()
      return
    }
    if (this.tray) return
    const bild = nativeImage.createFromBuffer(Buffer.from(symbol1, 'base64'))
    bild.addRepresentation({ scaleFactor: 2, buffer: Buffer.from(symbol2, 'base64') })
    bild.setTemplateImage(true)
    const tray = new Tray(bild)
    this.tray = tray
    tray.setToolTip('Vaultwerk')
    tray.on('click', () => this.schalteLeiste())
    tray.on('right-click', () =>
      tray.popUpContextMenu(
        Menu.buildFromTemplate([
          { label: t('panel.oeffnen'), click: () => this.o.zeigeDashboard() },
          { label: t('menue.schnellnotiz'), click: () => this.zeigeSchnellnotiz() },
          { type: 'separator' },
          { label: t('menue.beenden'), click: () => app.quit() }
        ])
      )
    )
    void this.aktualisiere()
  }

  /** Zahl neben dem Symbol. Bei null offenen Aufgaben steht dort nichts. */
  async aktualisiere(): Promise<void> {
    if (!this.tray) return
    const offen = await this.o.zaehle().catch(() => 0)
    if (this.tray && !this.tray.isDestroyed()) this.tray.setTitle(offen ? ` ${offen}` : '', { fontType: 'monospacedDigit' })
  }

  private panel(teil: Panel): BrowserWindow {
    const da = this.panels.get(teil)
    if (da && !da.isDestroyed()) return da
    const [width, height] = teil === 'schnell' ? [480, 210] : [360, 420]
    const neu = new BrowserWindow({
      // Ein Panel nimmt Tastatureingaben an, ohne die App in den Vordergrund zu holen.
      type: 'panel',
      width,
      height,
      show: false,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      vibrancy: 'popover',
      visualEffectState: 'active',
      title: teil === 'schnell' ? t('schnellnotiz.titel') : t('leiste.heute'),
      webPreferences: {
        partition: this.o.partition,
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    neu.setAlwaysOnTop(true, 'pop-up-menu')
    neu.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    neu.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    neu.webContents.on('will-navigate', (e) => e.preventDefault())
    neu.on('closed', () => this.panels.delete(teil))
    if (teil === 'leiste') {
      neu.on('blur', () => {
        this.verstecktUm = Date.now()
        neu.hide()
      })
    }
    this.panels.set(teil, neu)
    this.o.lade(neu, teil)
    return neu
  }

  private zeige(panel: BrowserWindow): void {
    if (panel.webContents.isLoading()) panel.webContents.once('did-finish-load', () => panel.show())
    else panel.show()
  }

  zeigeSchnellnotiz(): void {
    const panel = this.panel('schnell')
    if (!panel.isVisible()) {
      const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      const [breite = 480] = panel.getSize()
      panel.setPosition(Math.round(a.x + (a.width - breite) / 2), Math.round(a.y + a.height * 0.22))
    }
    this.zeige(panel)
  }

  private schalteSchnellnotiz(): void {
    const panel = this.panels.get('schnell')
    if (panel?.isVisible() && panel.isFocused()) panel.hide()
    else this.zeigeSchnellnotiz()
  }

  private schalteLeiste(): void {
    // Der Klick auf das Symbol hat das offene Fenster schon über blur geschlossen.
    if (Date.now() - this.verstecktUm < 250) return
    const panel = this.panel('leiste')
    if (panel.isVisible()) return panel.hide()
    const s = this.tray!.getBounds()
    const { workArea: a } = screen.getDisplayMatching(s)
    const [breite = 360] = panel.getSize()
    const x = Math.min(a.x + a.width - breite - 8, Math.max(a.x + 8, Math.round(s.x + s.width / 2 - breite / 2)))
    panel.setPosition(x, Math.max(a.y, s.y + s.height) + 4)
    this.zeige(panel)
  }
}

export function istKuerzel(k: unknown): k is Kuerzel {
  const { taste, name } = (k ?? {}) as Partial<Kuerzel>
  return typeof taste === 'string' && erlaubt.test(taste) && typeof name === 'string' && name.length > 0 && name.length < 60
}
