import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { bausteine, legeAb } from '../paket/lizenzen.mts'

// Electron wird erst beim ersten Bauen oder Starten geladen. Beim Paketieren fehlt es nie.
it.skipIf(!existsSync(join(__dirname, '../node_modules/electron/dist')))('legt die eigene Lizenz und die Texte aller Bausteine ab', () => {
  const ziel = join(mkdtempSync(join(tmpdir(), 'lizenz-test-')), 'lizenzen')
  legeAb(ziel)
  expect(readdirSync(ziel).sort()).toEqual(['Electron LICENSE.txt', 'Electron LICENSES.chromium.html', 'LICENSE-WORK-USE.md', 'LICENSE.md', 'NOTICE', 'Third-party licenses.txt'])
  const text = readFileSync(join(ziel, 'Third-party licenses.txt'), 'utf8')
  const { dependencies } = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')) as { dependencies: Record<string, string> }
  for (const [name, version] of Object.entries(dependencies)) expect(text).toContain(`${name} ${version} (`)
  expect(text).toContain('Paweł Kuna')
  // Jeder Text nennt, wem der Baustein gehört.
  expect(bausteine().filter((b) => !/copyright/i.test(b.text)).map((b) => b.name)).toEqual([])
  expect(readFileSync(join(ziel, 'LICENSE.md'), 'utf8')).toBe(readFileSync(join(__dirname, '../LICENSE.md'), 'utf8'))
  rmSync(join(ziel, '..'), { recursive: true })
})
