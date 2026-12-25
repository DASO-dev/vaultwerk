import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { sep } from 'node:path'
import { createInterface } from 'node:readline'
import { baueAuftrag, findeAufgabe, istSitzung, laufArgumente, verarbeite, type Lauf, type Sendeergebnis } from '../shared/claudelauf'
import { istProjekt, istTagebuch, projektname, uebernommenesProjekt } from '../shared/aufbau'
import { deuteFehler, findeClaude, umgebung } from './claude'
import type { Ablagefach } from './einstellungen'
import { codeAus, findeOrdner } from './projekt'
import { t } from '../shared/sprache'
import { beschreibeOrdner } from './vertrauen'

const HOECHSTENS = 40
const FACH = 'laeufe'

interface Umfeld {
  /** Eigene Datei neben den Einstellungen, nie im Vault */
  fach: Ablagefach
  vault: string
  /** Liest eine Notiz aus dem Vault, mit allen Pfadprüfungen. null, wenn es sie nicht gibt */
  lies: (pfad: string) => Promise<string | null>
  melde: (laeufe: Lauf[]) => void
  /** Claude ist mit einem Lauf fertig, hat eine Frage oder kam nicht weiter */
  beendet?: (lauf: Lauf) => void
  /** Prüfungen dürfen nur in diesem Ordner arbeiten, nie in echten Projekten. */
  nurIn?: string
  finde?: () => Promise<string | null>
  /** Hat jemand zugestimmt, dass Claude in diesem Ordner arbeitet? */
  vertraut: (ordner: string) => Promise<boolean>
  /** Ändert gerade ein Gespräch etwas in diesem Ordner? Dann warten die Aufgaben. */
  belegt?: (ordner: string) => boolean
}

/** Echter Pfad des Code-Ordners oder der Grund, warum Claude dort nicht arbeiten darf */
export async function pruefeCodeordner(code: string, vaultpfad: string, nurIn?: string): Promise<string | { art: 'fehler'; text: string }> {
  const ordner = code ? await findeOrdner(code) : null
  if (!ordner) return fehler(t('lauf.codeWeg'))
  if (nurIn && !ordner.startsWith((await realpath(nurIn)) + sep)) return fehler(t('lauf.nurTest'))
  // Notizen schreibt nur die App, mit Sicherung. Claude arbeitet im Code.
  const vault = await realpath(vaultpfad)
  if (`${ordner}${sep}`.startsWith(vault + sep) || vault.startsWith(ordner + sep)) return fehler(t('lauf.codeImVault'))
  return ordner
}

/** Schickt Aufgaben an Claude Code und verfolgt, was es im Projektordner macht. */
export class Claudelaeufe {
  private laeufe: Lauf[] = []
  private readonly kinder = new Map<string, { kind: ChildProcess; ordner: string; angehalten: boolean }>()
  /** Wer noch drankommt, der Reihe nach. ordner ist der echte Pfad. */
  private schlange: { id: string; ordner: string }[] = []
  /** Ordner, in denen gerade etwas anläuft */
  private readonly faengtAn = new Set<string>()
  private readonly geladen: Promise<void>
  private uhr: NodeJS.Timeout | null = null

  constructor(private readonly umfeld: Umfeld) {
    this.geladen = umfeld.fach.lies(FACH).then((wert) => {
      if (!Array.isArray(wert)) return
      // Lief oder wartete beim Beenden der App noch etwas, ist es jetzt angehalten.
      this.laeufe = (wert as Lauf[]).map((l) =>
        l.stand === 'laeuft' || l.stand === 'wartet'
          ? { ...l, stand: 'angehalten', ende: l.ende ?? l.beginn, hinweis: t('lauf.appBeendet') }
          : l
      )
    })
  }

  async liste(): Promise<Lauf[]> {
    await this.geladen
    return this.sicht()
  }

  /** Solange das Programm läuft, gilt der Lauf als laufend, auch wenn das Ergebnis schon da ist. */
  private sicht(): Lauf[] {
    return this.laeufe.map((l) => (this.kinder.has(l.id) ? { ...l, stand: 'laeuft' } : l))
  }

  /** Laufende und wartende Aufgaben */
  arbeitet(): number {
    return this.kinder.size + this.faengtAn.size + this.schlange.length
  }

