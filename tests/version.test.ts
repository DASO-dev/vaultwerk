import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { istErsetzt } from '../src/main/version'

it('merkt, wenn die App unter der laufenden ausgetauscht wurde', async () => {
  const ordner = mkdtempSync(join(tmpdir(), 'version-test-'))
  const plist = join(ordner, 'Info.plist')
  const schreibe = (v: string): void => writeFileSync(plist, `<dict><key>CFBundleVersion</key><string>9</string>\n<key>CFBundleShortVersionString</key>\n\t<string>${v}</string></dict>`)
  schreibe('1.10.0')
  expect(await istErsetzt(plist, '1.10.0')).toBe(false)
  schreibe('1.10.1')
  expect(await istErsetzt(plist, '1.10.0')).toBe(true)
  // Kein Neustart auf Verdacht
  writeFileSync(plist, 'kaputt')
  expect(await istErsetzt(plist, '1.10.0')).toBe(false)
  expect(await istErsetzt(join(ordner, 'fehlt'), '1.10.0')).toBe(false)
  rmSync(ordner, { recursive: true })
})
