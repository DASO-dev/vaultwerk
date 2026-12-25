import type { Vaultueberblick } from './alle'
import type { Haken } from './aufgaben'
import type { Antworten, Projektplan } from './vorlagen'
import type { Aufbau } from './aufbau'
import type { Einrichtungswunsch } from './einrichtung'
import type { Gedanke, Ziel } from './einsortieren'
import type { Chat, Chatart, Chatergebnis, Chatmeldung } from './chat'
import type { Lauf, Sendeergebnis } from './claudelauf'
import type { Themenart, Vorschlag } from './graph'
import type { Pluginstaende } from './plugins'
import type { Bibliotheksstand } from './bibliothek'
import type { InstalliertesPlugin, Manifest, Recht } from './fremdplugins'
import type { Skill, Skillergebnis, Skillinhalt } from './skills'
import type { Linkfund } from './vonlink'
import type { Theme } from './themes'
import type { Sicherung } from './sicherungen'
import type { Tagesangaben } from './tagesformat'
import type { Ort, Wetter } from './wetter'
import type { Vorlagenantworten, Vorlagenentwurf } from './vorlagenbau'

/** Die einzige Verbindung zwischen Oberfläche und Hauptprozess. */
export const kernreiter = ['heute', 'alle', 'projekte', 'dump', 'graph', 'notizen', 'erweiterungen'] as const
export type Kernreiter = (typeof kernreiter)[number]
/** Reiter eines Plugins, zum Beispiel "plugin:ausbildung" */
export type Pluginreiter = `plugin:${string}`
export type Reiter = Kernreiter | Pluginreiter

/** Für das Menü. Der Hauptprozess kennt nur diese Angaben, nicht die Plugins selbst. */
export interface Menuereiter {
  id: Reiter
  name: string
}

export const erscheinungen = ['system', 'light', 'dark'] as const
export type Erscheinung = (typeof erscheinungen)[number]

export interface Aussehen {
  /** null: die eingebaute Gestaltung */
  theme: Theme | null
  erscheinung: Erscheinung
}

/** Ein Plugin, das der Hauptprozess schon geprüft hat und das auf ein Ja wartet */
export interface Pluginangebot {
  nr: number
  manifest: Manifest
  /** Version und Rechte der installierten Fassung, null beim ersten Mal */
  bisher: { version: string; rechte: Recht[] } | null
}

/** Befehle aus der Menüleiste */
export type Befehl = Reiter | 'zurueck' | 'vor' | 'tabSchliessen' | 'sichern' | 'suche' | 'einstellungen' | 'neueNotiz'

export type Dateiart = 'ordner' | 'notiz' | 'bild' | 'pdf' | 'obsidian' | 'andere'

export interface Eintrag {
  /** Pfad ab Vault-Wurzel, genau wie auf der Platte. Dient überall als Kennung. */
  pfad: string
  art: Dateiart
  geaendert: number
  groesse: number
}

/** Meldung, wenn macOS den Ordner sperrt */
export const KEIN_ZUGRIFF = 'KEIN_ZUGRIFF'

export interface Vaulteintrag {
  id: string
  name: string
  /** Ordner, in dem er liegt, zum Beispiel "~/Desktop" */
  ort: string
  aktiv: boolean
  gefunden: boolean
  /** Steht nur in der Liste von Obsidian, hier wurde er noch nie geöffnet. */
  neu: boolean
}

/** abgebrochen: im Dialog nichts gewählt. wechselt: Die App startet gleich mit dem anderen Vault neu */
export type Vaultergebnis = { art: 'wechselt' | 'abgebrochen' } | { art: 'fehler'; text: string }

/** angelegt: neue Ordner (mit Schrägstrich am Ende) und Notizen */
export type Einrichtungsergebnis = { art: 'fertig'; angelegt: string[] } | { art: 'fehler'; text: string; angelegt: string[] }

export type Entwurfsergebnis = { art: 'fertig'; entwurf: Vorlagenentwurf } | { art: 'fehler'; text: string }

export interface VaultStand {
  name: string
  /** Wie Obsidian Tagesnotizen benennt und füllt */
  tagesangaben: Tagesangaben
  eintraege: Eintrag[]
}

export interface VaultAenderung {
  eintraege: Eintrag[]
  /** Neue, geänderte und entfernte Pfade */
  betroffen: string[]
}

