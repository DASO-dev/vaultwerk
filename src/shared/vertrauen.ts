/** Statt zu starten: Claude soll zum ersten Mal in diesem Ordner arbeiten, und niemand hat dem bisher zugestimmt. */
export interface Ordnerfrage {
  art: 'vertrauen'
  /** Echter Pfad */
  ordner: string
  /** Zum Beispiel "github.com/name/projekt", leer wenn unbekannt */
  herkunft: string
  /** Liegen im Ordner eigene Anweisungen für Claude? */
  anweisungen: boolean
}
