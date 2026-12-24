import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { baueSeite, texte } from '../push-seite/baue.mts'

const lies = (datei: string): string => readFileSync(join(__dirname, '../push-seite', datei), 'utf8')

it('verwendet auf der Seite genau die Texte, die es gibt', () => {
  const benutzt = new Set([
    ...[...lies('index.html').matchAll(/data-text="(\w+)"/g)].map((x) => x[1]!),
    ...[...lies('seite.js').matchAll(/\bt\(([^)]*?)'(\w+)'(?: : '(\w+)')?/g)].flatMap((x) => [x[2]!, ...(x[3] ? [x[3]] : [])])
  ])
  for (const sprache of ['de', 'en']) expect([...benutzt].sort(), sprache).toEqual(Object.keys(texte()[sprache]!).sort())
})

it('stellt die Seite vollständig zusammen, ohne Bauskript und ohne Adressen', () => {
  const o = mkdtempSync(join(tmpdir(), 'seite-test-'))
  baueSeite(o)
  expect(readdirSync(join(o, 'meldungen')).sort()).toEqual(['index.html', 'manifest.webmanifest', 'seite.css', 'seite.js', 'symbol.png', 'texte.js'])
  expect(readdirSync(join(o, 'meldungen-wurzel'))).toEqual(['sw.js'])
  expect(readFileSync(join(o, 'meldungen/texte.js'), 'utf8')).not.toMatch(/@|https?:/)
  rmSync(o, { recursive: true })
})
