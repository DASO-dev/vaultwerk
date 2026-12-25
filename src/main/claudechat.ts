import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { istProjekt, projektname } from '../shared/aufbau'
import { baueChateingabe, chatArgumente, liesChats, NACHRICHT, titelAus, verarbeiteChat, type Chat, type Chatart, type Chatergebnis, type Chatmeldung, type Chatstand } from '../shared/chat'
import { istSitzung } from '../shared/claudelauf'
import { t } from '../shared/sprache'
import { deuteFehler, findeClaude, umgebung } from './claude'
import { pruefeCodeordner } from './claudelauf'
import type { Ablagefach } from './einstellungen'
import { codeAus } from './projekt'
import { beschreibeOrdner } from './vertrauen'

const FACH = 'chats'
/** So viele Gespräche bleiben, danach fallen die ältesten weg. */
const HOECHSTENS = 80
const NACHRICHTEN = 200

interface Umfeld {
  fach: Ablagefach
  vault: string
  /** Leerer Ordner für Gespräche ohne Code */
  ablage: string
  lies: (pfad: string) => Promise<string | null>
  melde: (meldung: Chatmeldung) => void
  beendet?: (chat: Chat) => void
  /** Arbeitet in dem Ordner schon eine Aufgabe? */
  belegt?: (ordner: string) => boolean
  /** Hat jemand zugestimmt, dass Claude in diesem Ordner arbeitet? */
  vertraut: (ordner: string) => Promise<boolean>
  /** Ein Ordner ist wieder frei. */
  frei?: () => void
  nurIn?: string
  finde?: () => Promise<string | null>
}

/** Gespräche mit Claude in einem Projekt. Jede Nachricht ist ein Aufruf von Claude Code, der dieselbe Sitzung fortsetzt. */
export class Claudechats {
  private chats: Chat[] = []
  private readonly kinder = new Map<string, { kind: ChildProcess; ordner: string; art: Chatart; angehalten: boolean }>()
  /** Gespräche, die gerade anlaufen, damit zwei schnelle Klicks nicht beide durchkommen */
  private readonly faengtAn = new Set<string>()
  private readonly geladen: Promise<void>
  private readonly geaendert = new Set<string>()
  private uhr: NodeJS.Timeout | null = null

  constructor(private readonly umfeld: Umfeld) {
    this.geladen = umfeld.fach.lies(FACH).then((roh) => void (this.chats = liesChats(roh, t('lauf.appBeendet'))))
  }

  async liste(): Promise<Chat[]> {
    await this.geladen
    return this.chats
  }

  arbeitet(): number {
    return this.kinder.size
  }

  /** Ändert gerade ein Gespräch etwas in diesem Ordner? */
  aendertIn(ordner: string): boolean {
    return [...this.kinder.values()].some((k) => k.art === 'aendern' && k.ordner === ordner)
  }

  /** id leer: ein neues Gespräch. Welcher Ordner gemeint ist, liest der Hauptprozess selbst aus der Notiz. */
  async sende(id: string, projekt: string, eingabe: string, art: Chatart): Promise<Chatergebnis> {
    await this.geladen
    const text = eingabe.trim()
    if (!text || text.length > NACHRICHT) return fehler(t('chat.textUngueltig'))
    if (!istProjekt(projekt)) return fehler(t('lauf.notizWeg'))
    const schluessel = id || projekt
    if (this.faengtAn.has(schluessel) || this.kinder.has(id)) return fehler(t('chat.schonDran'))
    this.faengtAn.add(schluessel)
    try {
      const notiz = await this.umfeld.lies(projekt)
      if (notiz === null) return fehler(t('lauf.notizWeg'))
      const alt = this.chats.find((c) => c.id === id && c.projekt === projekt)
      if (id && !alt) return fehler(t('chat.weg'))
      const code = art === 'reden' ? '' : codeAus(notiz)
      // Eine Sitzung gehört zu ihrem Ordner. Ist er inzwischen ein anderer, passt das alte Gespräch nicht mehr.
      if (alt && alt.ordner !== code) return fehler(t('chat.andererOrdner'))
      if (art === 'reden') await mkdir(this.umfeld.ablage, { recursive: true })
      const ordner = art === 'reden' ? this.umfeld.ablage : await pruefeCodeordner(code, this.umfeld.vault, this.umfeld.nurIn)
      if (typeof ordner !== 'string') return ordner
      const claude = await (this.umfeld.finde ?? findeClaude)()
      if (!claude) return fehler(t('claude.nichtDa'))
      if (art !== 'reden' && !(await this.umfeld.vertraut(ordner))) return beschreibeOrdner(ordner)
      if (art === 'aendern' && (this.umfeld.belegt?.(ordner) || this.aendertIn(ordner))) return fehler(t('chat.ordnerBelegt'))
      const notizstand = createHash('sha256').update(notiz).digest('hex').slice(0, 16)
      const jetzt = Date.now()
      const chat: Chat = {
        ...(alt ?? { id: randomUUID(), projekt, titel: titelAus(text), sitzung: '', ordner: code }),
        art,
        notizstand,
        zuletzt: jetzt,
        laeuft: true,
        nachrichten: [...(alt?.nachrichten ?? []), { von: 'du' as const, text, zeit: jetzt }, { von: 'claude' as const, text: '', zeit: jetzt }].slice(-NACHRICHTEN)
      }
      this.chats = [chat, ...this.chats.filter((c) => c.id !== chat.id)].filter((c, i) => i < HOECHSTENS || c.laeuft)
      const kenntNotiz = !!alt?.sitzung && alt.notizstand === notizstand
      this.starte(chat, claude, ordner, baueChateingabe(text, projektname(projekt), kenntNotiz ? null : notiz, !alt?.sitzung, alt?.sitzung && alt.art !== art ? art : null))
      return { art: 'gesendet', id: chat.id }
    } finally {
      this.faengtAn.delete(schluessel)
    }
  }

