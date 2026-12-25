import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { OHNE_ANGABEN, type Tagesangaben } from '../../shared/tagesformat'
import { sichererPfad } from './sperre'

const HOECHSTENS = 200_000

/** Liest, wie Obsidian seine Tagesnotizen anlegt. Nur lesen, an den Einstellungen von Obsidian ändert die App nichts. */
export async function liesTagesangaben(wurzel: string): Promise<Tagesangaben> {
  try {
    const roh = JSON.parse(await readFile(join(wurzel, '.obsidian/daily-notes.json'), 'utf8')) as Record<string, unknown> | null
    const text = (name: string): string => (typeof roh?.[name] === 'string' ? roh[name].trim().replace(/^\/+|\/+$/g, '') : '')
    return { format: text('format').slice(0, 200), ordner: text('folder'), vorlage: await liesVorlage(wurzel, text('template')) }
  } catch {
    // Ohne die Datei gilt, was Obsidian von sich aus nimmt: JJJJ-MM-TT ohne Vorlage.
    return OHNE_ANGABEN
  }
}

async function liesVorlage(wurzel: string, pfad: string): Promise<string> {
  if (!pfad) return ''
  try {
    const echt = await sichererPfad(wurzel, /\.md$/i.test(pfad) ? pfad : `${pfad}.md`)
    if ((await stat(echt)).size > HOECHSTENS) return ''
    return (await readFile(echt, 'utf8')).replaceAll('\r\n', '\n')
  } catch {
    return ''
  }
}