  /** Arbeitet Claude in dem Ordner schon, kommt die Aufgabe danach dran. */
  async sende(projekt: string, quelle: string, zeile: number, kern: string, zusatz: string): Promise<Sendeergebnis> {
    await this.geladen
    if (zusatz.length > 10_000) return fehler(t('lauf.zusatzZuLang'))
    const auftrag = await this.liesAuftrag(projekt, quelle, zeile, kern, zusatz.trim())
    if ('art' in auftrag) return auftrag
    const ordner = await this.pruefeOrdner(auftrag.code)
    if (typeof ordner !== 'string') return ordner
    if (!(await this.finde())) return fehler(t('claude.nichtDa'))
    if (!(await this.umfeld.vertraut(ordner))) return beschreibeOrdner(ordner)
    // Ab hier ohne Warten: Zwei schnelle Klicks sollen nicht beide durchkommen.
    if (this.sicht().some((l) => l.quelle === quelle && l.kern === kern && l.zeile === auftrag.zeile && (l.stand === 'laeuft' || l.stand === 'wartet'))) {
      return fehler(t('lauf.schonDa'))
    }
    const lauf: Lauf = {
      id: randomUUID(),
      projekt,
      quelle,
      zeile: auftrag.zeile,
      kern,
      aufgabe: auftrag.aufgabe,
      zusatz: zusatz.trim(),
      ordner: auftrag.code,
      stand: 'wartet',
      beginn: Date.now(),
      ende: null,
      sitzung: '',
      schritte: [],
      plan: [],
      dateien: [],
      abgelehnt: [],
      ergebnis: '',
      hinweis: '',
      gemeldet: false
    }
    this.stelleAn(lauf, ordner)
    return { art: 'gesendet', id: lauf.id }
  }

  /** Führt dieselbe Sitzung mit einer Antwort weiter. Eine Antwort kommt vor neuen Aufgaben dran. */
  async antworte(id: string, text: string): Promise<Sendeergebnis> {
    await this.geladen
    const antwort = text.trim()
    if (!antwort || antwort.length > 10_000) return fehler(t('lauf.antwortUngueltig'))
    return this.stelleWiederAn(id, antwort)
  }

  /** Startet etwas, das nie angefangen hat, weil davor etwas nicht geklappt hat oder die App zu war. */
  async starteNochmal(id: string): Promise<Sendeergebnis> {
    await this.geladen
    return this.stelleWiederAn(id)
  }

  private async stelleWiederAn(id: string, antwort?: string): Promise<Sendeergebnis> {
    const vorher = this.laeufe.find((l) => l.id === id)
    if (!vorher || (antwort !== undefined && !istSitzung(vorher.sitzung))) return fehler(t('lauf.nichtFortsetzbar'))
    const ordner = await this.pruefeOrdner(vorher.ordner)
    if (typeof ordner !== 'string') return ordner
    if (!(await this.finde())) return fehler(t('claude.nichtDa'))
    if (!(await this.umfeld.vertraut(ordner))) return beschreibeOrdner(ordner)
    const alt = this.sicht().find((l) => l.id === id)
    if (!alt || alt.stand === 'laeuft' || alt.stand === 'wartet') return fehler(t('lauf.schonDa'))
    // Was Claude zuletzt gesagt hat, bleibt im Verlauf stehen.
    const gesagt = antwort !== undefined && alt.ergebnis ? [{ art: 'text' as const, text: alt.ergebnis }] : []
    const neu = antwort === undefined ? [] : [...gesagt, { art: 'du' as const, text: antwort }]
    const lauf: Lauf = {
      ...alt,
      stand: 'wartet',
      beginn: Date.now(),
      ende: null,
      schritte: [...alt.schritte, ...neu],
      abgelehnt: [],
      ergebnis: '',
      hinweis: '',
      gemeldet: false,
      // Wurde eine Antwort schon einmal angestellt und kam nicht dran, gilt sie weiter.
      ...(antwort === undefined ? {} : { antwort })
    }
    this.stelleAn(lauf, ordner, antwort !== undefined)
    return { art: 'gesendet', id }
  }

  /** Liest die Aufgabe so, wie sie jetzt in der Notiz steht. */
  private async liesAuftrag(
    projekt: string,
    quelle: string,
    zeile: number,
    kern: string,
    zusatz: string
  ): Promise<{ code: string; zeile: number; aufgabe: string; eingabe: string } | { art: 'fehler'; text: string }> {
    if (!istProjekt(projekt) || (quelle !== projekt && !istTagebuch(quelle) && uebernommenesProjekt(quelle) !== projekt)) return fehler(t('lauf.keineAufgabe'))
    const [projekttext, quelltext] = await Promise.all([this.umfeld.lies(projekt), this.umfeld.lies(quelle)])
    if (projekttext === null || quelltext === null) return fehler(t('lauf.notizWeg'))
    const a = findeAufgabe(quelle, quelltext, zeile, kern)
    if (!a) return fehler(t('lauf.aufgabeWeg'))
    const eingabe = baueAuftrag(projektname(projekt), a, quelltext, projekttext, zusatz)
    return { code: codeAus(projekttext), zeile: a.zeile, aufgabe: a.text, eingabe }
  }