export interface GeleseneNotiz {
  /** Immer mit \n als Zeilenende */
  text: string
  /** Prüfsumme des Dateiinhalts */
  version: string
  /** false, wenn sich die Datei nicht unverändert zurückschreiben ließe */
  schreibbar: boolean
}

export type Speicherergebnis =
  | { art: 'gespeichert'; version: string }
  /** fremd ist null, wenn die Datei inzwischen gelöscht wurde */
  | { art: 'konflikt'; fremd: GeleseneNotiz | null }

export interface Gitstand {
  /** Leer, wenn kein Zweig ausgecheckt ist */
  zweig: string
  geaendert: number
  /** Höchstens 5, neueste zuerst. datum im ISO-Format */
  commits: { kennung: string; datum: string; text: string }[]
}

export interface Projektordner {
  /** Wortlaut aus der Notiz */
  code: string
  gefunden: boolean
  git: Gitstand | null
  /** Der Ordner ist ein Git-Projekt, aber auf diesem Mac ist kein Git installiert */
  gitFehlt: boolean
  vsCode: boolean
}

/** Wo neue Code-Projekte liegen */
export interface Codeort {
  /** Zum Beispiel "~/Developer" */
  ort: string
  /** Den Ordner gibt es noch nicht. Er entsteht mit dem ersten Projekt. */
  fehlt: boolean
  /** Ist Git installiert? Ohne entsteht der Code-Ordner ohne Git. */
  git: boolean
}

export type Programm = 'finder' | 'vscode' | 'claude'

export interface Kuerzel {
  /** Schreibweise von Electron, zum Beispiel "Control+Alt+N" */
  taste: string
  /** Zum Anzeigen, zum Beispiel "Ctrl + Option + N" */
  name: string
}

export interface Einstellungen {
  kuerzel: Kuerzel
  /** false, wenn ein anderes Programm das Kürzel belegt */
  kuerzelAktiv: boolean
  leiste: boolean
  /** freigeben: macOS wartet auf eine Freigabe in den Systemeinstellungen */
  autostart: 'an' | 'aus' | 'freigeben'
}

/** gesperrt: macOS nimmt die Mitteilungen dieser App nicht an */
export type Mitteilungsstand = 'an' | 'aus' | 'gesperrt'

/** gesperrt: kein Zugriff auf Erinnerungen. ohneICloud: Erinnerungen bleiben auf diesem Mac */
export type Handystand = 'an' | 'aus' | 'gesperrt' | 'ohneICloud' | 'fehler'

/** neu: noch kein iPhone verbunden. verloren: Das iPhone nimmt nichts mehr an */
export type Pushstand = 'neu' | 'an' | 'aus' | 'verloren'

/** Projektstand fürs iPhone. abgelaufen: GitHub nimmt den Zugang nicht mehr an */
export type Ablagestand = 'neu' | 'an' | 'aus' | 'abgelaufen'

/** zugang: falsch oder ungültig. rechte: gilt nicht für das Repository. leer: keine Projekte gefunden */
export type Ablageergebnis = 'an' | 'zugang' | 'rechte' | 'netz' | 'leer' | 'konto'

/** an: Apple hat die Mitteilung angenommen. code: Der Code vom iPhone stimmt nicht */
export type Pushergebnis = 'an' | 'code' | 'netz' | 'abgelehnt' | 'verloren'

/** Was ein Fenster beim Öffnen zeigen soll: eine Notiz oder die Seite eines Projekts */
export interface Fensterziel {
  pfad: string
  projekt: boolean
}

export interface Wetterstand {
  /** null, solange kein Ort gewählt ist */
  ort: Ort | null
  wetter: Wetter | null
  /** Zeitpunkt der letzten Abfrage in Millisekunden */
  stand: number
  /** Die letzte Abfrage hat nicht geklappt */
  veraltet: boolean
}

/** offen: noch nie gefragt. fehlt: Diese Fassung der App hat keinen Kalender-Helfer. */
/**
 * fehlt: Claude Code ist nicht installiert. abgemeldet: installiert, aber ohne Konto.
 * unklar: Diese Version verrät es nicht, dann hilft nur Ausprobieren.
 */
export type Claudestand = 'fehlt' | 'abgemeldet' | 'bereit' | 'unklar'

export type Kalenderstatus = 'offen' | 'erlaubt' | 'verweigert' | 'fehlt'

