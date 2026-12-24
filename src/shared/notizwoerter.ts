import { normal } from './pfad'
import { alleTexte, inAllenSprachen, kenntSprache, satzIn, type Text, type Werte } from './sprache'

/**
 * Wörter, die in Notizen eine Bedeutung haben, zum Beispiel die Überschrift "Nächste Schritte". Verstanden werden immer
 * alle Sprachen, egal welche eingestellt ist. Im Code steht das deutsche Wort, die übrigen stehen in sprachen/.
 */
type Schluessel = Extract<Text, `notiz.${string}` | `ordner.${string}` | `vorlage.${string}`>
const teile = (text: string): string[] => text.split('|').map((w) => w.trim()).filter(Boolean)
const fassungen = (s: Schluessel): Set<string> => new Set(inAllenSprachen(s).flatMap(teile).map(normal))
const gruppen = new Map(alleTexte().filter((s): s is Schluessel => /^(notiz|ordner|vorlage)\./.test(s)).map((s) => [s, fassungen(s)]))

/** Sprache, in der neue Notizen entstehen. Sie gehört zum Vault und nicht zur App. */
let schreibt = 'de'
export const notizsprache = (): string => schreibt
export const setzeNotizsprache = (code: string): void => void (schreibt = kenntSprache(code) ? code : 'de')

/** Wort oder Satz für neue Notizen, in der Sprache des Vaults */
export const wort = (s: Schluessel, werte: Werte = {}, sprache = schreibt): string =>
  s.startsWith('vorlage.') ? satzIn(sprache, s, werte) : teile(satzIn(sprache, s))[0]!

/** Überschrift für einen neuen Abschnitt. deutsch ist das Wort, das im Code steht. */
export const ueberschriftFuer = (deutsch: string): string => {
  const s = [...gruppen.keys()].find((k) => k.startsWith('notiz.') && normal(teile(satzIn('de', k))[0]!) === normal(deutsch))
  return s ? wort(s) : deutsch
}

/** Kennt irgendeine Sprache dieses Wort dafür? */
export const heisst = (text: string, s: Schluessel): boolean => gruppen.get(s)!.has(normal(text.trim()))

const ueberschriften = [...gruppen].flatMap(([s, g]) => (s.startsWith('notiz.') ? [g] : []))

/** Heißt die Überschrift so, in irgendeiner Sprache? wort ist das deutsche Wort. Andere Wörter gelten nur wörtlich. */
export function bedeutet(titel: string, wort: string): boolean {
  const [a, b] = [normal(titel.trim()), normal(wort)]
  return a === b || ueberschriften.some((g) => g.has(b) && g.has(a))
}

/** Alle Fassungen als Teil eines Musters, längere zuerst */
export const muster = (s: Schluessel): string =>
  `(?:${[...gruppen.get(s)!]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})`

export const zustaende = ['aktiv', 'pausiert', 'abgeschlossen'] as const
/** "active" und "In progress" werden zu "aktiv". Was die App nicht kennt, bleibt im Wortlaut. */
export const liesZustand = (status: string): string => zustaende.find((z) => gruppen.get(`notiz.${z}`)!.has(normal(status.trim()))) ?? status.trim()

/** "Etappe 1: Planung" oder "Stage 1: Planning" */
const etappenmuster = new RegExp(`^${muster('notiz.etappe')} (\\d+)`, 'i')
export const etappennummer = (titel: string): number => Number(etappenmuster.exec(titel)?.[1] ?? 0)
export const istEtappe = (titel: string): boolean => etappenmuster.test(titel)
