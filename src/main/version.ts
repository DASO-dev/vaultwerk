import { readFile } from 'node:fs/promises'

export const liesVersion = (plist: string): string =>
  /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1]?.trim() ?? ''

/**
 * Wurde die App im Programme-Ordner ersetzt, während sie läuft? Dann passen Oberfläche und Hauptprozess nicht mehr
 * zusammen, und macOS sperrt dem laufenden Programm den Zugriff auf den Schreibtisch. Hilft nur ein Neustart.
 */
export async function istErsetzt(plist: string, laeuft: string): Promise<boolean> {
  // Mitten im Austausch fehlt die Datei kurz. Dann beim nächsten Mal.
  const liegt = liesVersion(await readFile(plist, 'utf8').catch(() => ''))
  return liegt !== '' && liegt !== laeuft
}
