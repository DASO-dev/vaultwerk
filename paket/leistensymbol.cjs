// Zeichnet das Symbol für die Menüleiste nach src/main/leistensymbol.ts. Start: npx electron paket/leistensymbol.cjs
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="1.5 1.5 21 21" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8 4 7.2v9.6L12 21.2l8-4.4V7.2Z" stroke-width="1.5"/><path d="M8.4 8.6 12 15.6l3.6-7" stroke-width="2.3"/></svg>`
app.setPath('userData', mkdtempSync(join(tmpdir(), 'leistensymbol-')))
void app.whenReady().then(async () => {
  const fenster = new BrowserWindow({ show: false })
  await fenster.loadURL('about:blank')
  const zeichne = (groesse) =>
    fenster.webContents.executeJavaScript(`(async () => {
      const bild = new Image()
      bild.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}'
      await bild.decode()
      const flaeche = document.createElement('canvas')
      flaeche.width = flaeche.height = ${groesse}
      flaeche.getContext('2d').drawImage(bild, 0, 0, ${groesse}, ${groesse})
      return flaeche.toDataURL('image/png').split(',')[1]
    })()`)
  const [einfach, doppelt] = [await zeichne(18), await zeichne(36)]
  writeFileSync(
    join(__dirname, '../src/main/leistensymbol.ts'),
    `// Erzeugt von paket/leistensymbol.cjs, nicht von Hand ändern. PNG mit 18 und 36 Punkten.\nexport const symbol1 =\n  '${einfach}'\nexport const symbol2 =\n  '${doppelt}'\n`
  )
  app.quit()
})
