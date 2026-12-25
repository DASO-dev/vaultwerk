/** Farben für eine Erscheinung, immer als #rrggbb. Englische Namen, weil Themes als Dateien weitergegeben werden. */
export const farbnamen = ['accent', 'text', 'background', 'glow1', 'glow2', 'card', 'project', 'area', 'knowledge'] as const
export type Farbname = (typeof farbnamen)[number]
export type Farben = Record<Farbname, string>

/**
 * Bausteine für ein ganz anderes Design. Jeder steht für sich, deshalb passt jede Mischung zusammen. Was sie bewirken,
 * steht in src/renderer/src/gestalt.css. Der erste Wert ist die eingebaute Gestaltung.
 */
export const bausteine = {
  /** Wo das Menü steht */
  menu: ['left', 'icons', 'top', 'dock'],
  /** Wie Seiten ihre Karten anordnen */
  page: ['columns', 'tiles', 'newspaper', 'focus', 'list'],
  cards: ['glass', 'flat', 'lines', 'plain'],
  font: ['system', 'rounded', 'serif', 'mono'],
  symbols: ['line', 'bold', 'duotone', 'objects', 'letters', 'none']
} as const
export type Baustein = keyof typeof bausteine
export type Layout = { [B in Baustein]: (typeof bausteine)[B][number] }
export const bausteinnamen = Object.keys(bausteine) as Baustein[]
export const STANDARD_LAYOUT: Layout = { menu: 'left', page: 'columns', cards: 'glass', font: 'system', symbols: 'line' }

/** Unbekanntes wird zur eingebauten Gestaltung. So öffnet auch eine ältere App ein neueres Design. */
export function liesLayout(roh: unknown): Layout {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const l = Object.fromEntries(bausteinnamen.map((b) => [b, (bausteine[b] as readonly unknown[]).includes(r[b]) ? r[b] : STANDARD_LAYOUT[b]])) as Layout
  // Ein Menü ohne Namen und ohne Symbole wäre leer.
  return l.symbols === 'none' && (l.menu === 'icons' || l.menu === 'dock') ? { ...l, symbols: 'line' } : l
}
export const istStandardLayout = (l: Layout): boolean => bausteinnamen.every((b) => l[b] === STANDARD_LAYOUT[b])

export interface Theme {
  id: string
  name: string
  author: string
  version: string
  light: Farben
  dark: Farben
  /** Rundung der Karten in Punkten, 0 bis 28 */
  radius: number
  /** Wie deckend Karten sind, 0 bis 100 */
  glass: number
  layout: Layout
}

export const THEME_ID = /^[a-z][a-z0-9-]{1,39}$/
/** Die eingebaute Gestaltung aus design.css. Sie hat keine Datei. */
export const STANDARD_THEME = 'vaultwerk'
const HEX = /^#[0-9a-f]{6}$/i
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/

/** Vorlage für eigene Themes, nah an der eingebauten Gestaltung */
export const ausgangstheme = (): Theme => ({
  id: 'neu',
  name: '',
  author: '',
  version: '1.0.0',
  light: { accent: '#0a66d8', text: '#16202c', background: '#e9eff5', glow1: '#cfe3f6', glow2: '#d5ebe8', card: '#ffffff', project: '#0a66d8', area: '#c04a8a', knowledge: '#8a6d00' },
  dark: { accent: '#5aa9ff', text: '#edf2f8', background: '#10161e', glow1: '#1b3350', glow2: '#143437', card: '#2b333d', project: '#4a9bf5', area: '#d65fa8', knowledge: '#b08d1a' },
  radius: 16,
  glass: 66,
  layout: STANDARD_LAYOUT
})

const zahl = (wert: unknown, von: number, bis: number, sonst: number): number =>
  typeof wert === 'number' && Number.isFinite(wert) ? Math.round(Math.min(bis, Math.max(von, wert))) : sonst
const zeile = (wert: unknown, laenge: number): string => (typeof wert === 'string' ? wert.replace(/\s+/g, ' ').trim().slice(0, laenge) : '')

/**
 * Liest ein Theme aus einer Datei. null, wenn etwas Wichtiges fehlt. Angenommen werden nur Farben, Zahlen und die Namen der Bausteine, damit
 * ein fremdes Theme nie mehr ändern kann als das Aussehen.
 */