  private finde(): Promise<string | null> {
    return (this.umfeld.finde ?? findeClaude)()
  }

  private stelleAn(lauf: Lauf, ordner: string, vorn = false): void {
    this.laeufe = [lauf, ...this.laeufe.filter((l) => l.id !== lauf.id)].filter(
      (l, i) => i < HOECHSTENS || l.stand === 'wartet' || this.kinder.has(l.id)
    )
    const platz = { id: lauf.id, ordner }
    this.schlange = vorn ? [platz, ...this.schlange] : [...this.schlange, platz]
    this.melde()
    void this.sichere()
    this.naechste()
  }

  /** Je Ordner arbeitet Claude an einer Aufgabe, sonst kämen sich die Änderungen in die Quere. */
  private naechste(): void {
    for (const platz of [...this.schlange]) {
      const { id, ordner } = platz
      if (this.faengtAn.has(ordner) || this.umfeld.belegt?.(ordner) || [...this.kinder.values()].some((k) => k.ordner === ordner)) continue
      this.schlange = this.schlange.filter((p) => p !== platz)
      this.faengtAn.add(ordner)
      void this.beginne(id, ordner)
        .catch((e: unknown) => this.scheitere(id, ordner, String(e)))
        .finally(() => {
          this.faengtAn.delete(ordner)
          this.naechste()
        })
    }
  }

  private async beginne(id: string, ordner: string): Promise<void> {
    const lauf = this.laeufe.find((l) => l.id === id)
    if (!lauf) return
    let eingabe = lauf.antwort
    if (eingabe === undefined) {
      // Beim Warten kann sich die Notiz geändert haben. Es zählt, was jetzt dort steht.
      const auftrag = await this.liesAuftrag(lauf.projekt, lauf.quelle, lauf.zeile, lauf.kern, lauf.zusatz)
      if ('art' in auftrag) {
        this.aendere(id, (l) => ({ ...l, stand: 'angehalten', ende: Date.now(), hinweis: auftrag.text }))
        return this.sichere()
      }
      eingabe = auftrag.eingabe
    }
    const claude = await this.finde()
    if (!claude) return this.scheitere(id, ordner, t('claude.nichtDa'), true)
    // Inzwischen aus der Warteschlange genommen?
    if (!this.laeufe.some((l) => l.id === id)) return
    this.starte(id, claude, ordner, eingabe)
  }

  private scheitere(id: string, ordner: string, grund: string, wortlaut = false): void {
    this.aendere(id, (l) => ({ ...l, stand: 'fehler', ende: Date.now(), hinweis: wortlaut ? grund : deuteFehler(grund) }))
    this.stoppeSchlange(ordner)
    void this.sichere()
  }

  /** Nach einem Fehler oder dem Anhalten soll nicht ungefragt das Nächste loslaufen. */
  private stoppeSchlange(ordner: string): void {
    const weg = new Set(this.schlange.filter((p) => p.ordner === ordner).map((p) => p.id))
    if (!weg.size) return
    this.schlange = this.schlange.filter((p) => !weg.has(p.id))
    this.laeufe = this.laeufe.map((l) =>
      weg.has(l.id) ? { ...l, stand: 'angehalten', ende: l.beginn, hinweis: t('lauf.nichtAngefangen') } : l
    )
    this.melde()
  }

  async halteAn(id: string): Promise<void> {
    const eintrag = this.kinder.get(id)
    if (!eintrag) return
    eintrag.angehalten = true
    eintrag.kind.kill('SIGTERM')
    setTimeout(() => this.kinder.get(id)?.kind === eintrag.kind && eintrag.kind.kill('SIGKILL'), 5000).unref()
  }

  /** Nimmt einen beendeten oder wartenden Lauf aus der Anzeige. Die Sitzung in Claude Code bleibt. */
  async raeumeWeg(id: string): Promise<void> {
    if (this.kinder.has(id)) return
    this.schlange = this.schlange.filter((p) => p.id !== id)
    this.laeufe = this.laeufe.filter((l) => l.id !== id)
    this.melde()
    await this.sichere()
  }

