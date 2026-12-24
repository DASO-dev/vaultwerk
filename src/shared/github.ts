/**
 * Adressen für „Meldungen“ und den Aktuellen Stand. Jeder nutzt dafür sein eigenes GitHub-Konto, deshalb steht hier
 * nur, wie die Seiten heißen, und nicht, wem sie gehören.
 */
const erlaubt = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i

/** Name aus der Eingabe, auch wenn jemand die ganze Adresse einfügt. Leer, wenn es keiner sein kann */
export function kontoAus(eingabe: string): string {
  const roh = eingabe.trim().replace(/^@/, '').replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, '').replace(/^(?:https?:\/\/)?([^./]+)\.github\.io\b.*$/i, '$1')
  const name = roh.split(/[/?#]/)[0]!
  return erlaubt.test(name) ? name : ''
}

export const meldungenSeite = (konto: string): string => `https://${konto.toLowerCase()}.github.io/meldungen/`
export const standAdresse = (konto: string): string => `https://api.github.com/repos/${konto}/stand/contents/stand.json`
/** Steht im öffentlichen Verlauf, deshalb nie die echte Adresse */
export const absender = (konto: string): { name: string; email: string } => ({ name: 'Meldungen', email: `${konto}@users.noreply.github.com` })