export function liesTheme(roh: unknown): Theme | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null
  const r = roh as Record<string, unknown>
  const farben = (wert: unknown): Farben | null => {
    const f = (wert ?? {}) as Record<string, unknown>
    return farbnamen.every((n) => typeof f[n] === 'string' && HEX.test(f[n])) ? (Object.fromEntries(farbnamen.map((n) => [n, String(f[n]).toLowerCase()])) as Farben) : null
  }
  const light = farben(r['light'])
  const dark = farben(r['dark'])
  const name = zeile(r['name'], 40)
  if (!light || !dark || !name || typeof r['id'] !== 'string' || !THEME_ID.test(r['id']) || r['id'] === STANDARD_THEME) return null
  return {
    id: r['id'],
    name,
    author: zeile(r['author'], 60),
    version: typeof r['version'] === 'string' && VERSION.test(r['version']) ? r['version'] : '1.0.0',
    light,
    dark,
    radius: zahl(r['radius'], 0, 28, 16),
    glass: zahl(r['glass'], 0, 100, 66),
    layout: liesLayout(r['layout'])
  }
}

/** Mitgelieferte Themes. Jede Datei in library/themes ist eins. */
const dateien = import.meta.glob<unknown>('../../library/themes/*.json', { eager: true, import: 'default' })
export const mitgelieferteThemes = (): Theme[] =>
  Object.values(dateien).flatMap((d) => liesTheme(d) ?? []).sort((a, b) => a.name.localeCompare(b.name))

type Rgb = [number, number, number]
const alsRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const alsHex = (rgb: readonly number[]): string => `#${rgb.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('')}`
const mische = (a: string, b: string, anteilB: number): string => {
  const [x, y] = [alsRgb(a), alsRgb(b)]
  return alsHex(x.map((v, i) => v + (y[i]! - v) * anteilB))
}
const durchsichtig = (hex: string, deckung: number): string => `rgb(${alsRgb(hex).join(' ')} / ${Number(deckung.toFixed(3))})`

/** Kontrast nach WCAG, 1 bis 21. Für normalen Text sollten es mindestens 4,5 sein. */
export function kontrast(a: string, b: string): number {
  const hell = (hex: string): number => {
    const [r, g, bl] = alsRgb(hex).map((v) => {
      const s = v / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }) as Rgb
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [x, y] = [hell(a), hell(b)].sort((p, q) => q - p) as [number, number]
  return (x + 0.05) / (y + 0.05)
}

/** Schrift auf der Akzentfarbe: das Lesbarere von Hell und Dunkel */
const aufFarbe = (farbe: string): string => (kontrast('#ffffff', farbe) >= kontrast('#0b1118', farbe) ? '#ffffff' : '#0b1118')

/** Was in einem Theme schlecht zu lesen wäre */
export function schlechtLesbar(theme: Theme): { erscheinung: 'light' | 'dark'; was: 'text' | 'accent' }[] {
  return (['light', 'dark'] as const).flatMap((e) => {
    const f = theme[e]
    const gruende = [f.background, f.card, mische(f.background, f.card, theme.glass / 100)]
    return [
      ...(gruende.some((g) => kontrast(f.text, g) < 4.5) ? [{ erscheinung: e, was: 'text' as const }] : []),
      ...(gruende.some((g) => kontrast(f.accent, g) < 3) ? [{ erscheinung: e, was: 'accent' as const }] : [])
    ]
  })
}

/** Werte für die Variablen aus design.css. Alles, was nicht hier steht, bleibt, wie es dort ist. */
export function alsVariablen(theme: Theme): Record<string, string> {
  const { light: h, dark: d } = theme
  const beide = (wie: (f: Farben, dunkel: boolean) => string): string => `light-dark(${wie(h, false)}, ${wie(d, true)})`
  const deckung = theme.glass / 100
  return {
    '--akzent': beide((f) => f.accent),
    '--auf-akzent': beide((f) => aufFarbe(f.accent)),
    '--text': beide((f) => f.text),
    '--text-leise': beide((f) => mische(f.text, f.background, 0.26)),
    '--grund': beide((f) => f.background),
    '--schein-1': beide((f) => f.glow1),
    '--schein-2': beide((f) => f.glow2),
    '--glas': beide((f, dunkel) => durchsichtig(f.card, dunkel ? 0.12 + 0.88 * deckung : deckung)),
    '--glas-rand': beide((f, dunkel) => (dunkel ? durchsichtig(f.text, 0.14) : durchsichtig(mische(f.card, '#ffffff', 0.5), 0.95))),
    '--glas-kante': beide((f, dunkel) => (dunkel ? 'rgb(0 0 0 / 0.35)' : durchsichtig(f.text, 0.09))),
    '--blatt': beide((f, dunkel) => durchsichtig(dunkel ? mische(f.background, f.card, 0.45) : f.card, 0.86)),
    '--blatt-fest': beide((f, dunkel) => (dunkel ? mische(f.background, f.card, 0.5) : f.card)),
    '--linie': beide((f) => durchsichtig(f.text, 0.13)),
    '--hebung': beide((f, dunkel) => durchsichtig(f.text, dunkel ? 0.1 : 0.07)),
    '--rollbalken': beide((f) => durchsichtig(f.text, 0.26)),
    '--leiste': beide((f) => durchsichtig(f.background, 0.6)),
    '--thema-projekt': beide((f) => f.project),
    '--auf-projekt': beide((f) => aufFarbe(f.project)),
    '--thema-bereich': beide((f) => f.area),
    '--auf-bereich': beide((f) => aufFarbe(f.area)),
    '--thema-wissen': beide((f) => f.knowledge),
    '--auf-wissen': beide((f) => aufFarbe(f.knowledge)),
    '--radius': `${theme.radius}px`,
    '--radius-klein': `${Math.round(theme.radius * 0.56)}px`
  }
}
export const variablennamen = Object.keys(alsVariablen(ausgangstheme()))

function alsHsl(hex: string): [number, number, number] {
  const [r, g, b] = alsRgb(hex).map((v) => v / 255) as Rgb
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]
}
function ausHsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number): number => {
    const k = (n + h / 30) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return alsHex([f(0), f(8), f(4)])
}

