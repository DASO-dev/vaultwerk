import { t } from '../../../shared/sprache'
import type { Ordnerfrage } from '../../../shared/vertrauen'

interface Offen {
  frage: Ordnerfrage
  antworte: (ja: boolean) => void
}
let offen: Offen | null = null
const hoerer = new Set<() => void>()
const setze = (neu: Offen | null): void => {
  offen = neu
  for (const h of hoerer) h()
}
export const beiFrage = (h: () => void): (() => void) => {
  hoerer.add(h)
  return () => hoerer.delete(h)
}
export const offeneFrage = (): Offen | null => offen

const frage = (f: Ordnerfrage): Promise<boolean> =>
  new Promise((fertig) => {
    // Eine ältere Frage gilt als abgelehnt, es steht immer nur eine da.
    offen?.antworte(false)
    setze({
      frage: f,
      antworte: (ja) => {
        setze(null)
        fertig(ja)
      }
    })
  })

/** Startet Claude. Kennt die App den Ordner noch nicht, fragt sie erst und versucht es nach einem Ja noch einmal. */
export async function mitVertrauen<T extends { art: string }>(starte: () => Promise<T>): Promise<Exclude<T, Ordnerfrage> | { art: 'fehler'; text: string }> {
  type Ohne = Exclude<T, Ordnerfrage>
  const e = await starte()
  if (e.art !== 'vertrauen') return e as Ohne
  const f = e as unknown as Ordnerfrage
  if (!(await frage(f))) return { art: 'fehler', text: t('vertrauen.abgelehnt') }
  if (!(await window.dashboard.vertraueOrdner(f.ordner))) return { art: 'fehler', text: t('lauf.codeWeg') }
  const neu = await starte()
  return neu.art === 'vertrauen' ? { art: 'fehler', text: t('claude.startFehler') } : (neu as Ohne)
}
