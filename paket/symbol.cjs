// Zeichnet symbol.svg und legt daraus symbol.icns an. Start: npx electron paket/symbol.cjs
const { app, BrowserWindow } = require('electron')
const { execFileSync } = require('node:child_process')
const { mkdirSync, mkdtempSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const arbeit = mkdtempSync(join(tmpdir(), 'symbol-'))
app.setPath('userData', join(arbeit, 'profil'))
void app.whenReady().then(async () => {
  const fenster = new BrowserWindow({ show: false })
  await fenster.loadURL('about:blank')
  const svg = readFileSync(join(__dirname, 'symbol.svg')).toString('base64')
  const satz = join(arbeit, 'symbol.iconset')
  mkdirSync(satz)
  for (const groesse of [16, 32, 128, 256, 512]) {
    for (const faktor of [1, 2]) {
      const url = await fenster.webContents.executeJavaScript(`(async () => {
        const bild = new Image()
        bild.src = 'data:image/svg+xml;base64,${svg}'
        await bild.decode()
        const flaeche = document.createElement('canvas')
        flaeche.width = flaeche.height = ${groesse * faktor}
        flaeche.getContext('2d').drawImage(bild, 0, 0, flaeche.width, flaeche.height)
        return flaeche.toDataURL('image/png')
      })()`)
      const name = `icon_${groesse}x${groesse}${faktor === 2 ? '@2x' : ''}.png`
      writeFileSync(join(satz, name), Buffer.from(url.split(',')[1], 'base64'))
    }
  }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', satz, '-o', join(__dirname, 'symbol.icns')])
  app.quit()
})