/** Baut aus einer einzigen Farbe ein ganzes, lesbares Theme. */
export function ausAkzent(akzent: string, theme: Theme): Theme {
  const [h, roh] = alsHsl(akzent)
  const s = Math.max(0.12, Math.min(0.85, roh))
  const zarte = Math.min(0.42, s)
  /** Dunkelt oder hellt die Farbe ab, bis sie auf dem Grund gut zu sehen ist. */
  const sichtbar = (grund: string, start: number, schritt: number): string => {
    let l = start
    while (kontrast(ausHsl(h, s, l), grund) < 4.6 && l > 0.05 && l < 0.95) l += schritt
    return ausHsl(h, s, l)
  }
  const hell = { background: ausHsl(h, zarte * 0.6, 0.945), card: '#ffffff', text: ausHsl(h, 0.28, 0.12) }
  const dunkel = { background: ausHsl(h, zarte * 0.55, 0.085), card: ausHsl(h, zarte * 0.35, 0.21), text: ausHsl(h, 0.22, 0.94) }
  const neben = (h + 45) % 360
  return {
    ...theme,
    light: { ...theme.light, ...hell, accent: sichtbar(hell.background, 0.46, -0.01), glow1: ausHsl(h, zarte, 0.87), glow2: ausHsl(neben, zarte * 0.8, 0.885), project: sichtbar(hell.background, 0.46, -0.01) },
    dark: { ...theme.dark, ...dunkel, accent: sichtbar(dunkel.card, 0.66, 0.01), glow1: ausHsl(h, zarte, 0.2), glow2: ausHsl(neben, zarte * 0.8, 0.15), project: sichtbar(dunkel.card, 0.62, 0.01) }
  }
}

/** Kennung für ein eigenes Theme aus seinem Namen, die es noch nicht gibt */
export function neueKennung(name: string, vergeben: ReadonlySet<string>): string {
  const basis = `eigen-${name.toLowerCase().replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`.slice(0, 34).replace(/-$/, '')
  if (!vergeben.has(basis)) return basis
  let n = 2
  while (vergeben.has(`${basis}-${n}`)) n++
  return `${basis}-${n}`
}