  halteAn(id: string): void {
    const eintrag = this.kinder.get(id)
    if (!eintrag) return
    eintrag.angehalten = true
    eintrag.kind.kill('SIGTERM')
    setTimeout(() => this.kinder.get(id) === eintrag && eintrag.kind.kill('SIGKILL'), 5000).unref()
  }

  /** Nimmt das Gespräch aus der App. Die Sitzung in Claude Code bleibt. */
  async loesche(id: string): Promise<void> {
    if (this.kinder.has(id)) return
    this.chats = this.chats.filter((c) => c.id !== id)
    this.umfeld.melde({ weg: id })
    await this.sichere()
  }

  async fuersTerminal(id: string): Promise<{ ordner: string; sitzung: string } | null> {
    await this.geladen
    const chat = this.chats.find((c) => c.id === id)
    if (!chat || this.kinder.has(id) || !istSitzung(chat.sitzung)) return null
    const ordner = chat.art === 'reden' ? this.umfeld.ablage : await pruefeCodeordner(chat.ordner, this.umfeld.vault, this.umfeld.nurIn)
    return typeof ordner === 'string' ? { ordner, sitzung: chat.sitzung } : null
  }

  beendeAlle(): void {
    for (const { kind } of this.kinder.values()) kind.kill('SIGTERM')
  }

  private starte(chat: Chat, claude: string, ordner: string, eingabe: string): void {
    const { id, art } = chat
    const kind = spawn(claude, chatArgumente(art, chat.sitzung), { cwd: ordner, env: umgebung(), stdio: ['pipe', 'pipe', 'pipe'] })
    const eintrag = { kind, ordner, art, angehalten: false }
    this.kinder.set(id, eintrag)
    this.meldeBald(id)
    void this.sichere()

    let stand: Chatstand = { sitzung: chat.sitzung, nachricht: chat.nachrichten.at(-1)!, entsteht: '', gemeldet: false }
    const zeige = (laeuft: boolean): void => {
      const nachricht = laeuft && stand.entsteht ? { ...stand.nachricht, text: stand.entsteht } : stand.nachricht
      this.chats = this.chats.map((c) => (c.id === id ? { ...c, sitzung: stand.sitzung, laeuft, zuletzt: laeuft ? c.zuletzt : Date.now(), nachrichten: [...c.nachrichten.slice(0, -1), nachricht] } : c))
      this.meldeBald(id)
    }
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
      const neu = verarbeiteChat(stand, ereignis, ordner)
      if (neu === stand) return
      // Hängt das Programm nach der Antwort noch, wird nicht ewig gewartet.
      if (neu.gemeldet && !stand.gemeldet) setTimeout(() => this.kinder.get(id) === eintrag && kind.kill('SIGTERM'), 15_000).unref()
      stand = neu
      zeige(true)
    })
    const gelesen = new Promise<void>((fertig) => zeilen.once('close', fertig))
    let zu = false
    const schliesse = async (grund: string): Promise<void> => {
      if (zu) return
      zu = true
      this.kinder.delete(id)
      const { nachricht } = stand
      const warum = eintrag.angehalten ? t('lauf.vonDirAngehalten') : !stand.gemeldet ? deuteFehler(grund) : nachricht.fehler ? deuteFehler(nachricht.fehler) : ''
      const { fehler: _, ...ohne } = nachricht
      stand = { ...stand, nachricht: { ...ohne, text: nachricht.text || (warum ? stand.entsteht : ''), zeit: Date.now(), ...(warum ? { fehler: warum } : {}) }, entsteht: '' }
      zeige(false)
      const fertig = this.chats.find((c) => c.id === id)
      if (fertig && !eintrag.angehalten) this.umfeld.beendet?.(fertig)
      this.umfeld.frei?.()
      await this.sichere()
    }
    kind.on('error', (e) => void schliesse(e.message))
    kind.on('close', () => void gelesen.then(() => schliesse(fehlertext)))
    kind.stdin.on('error', () => undefined)
    kind.stdin.end(eingabe)
  }

  /** Der Text kommt in kleinen Stücken, die Oberfläche braucht nur den letzten Stand. */
  private meldeBald(id: string): void {
    this.geaendert.add(id)
    this.uhr ??= setTimeout(() => {
      this.uhr = null
      const ids = [...this.geaendert]
      this.geaendert.clear()
      for (const chat of this.chats) if (ids.includes(chat.id)) this.umfeld.melde({ chat })
    }, 60)
  }

  private sichere = (): Promise<void> => this.umfeld.fach.setze(FACH, this.chats).catch((e) => console.error('Gespräche nicht gesichert', e))
}

const fehler = (text: string): { art: 'fehler'; text: string } => ({ art: 'fehler', text })
