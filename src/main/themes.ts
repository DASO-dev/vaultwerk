import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { liesTheme, mitgelieferteThemes, STANDARD_THEME, THEME_ID, type Theme } from '../shared/themes'
import { erscheinungen, type Erscheinung } from '../shared/schnittstelle'

/** Größer ist kein Theme, nur eine falsche Datei. */
export const HOECHSTENS = 20_000

export function liesThemetext(text: string): Theme | null {
  if (text.length > HOECHSTENS) return null
  try {
    return liesTheme(JSON.parse(text))
  } catch {
    return null
  }
}

/** Eigene und installierte Themes, eine Datei pro Theme im Einstellungsordner. */
export class Themeablage {
  constructor(private readonly ordner: string) {}

  private datei(id: string): string {
    if (!THEME_ID.test(id)) throw new Error('Ungültige Kennung')
    return join(this.ordner, `${id}.json`)
  }

  async eigene(): Promise<Theme[]> {
    const namen = await readdir(this.ordner).catch(() => [])
    const alle = await Promise.all(namen.filter((n) => n.endsWith('.json')).map(async (n) => liesThemetext(await readFile(join(this.ordner, n), 'utf8').catch(() => ''))))
    // Der Dateiname entscheidet nichts, aber eine Kennung soll es nur einmal geben.
    return alle.filter((x, i): x is Theme => !!x && alle.findIndex((y) => y?.id === x.id) === i).sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Beim Start ohne Warten, damit das Fenster gleich in den richtigen Farben erscheint */
  finde(id: string): Theme | null {
    if (id === STANDARD_THEME || !THEME_ID.test(id)) return null
    const datei = this.datei(id)
    const eigenes = existsSync(datei) ? liesThemetext(readFileSync(datei, 'utf8')) : null
    return eigenes ?? mitgelieferteThemes().find((x) => x.id === id) ?? null
  }

  async sichere(roh: unknown): Promise<Theme> {
    const theme = liesTheme(roh)
    if (!theme || mitgelieferteThemes().some((x) => x.id === theme.id)) throw new Error('Kein gültiges Theme')
    await mkdir(this.ordner, { recursive: true })
    const datei = this.datei(theme.id)
    await writeFile(`${datei}.tmp`, `${JSON.stringify(theme, null, 2)}\n`)
    await rename(`${datei}.tmp`, datei)
    return theme
  }

  async loesche(id: string): Promise<void> {
    await rm(this.datei(id), { force: true })
  }
}

/** Gewähltes Theme und Erscheinungsbild aus den Einstellungen, sofort gelesen wie die Sprache */
export function liesAussehen(datei: string): { theme: string; erscheinung: Erscheinung } {
  try {
    const { theme, erscheinung } = JSON.parse(readFileSync(datei, 'utf8')) as { theme?: unknown; erscheinung?: unknown }
    return {
      theme: typeof theme === 'string' && THEME_ID.test(theme) ? theme : STANDARD_THEME,
      erscheinung: erscheinungen.find((e) => e === erscheinung) ?? 'system'
    }
  } catch {
    return { theme: STANDARD_THEME, erscheinung: 'system' }
  }
}