export interface Kalendertermin {
  titel: string
  /** Sekunden seit 1970 */
  von: number
  bis: number
  ganztags: boolean
  /** Name des Kalenders */
  kalender: string
}

export interface Kalenderstand {
  status: Kalenderstatus
  kalender: { id: string; name: string; konto: string; an: boolean }[]
  /** Nur aus eingeblendeten Kalendern */
  termine: Kalendertermin[]
}

export type Vorschlagsergebnis = { art: 'fertig'; vorschlaege: Vorschlag[] } | { art: 'fehler'; text: string }

export type Sortierergebnis = { art: 'fertig'; gedanken: Gedanke[] } | { art: 'fehler'; text: string }

export type Anlegeergebnis =
  | { art: 'angelegt'; notiz: string }
  /** entstanden: volle Pfade, die trotz des Fehlers schon angelegt sind */
  | { art: 'fehler'; text: string; entstanden: string[] }

export interface Sprachstand {
  /** Sprache, in der die App gerade läuft, zum Beispiel "en" */
  code: string
  /** Land des Macs für Datum und Uhrzeit, zum Beispiel "DE" */
  land: string
  /** Gewählte Sprache, leer für "wie der Mac" */
  wahl: string
  /** Sprache, die der Mac vorgibt */
  mac: string
}

export interface AppSchnittstelle {
  readonly sprache: Sprachstand
  /** Leer: wie der Mac. Danach laden alle Fenster neu. */
  setzeSprache: (wahl: string) => Promise<void>
  /** true, wenn die App mit der Testkopie statt mit dem echten Vault arbeitet */
  istTestkopie: () => Promise<boolean>
  /** Liegt im Programme-Ordner inzwischen eine andere Version, als gerade läuft? */
  istErsetzt: () => Promise<boolean>
  starteNeu: () => Promise<void>
  /** Neue Version auf GitHub, zum Beispiel "1.27.0". Leer, wenn es keine gibt oder das Nachschauen aus ist */
  schaueNachNeuem: () => Promise<string>
  /** Sagt zu dieser Version nichts mehr */
  spaeterNeu: (version: string) => Promise<void>
  oeffneVersionen: () => Promise<void>
  istNeuheitAn: () => Promise<boolean>
  setzeNeuheit: (an: boolean) => Promise<void>
  /** Hell, dunkel oder wie der Mac. Gilt sofort und wird gemerkt. */
  setzeErscheinung: (wert: Erscheinung) => Promise<void>
  /** Steht beim Öffnen fest, danach meldet beiAussehen jede Änderung. */
  aussehen: Aussehen
  beiAussehen: (rueckruf: (aussehen: Aussehen) => void) => () => void
  /** Eigene und installierte Themes, ohne die mitgelieferten */
  listeThemes: () => Promise<Theme[]>
  waehleTheme: (id: string) => Promise<void>
  sichereTheme: (theme: Theme) => Promise<void>
  loescheTheme: (id: string) => Promise<void>
  /** Speichert ein Theme als Datei, die sich weitergeben lässt. false, wenn abgebrochen */
  exportiereTheme: (id: string) => Promise<boolean>
  /** Fragt nach einer Datei. Leer, wenn abgebrochen */
  importiereTheme: () => Promise<{ id: string; fehler: string }>
  beiBefehl: (rueckruf: (befehl: Befehl) => void) => () => void