  /** Ordner und Sitzung zum Weitermachen im Terminal */
  async fuersTerminal(id: string): Promise<{ ordner: string; sitzung: string } | null> {
    await this.geladen
    const lauf = this.laeufe.find((l) => l.id === id)
    if (!lauf || this.kinder.has(id) || !istSitzung(lauf.sitzung)) return null
    const ordner = await this.pruefeOrdner(lauf.ordner)
    return typeof ordner === 'string' ? { ordner, sitzung: lauf.sitzung } : null
  }

  beendeAlle(): void {
    this.schlange = []
    for (const { kind } of this.kinder.values()) kind.kill('SIGTERM')
  }

  private pruefeOrdner(code: string): Promise<string | { art: 'fehler'; text: string }> {
    return pruefeCodeordner(code, this.umfeld.vault, this.umfeld.nurIn)
  }

  /** Arbeitet hier gerade eine Aufgabe oder wartet eine? */
  arbeitetIn(ordner: string): boolean {
    return this.faengtAn.has(ordner) || [...this.kinder.values()].some((k) => k.ordner === ordner) || this.schlange.some((p) => p.ordner === ordner)
  }

  /** Ein Ordner ist wieder frei. */
  weiter(): void {
    this.naechste()
  }

  private starte(id: string, claude: string, ordner: string, eingabe: string): void {
    const sitzung = this.laeufe.find((l) => l.id === id)?.sitzung ?? ''
    const kind = spawn(claude, laufArgumente(sitzung), { cwd: ordner, env: umgebung(), stdio: ['pipe', 'pipe', 'pipe'] })
    const eintrag = { kind, ordner, angehalten: false }
    this.kinder.set(id, eintrag)
    this.aendere(id, ({ antwort: _, ...l }) => ({ ...l, stand: 'laeuft', beginn: Date.now() }))
    void this.sichere()

    let fehlertext = ''
    kind.stderr.setEncoding('utf8').on('data', (d: string) => (fehlertext = (fehlertext + d).slice(-4000)))
    const zeilen = createInterface({ input: kind.stdout })
    zeilen.on('line', (zeile) => {
      let ereignis: unknown
      try {
        ereignis = JSON.parse(zeile)
      } catch {
        return
      }
      this.aendere(id, (l) => {
        const neu = verarbeite(l, ereignis, ordner)
        // Hängt das Programm nach dem Ergebnis noch, wird nicht ewig gewartet.
        if (neu.gemeldet && !l.gemeldet) setTimeout(() => this.kinder.get(id) === eintrag && kind.kill('SIGTERM'), 15_000).unref()
        return neu
      })
    })
    const gelesen = new Promise<void>((fertig) => zeilen.once('close', fertig))
    let zu = false
    const schliesse = async (grund: string): Promise<void> => {
      if (zu) return
      zu = true
      this.kinder.delete(id)
      this.aendere(id, (l) => {
        const ende = Date.now()
        if (l.gemeldet) return { ...l, ende, hinweis: l.stand === 'fehler' ? deuteFehler(l.hinweis) : l.hinweis }
        if (eintrag.angehalten) return { ...l, ende, stand: 'angehalten', hinweis: t('lauf.vonDirAngehalten') }
        return { ...l, ende, stand: 'fehler', hinweis: deuteFehler(grund) }
      })
      const fertig = this.laeufe.find((l) => l.id === id)
      if (fertig?.stand === 'fehler' || fertig?.stand === 'angehalten') this.stoppeSchlange(ordner)
      if (fertig) this.umfeld.beendet?.(fertig)
      this.naechste()
      await this.sichere()
    }
    kind.on('error', (e) => void schliesse(e.message))
    kind.on('close', () => void gelesen.then(() => schliesse(fehlertext)))
    kind.stdin.on('error', () => undefined)
    kind.stdin.end(eingabe)
  }

  private aendere(id: string, wie: (lauf: Lauf) => Lauf): void {
    this.laeufe = this.laeufe.map((l) => (l.id === id ? wie(l) : l))
    this.melde()
  }

  /** Claude meldet manchmal vieles auf einmal, die Oberfläche braucht nur den letzten Stand. */
  private melde(): void {
    this.uhr ??= setTimeout(() => {
      this.uhr = null
      this.umfeld.melde(this.sicht())
    }, 80)
  }

  private sichere = (): Promise<void> =>
    this.umfeld.fach.setze(FACH, this.sicht()).catch((e) => console.error('Läufe nicht gesichert', e))
}

const fehler = (text: string): { art: 'fehler'; text: string } => ({ art: 'fehler', text })
