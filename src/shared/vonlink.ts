/** Stelle in einem öffentlichen Repository bei GitHub */
export interface Linkziel {
  besitzer: string
  ablage: string
  /** Zweig, Tag oder Commit. Leer heißt: der übliche */
  stand: string
  /** Ordner darin, leer für ganz oben */
  pfad: string
}

/** Liegen hinter einem Link mehrere, wählt der Benutzer einen aus. */
export interface Linkfund {
  name: string
  pfad: string
}

const NAME = /^[\w.-]{1,100}$/

/** Versteht Adressen aus dem Browser und die Kurzform "besitzer/ablage". null, wenn es keine Stelle bei GitHub ist */
export function liesGithubLink(eingabe: string): Linkziel | null {
  const roh = eingabe.trim().replace(/^<|>$/g, '').replace(/\/+$/, '')
  let teile: string[]
  let datei = false
  if (/^[\w.-]+\/[\w.-]+$/.test(roh)) teile = roh.split('/')
  else {
    let url: URL
    try {
      url = new URL(/^https?:\/\//i.test(roh) ? roh : `https://${roh}`)
      teile = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    } catch {
      return null
    }
    const wirt = url.hostname.toLowerCase().replace(/^www\./, '')
    if (wirt === 'raw.githubusercontent.com') {
      teile = [...teile.slice(0, 2), 'blob', ...(teile[2] === 'refs' && teile[3] === 'heads' ? teile.slice(4) : teile.slice(2))]
    } else if (wirt !== 'github.com') return null
  }
  const [besitzer = '', ablage = '', art, stand = '', ...rest] = teile
  const name = ablage.replace(/\.git$/, '')
  if (!NAME.test(besitzer) || !NAME.test(name) || name === '.' || name === '..') return null
  if (art !== undefined && art !== 'tree' && art !== 'blob') return null
  if (art && !/^[\w.-]{1,200}$/.test(stand)) return null
  if (rest.some((t) => t === '..' || t === '.' || /[\\/]/.test(t))) return null
  datei = art === 'blob'
  return { besitzer, ablage: name, stand, pfad: (datei ? rest.slice(0, -1) : rest).join('/') }
}
