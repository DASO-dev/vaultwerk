import { dokumente } from './dokumente'

/** Übersteht das Neuladen und steht danach als kurze Meldung da. */
export const HINWEIS = 'hinweis-danach'

/** Für Änderungen, nach denen alle Fenster von vorn beginnen. Dabei darf nichts Getipptes verloren gehen. */
export async function neuLaden(aendere: () => Promise<unknown>, danach = ''): Promise<void> {
  if ((await dokumente.sichereAlle()).length) throw new Error('Noch nicht gespeichert')
  if (danach) sessionStorage.setItem(HINWEIS, danach)
  try {
    await aendere()
  } catch (e) {
    sessionStorage.removeItem(HINWEIS)
    throw e
  }
}
