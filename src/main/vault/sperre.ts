import { realpath } from 'node:fs/promises'
import { isAbsolute, join, sep } from 'node:path'

/** Alles mit Punkt am Anfang ist tabu: .obsidian, .claude, .claudian, .DS_Store ... */
export const istVerborgen = (relativ: string): boolean => relativ.split('/').some((teil) => teil.startsWith('.'))

/**
 * Einziger Weg von einem Vault-Pfad zu einem echten Pfad.
 * Wirft, wenn das Ziel außerhalb des Vaults liegt, auch über eine Verknüpfung.
 */
export async function sichererPfad(wurzel: string, relativ: unknown): Promise<string> {
  if (typeof relativ !== 'string' || !relativ || relativ.includes('\0') || isAbsolute(relativ) || istVerborgen(relativ)) {
    throw new Error('Pfad nicht erlaubt')
  }
  const [echteWurzel, echtesZiel] = await Promise.all([realpath(wurzel), realpath(join(wurzel, relativ))])
  if (!echtesZiel.startsWith(echteWurzel + sep)) throw new Error('Pfad nicht erlaubt')
  if (istVerborgen(echtesZiel.slice(echteWurzel.length + 1))) throw new Error('Pfad nicht erlaubt')
  return echtesZiel
}
