import { dokumente } from './dokumente'

/** Für Änderungen, nach denen alle Fenster von vorn beginnen. Dabei darf nichts Getipptes verloren gehen. */
export async function neuLaden(aendere: () => Promise<unknown>): Promise<void> {
  if ((await dokumente.sichereAlle()).length) throw new Error('Noch nicht gespeichert')
  await aendere()
}