  ladeVault: () => Promise<VaultStand>
  beiVaultAenderung: (rueckruf: (aenderung: VaultAenderung) => void) => () => void
  /** null, wenn es die Notiz nicht (mehr) gibt */
  liesNotiz: (pfad: string) => Promise<GeleseneNotiz | null>
  speichereNotiz: (pfad: string, text: string, basis: string | null, sichereImmer?: boolean) => Promise<Speicherergebnis>
  /** Legt eine verworfene Fassung in den Sicherungen ab */
  hebeAuf: (pfad: string, text: string) => Promise<void>
  /** Alle aufgehobenen Stände dieses Vaults, unsortiert */
  listeSicherungen: () => Promise<Sicherung[]>
  /** null, wenn es den Stand nicht mehr gibt */
  liesSicherung: (id: string) => Promise<GeleseneNotiz | null>
  /** Vor dem Schließen: Rückruf speichert alles und nennt, was offen geblieben ist */
  beiSchliessen: (rueckruf: () => Promise<string[]>) => () => void
  /** Öffnet Notizen und Obsidian-Formate in Obsidian, PDFs, Bilder und Tabellen im Standardprogramm. */
  oeffneExtern: (pfad: string) => Promise<void>
  /** Öffnet den Druckdialog von macOS für eine PDF */
  drucke: (pfad: string) => Promise<void>
  /** Code-Ordner und Git-Stand eines Projekts, nur lesend. null, wenn in der Notiz kein code: steht */
  liesProjektordner: (pfad: string) => Promise<Projektordner | null>
  /** Öffnet den Code-Ordner, den die Projektnotiz nennt */
  starteProgramm: (pfad: string, programm: Programm) => Promise<void>
  /** Ordner, in denen Claude arbeiten darf */
  liesVertraute: () => Promise<string[]>
  /** false, wenn es den Ordner nicht mehr gibt */
  vertraueOrdner: (ordner: string) => Promise<boolean>
  vergissOrdner: (ordner: string) => Promise<string[]>
  /** Aufgaben, an denen Claude Code arbeitet oder gearbeitet hat, neueste zuerst */
  liesLaeufe: () => Promise<Lauf[]>
  beiLaeufen: (rueckruf: (laeufe: Lauf[]) => void) => () => void
  /** Schickt eine offene Aufgabe an Claude Code. Den Wortlaut liest der Hauptprozess selbst aus der Notiz. */
  sendeAnClaude: (projekt: string, quelle: string, zeile: number, kern: string, zusatz: string) => Promise<Sendeergebnis>
  antworteClaude: (id: string, text: string) => Promise<Sendeergebnis>
  /** Startet eine Aufgabe, die noch nicht angefangen hat */
  starteLauf: (id: string) => Promise<Sendeergebnis>
  halteClaudeAn: (id: string) => Promise<void>
  raeumeLaufWeg: (id: string) => Promise<void>
  /** Öffnet dieselbe Sitzung im Terminal */
  oeffneLauf: (id: string) => Promise<void>
  /** Gespräche mit Claude in allen Projekten dieses Vaults */
  liesChats: () => Promise<Chat[]>
  beiChat: (rueckruf: (meldung: Chatmeldung) => void) => () => void
  /** id leer: ein neues Gespräch */
  sendeChat: (id: string, projekt: string, text: string, art: Chatart) => Promise<Chatergebnis>
  halteChatAn: (id: string) => Promise<void>
  loescheChat: (id: string) => Promise<void>
  /** Öffnet dieselbe Sitzung im Terminal */
  oeffneChat: (id: string) => Promise<void>
  /** Skills von Claude Code. projekt ist die Projektnotiz, leer für die allgemeinen */
  listeSkills: (projekt: string) => Promise<Skill[]>
  /** ort und quelle wie in der Liste, denn derselbe Name kann mehrmals vorkommen */
  liesSkill: (projekt: string, name: string, ort: Skill['ort'], quelle: string) => Promise<Skillinhalt>
  schalteSkill: (projekt: string, name: string, an: boolean) => Promise<Skillergebnis>
  /** Fragt nach einem Ordner und liest ihn nur. inhalt ist null, wenn abgebrochen */
  waehleSkillordner: () => Promise<{ inhalt: Skillinhalt | null; fehler: string }>
  /** Aus einem öffentlichen Repository bei GitHub. pfad nur, wenn aus mehreren Funden gewählt wurde */
  ladeSkillVonLink: (link: string, pfad: string | null) => Promise<{ inhalt: Skillinhalt | null; funde: Linkfund[]; fehler: string }>
  fuegeSkillHinzu: (projekt: string, inhalt: Skillinhalt) => Promise<Skillergebnis>
  entferneSkill: (projekt: string, name: string) => Promise<Skillergebnis>
  /** Ordner für neue Code-Projekte */
  codeOrt: () => Promise<Codeort>
  /** Ist der Platz für das Projekt frei? Leer oder ein Satz, was im Weg ist */
  pruefePlatz: (name: string, kennung: string) => Promise<string>
  /** Legt genau den gezeigten Plan an. Hat sich die Vorlage seitdem geändert, passiert nichts. */
  legeProjektAn: (vorlage: string, antworten: Antworten, datum: string, plan: Projektplan) => Promise<Anlegeergebnis>
  liesWetter: () => Promise<Wetterstand>
  sucheOrte: (name: string) => Promise<Ort[]>
  /** null schaltet das Wetter ab */
  waehleOrt: (ort: Ort | null) => Promise<Wetterstand>
  /** Termine zwischen zwei Zeitpunkten, in Sekunden seit 1970 */
  liesKalender: (von: number, bis: number) => Promise<Kalenderstand>
  /** Löst einmal die Frage von macOS aus */
  verbindeKalender: () => Promise<Kalenderstatus>
  zeigeKalender: (id: string, an: boolean) => Promise<void>
  /** Öffnet in den Systemeinstellungen die Seite für den Kalenderzugriff */
  oeffneKalenderrechte: () => Promise<void>
  /** Dasselbe für den Zugriff auf Ordner wie den Schreibtisch */
  oeffneOrdnerrechte: () => Promise<void>
  /** Lässt Claude eine Nachricht in Gedanken mit Zielen aufteilen. Geschrieben wird dabei nichts. */
  sortiere: (nachricht: string, ziele: Ziel[], heute: string) => Promise<Sortierergebnis>
  /** Lässt Claude nach Themen suchen, die zusammengehören. verbunden: Paare, die nicht mehr kommen sollen */
  schlageVerbindungenVor: (
    themen: { id: string; name: string; art: Themenart; beschreibung: string }[],
    verbunden: [string, string][]
  ) => Promise<Vorschlagsergebnis>
  /** Reiter von oben nach unten, danach richten sich Cmd + 1, 2, 3 im Menü */
  /** Steht fest, solange das Fenster offen ist. Nach dem Einrichten lädt es neu. */
  aufbau: Aufbau
  /** Welche Plugins an sind und was in ihnen eingestellt ist. Steht fest wie der Aufbau. */
  plugins: Pluginstaende
  /** Nachträglich installierte Plugins */
  fremdplugins: InstalliertesPlugin[]
  /** Verzeichnis der Bibliothek, aus dem Internet oder ersatzweise aus der App */
  liesBibliothek: () => Promise<Bibliotheksstand>
  /** Lädt und prüft ein Plugin. Installiert wird noch nichts. */
  holePlugin: (id: string) => Promise<{ angebot: Pluginangebot | null; fehler: string }>
  /** Dasselbe aus einem Ordner auf dem Mac. angebot ist null, wenn abgebrochen */
  waehlePluginordner: () => Promise<{ angebot: Pluginangebot | null; fehler: string }>
  ladePluginVonLink: (link: string, pfad: string | null) => Promise<{ angebot: Pluginangebot | null; funde: Linkfund[]; fehler: string }>
  /** Installiert ein geprüftes Angebot und schaltet es in diesem Vault ein. Danach laden alle Fenster neu. */
  installierePlugin: (nr: number) => Promise<string>
  entfernePlugin: (id: string) => Promise<void>
  holeSkill: (name: string) => Promise<{ inhalt: Skillinhalt | null; fehler: string }>
  /** Schaltet ein Plugin ein oder aus. Danach laden alle Fenster neu. */
  schaltePlugin: (id: string, an: boolean) => Promise<void>
  /** Ändert eine Einstellung eines Plugins. false, wenn der Wert nicht passt */
  setzePluginwert: (id: string, feld: string, wert: string) => Promise<boolean>
  /** false, solange für diesen Vault noch nie etwas gewählt wurde */
  eingerichtet: boolean
  /** false beim allerersten Start, dann wird zuerst ein Vault gewählt */
  hatVault: boolean
  /** Name des GitHub-Kontos für „Meldungen“ und den Aktuellen Stand, leer ohne */
  liesGithub: () => Promise<string>
  /** Liefert den übernommenen Namen. Leer, wenn die Eingabe keiner sein kann */
  setzeGithub: (eingabe: string) => Promise<string>
  richteVaultEin: (wunsch: Einrichtungswunsch) => Promise<Einrichtungsergebnis>
  /** Wurde der Willkommensbildschirm schon einmal abgeschlossen? */
  istBegruesst: () => Promise<boolean>
  merkeBegruesst: () => Promise<void>
  liesClaudestand: () => Promise<Claudestand>
  /** Öffnet das Programm Terminal, ohne darin etwas zu starten */
  oeffneTerminal: () => Promise<void>
  /** Öffnet die Anmeldung von Claude Code im Terminal. Das Dashboard sieht dabei weder Passwort noch Schlüssel. */
  meldeClaudeAn: () => Promise<void>
  /** Schickt eine winzige Frage. Leer, wenn die Antwort kam, sonst ein Satz mit dem Grund */
  probiereClaude: () => Promise<string>
  /** Hat macOS schon einmal nach den Mitteilungen gefragt? */
  sindMitteilungenGefragt: () => Promise<boolean>
  /** Ordner für Code, zum Beispiel "~/Developer/app". Leer, wenn nichts gewählt wurde */
  waehleCodeordner: () => Promise<{ code: string; fehler: string }>
  /** Lässt Claude aus den Antworten einen Entwurf machen. Mit entwurf und hinweis wird er überarbeitet. */
  entwirfVorlage: (antworten: Vorlagenantworten, entwurf: Vorlagenentwurf | null, hinweis: string) => Promise<Entwurfsergebnis>
  listeVaults: () => Promise<Vaulteintrag[]>
  /** Gibt es außer dem offenen noch einen Vault? Erst dann lohnt sich die gemeinsame Ansicht. */
  mehrereVaults: boolean
  /** Aufgaben, Termine und Projekte aus allen Vaults. heute ist JJJJ-MM-TT. */
  liesAlle: (heute: string) => Promise<Vaultueberblick[]>
  /** Hakt eine Aufgabe in einem anderen Vault ab, mit Sicherung dort */
  hakeInVault: (id: string, pfad: string, haken: Haken, an: boolean) => Promise<boolean>
  wechsleVault: (id: string) => Promise<Vaultergebnis>
  /** Fragt nach einem Ordner und wechselt gleich dorthin. */
  fuegeVaultHinzu: () => Promise<Vaultergebnis>
  /** Nur aus der Liste, die Dateien bleiben. */
  entferneVault: (id: string) => Promise<Vaulteintrag[]>
  meldeReihenfolge: (folge: Menuereiter[]) => Promise<void>
  liesEinstellungen: () => Promise<Einstellungen>
  /** false, wenn das Kürzel belegt oder ungeeignet ist. Dann bleibt das alte. */
  setzeKuerzel: (kuerzel: Kuerzel) => Promise<boolean>
  setzeLeiste: (an: boolean) => Promise<void>
  setzeAutostart: (an: boolean) => Promise<Einstellungen>
  oeffneSchnellnotiz: () => Promise<void>
  /** Holt das große Fenster nach vorn, auf Wunsch mit einer Notiz */
  oeffneDashboard: (pfad?: string) => Promise<void>
  /** Notiz, mit der das große Fenster starten soll */
  holeZiel: () => Promise<Fensterziel | null>
  beiZiel: (rueckruf: (ziel: Fensterziel) => void) => () => void
  /** Kurzer Satz aus dem Hauptprozess, zum Beispiel wenn Claude fertig ist */
  beiHinweis: (rueckruf: (text: string) => void) => () => void
  sindMitteilungenAn: () => Promise<boolean>
  /** Beim Einschalten kommt eine Mitteilung zur Probe. */
  setzeMitteilungen: (an: boolean) => Promise<Mitteilungsstand>
  oeffneMitteilungsrechte: () => Promise<void>
  istHandyAn: () => Promise<boolean>
  /** Beim Einschalten fragt macOS einmal nach den Erinnerungen, dann kommt eine zur Probe. */
  setzeHandy: (an: boolean) => Promise<Handystand>
  oeffneErinnerungsrechte: () => Promise<void>
  liesPush: () => Promise<Pushstand>
  setzePush: (an: boolean) => Promise<Pushstand>
  /** Legt den Link für das iPhone in die Zwischenablage. */
  kopierePushlink: () => Promise<void>
  /** Nimmt den Code vom iPhone an und schickt gleich eine Mitteilung zur Probe. */
  verbindePush: (code: string) => Promise<Pushergebnis>
  probierePush: () => Promise<Pushergebnis>
  /** Aktueller Projektstand für die Seite auf dem iPhone, ohne Mitteilung */
  liesStandablage: () => Promise<Ablagestand>
  setzeStandablage: (an: boolean) => Promise<Ablagestand>
  verbindeStandablage: (zugang: string) => Promise<Ablageergebnis>
  /** Blendet das kleine Fenster aus, aus dem der Aufruf kommt */
  schliessePanel: () => Promise<void>
  meldeHoehe: (hoehe: number) => Promise<void>
  oeffneWebseite: (url: string) => Promise<void>
}
