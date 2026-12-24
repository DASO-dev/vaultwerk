// Zeichnet das Symbol der Push-Seite. iOS rundet die Ecken selbst, deshalb füllt es die ganze Fläche. Start: npx electron paket/pushsymbol.cjs
const { app, BrowserWindow } = require('electron')
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

app.setPath('userData', mkdtempSync(join(tmpdir(), 'pushsymbol-')))
void app.whenReady().then(async () => {
  const fenster = new BrowserWindow({ show: false })
  await fenster.loadURL('about:blank')
  const svg = readFileSync(join(__dirname, 'symbol.svg'), 'utf8').replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"').replace('rx="186"', 'rx="0"')
  const url = await fenster.webContents.executeJavaScript(`(async () => {
    const bild = new Image()
    bild.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}'
    await bild.decode()
    const flaeche = document.createElement('canvas')
    flaeche.width = flaeche.height = 512
    flaeche.getContext('2d').drawImage(bild, 0, 0, 512, 512)
    return flaeche.toDataURL('image/png')
  })()`)
  writeFileSync(join(__dirname, '../push-seite/symbol.png'), Buffer.from(url.split(',')[1], 'base64'))
  app.quit()
})
