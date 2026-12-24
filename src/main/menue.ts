import { app, Menu, type BrowserWindow } from 'electron'
import type { Befehl, Menuereiter } from '../shared/schnittstelle'
import { t } from '../shared/sprache'

export function setzeMenue(
  fenster: () => BrowserWindow | null,
  oeffne: () => void,
  schnellnotiz: () => void,
  lizenzen: () => void,
  folge: readonly Menuereiter[]
): void {
  const eintrag = (label: string, befehl: Befehl, taste?: string): Electron.MenuItemConstructorOptions => ({
    label,
    ...(taste ? { accelerator: taste } : {}),
    // Ist das Fenster zu, öffnet der Befehl es erst einmal wieder.
    click: () => (fenster() ? fenster()!.webContents.send('app:befehl', befehl) : oeffne())
  })

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Vaultwerk',
        submenu: [
          { role: 'about', label: t('menue.ueber') },
          { label: t('menue.lizenzen'), click: lizenzen },
          { type: 'separator' },
          eintrag(t('menue.einstellungen'), 'einstellungen', 'Cmd+,'),
          { type: 'separator' },
          { role: 'hide', label: t('menue.ausblenden') },
          { role: 'hideOthers', label: t('menue.andereAusblenden') },
          { role: 'unhide', label: t('menue.alleEinblenden') },
          { type: 'separator' },
          { role: 'quit', label: t('menue.beenden') }
        ]
      },
      {
        label: t('menue.ablage'),
        submenu: [eintrag(t('neueNotiz.titel'), 'neueNotiz', 'Cmd+N'), { label: t('menue.schnellnotiz'), click: schnellnotiz }, eintrag(t('menue.sichern'), 'sichern', 'Cmd+S')]
      },
      {
        label: t('menue.bearbeiten'),
        submenu: [
          { role: 'undo', label: t('menue.widerrufen') },
          { role: 'redo', label: t('menue.wiederholen') },
          { type: 'separator' },
          { role: 'cut', label: t('menue.ausschneiden') },
          { role: 'copy', label: t('menue.kopieren') },
          { role: 'paste', label: t('menue.einsetzen') },
          { role: 'selectAll', label: t('menue.allesAuswaehlen') }
        ]
      },
      {
        label: t('menue.geheZu'),
        submenu: [
          eintrag(t('menue.suchen'), 'suche', 'Cmd+K'),
          { type: 'separator' },
          ...folge.map((r, i) => eintrag(r.name, r.id, i < 9 ? `Cmd+${i + 1}` : undefined)),
          { type: 'separator' },
          eintrag(t('menue.zurueck'), 'zurueck', 'Alt+Cmd+Left'),
          eintrag(t('menue.vor'), 'vor', 'Alt+Cmd+Right')
        ]
      },
      {
        label: t('menue.darstellung'),
        submenu: [
          { role: 'zoomIn', label: t('menue.groesser') },
          { role: 'zoomOut', label: t('menue.kleiner') },
          { role: 'resetZoom', label: t('menue.originalgroesse') },
          { type: 'separator' },
          { role: 'togglefullscreen', label: t('menue.vollbild') },
          ...(app.isPackaged
            ? []
            : ([
                { type: 'separator' },
                { role: 'reload', label: t('menue.neuLaden') },
                { role: 'toggleDevTools', label: t('menue.entwickler') }
              ] satisfies Electron.MenuItemConstructorOptions[]))
        ]
      },
      {
        label: t('menue.fenster'),
        submenu: [
          { role: 'minimize', label: t('menue.imDock') },
          { role: 'zoom', label: t('menue.zoomen') },
          eintrag(t('menue.tabSchliessen'), 'tabSchliessen', 'Cmd+W'),
          { role: 'close', label: t('menue.fensterSchliessen'), accelerator: 'Shift+Cmd+W' }
        ]
      }
    ])
  )
}
