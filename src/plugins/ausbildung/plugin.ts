import { aufbau } from '../../shared/aufbau'
import { registriere } from '../../shared/plugins'
import { ausbildungstermine, istAusWoche, KENNUNG, vorbereitung } from './auftrag'

// Zugeschnitten auf die deutsche Ausbildung zum Elektroniker, deshalb gibt es das Plugin nur auf Deutsch.
registriere({
  id: KENNUNG,
  name: () => 'Ausbildung',
  beschreibung: () => 'Wochenpläne, Tagesaufträge, Druckpakete und Lernstand für die Ausbildung zum Elektroniker.',
  symbol: 'ausbildung',
  bibliothek: 'learning',
  sprachen: ['de'],
  // Der Finder schreibt Umlaute manchmal als zwei Zeichen.
  ordner: () => (aufbau().bereiche ? ['NFC', 'NFD'].map((form) => `${aufbau().bereiche}/Ausbildung/Arbeitsblätter`.normalize(form)) : []),
  felder: [
    { id: 'pruefung', art: 'datum', name: 'Tag der Prüfung', hinweis: 'Für den Countdown und die Termine auf Heute' },
    { id: 'name', art: 'text', name: 'Name der Prüfung', vorgabe: 'Prüfung Teil 1' }
  ],
  brauchtHeute: istAusWoche,
  gruppen: vorbereitung,
  termine: ausbildungstermine
})
