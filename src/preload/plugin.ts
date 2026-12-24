import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

const ruf = (name: string, ...werte: unknown[]): Promise<unknown> =>
  ipcRenderer.invoke(`plugin-api:${name}`, ...werte).catch((e: Error) => {
    // Der Vorspann von Electron hilft niemandem, der ein Plugin schreibt.
    throw new Error(e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, ''))
  })

/** Alles, was ein Plugin von der App bekommt. Beschrieben in docs/plugins.md */
contextBridge.exposeInMainWorld('vaultwerk', {
  apiVersion: 1,
  info: () => ruf('info'),
  setting: (id: string) => ruf('setting', id),
  notes: {
    list: () => ruf('notes.list'),
    read: (path: string) => ruf('notes.read', path),
    write: (path: string, text: string, version: string) => ruf('notes.write', path, text, version),
    create: (path: string, text: string) => ruf('notes.create', path, text),
    open: (path: string) => ruf('open', path),
    onChange: (callback: (paths: string[]) => void) => {
      const hoerer = (_: IpcRendererEvent, pfade: string[]): void => callback(pfade)
      ipcRenderer.on('plugin-api:changed', hoerer)
      return () => void ipcRenderer.removeListener('plugin-api:changed', hoerer)
    }
  },
  storage: {
    get: (key: string) => ruf('storage.get', key),
    set: (key: string, value: unknown) => ruf('storage.set', key, value)
  },
  notify: (text: string) => ruf('notify', text)
})
