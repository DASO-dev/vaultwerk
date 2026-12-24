import { dauer, mitteilung, type Lauf } from '../shared/claudelauf'
import { projektname } from '../shared/aufbau'
import { kuerze, schlicht } from '../shared/projektstand'
import type { Pushergebnis, Pushstand } from '../shared/schnittstelle'
import type { Ablagefach } from './einstellungen'
import { ausweis, erzeugeSchluessel, liesAbo, verschluessele, type Abo, type Schluessel } from './webpush'
import { sprache, t } from '../shared/sprache'

export type Sende = (url: string, kopf: Record<string, string>, inhalt: Uint8Array<ArrayBuffer>) => Promise<{ status: number; grund: string }>

export const sendeInsNetz: Sende = async (url, headers, body) => {
  const antwort = await fetch(url, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(15_000) })
  return { status: antwort.status, grund: antwort.ok ? '' : (await antwort.text()).slice(0, 200) }
}

interface Umfeld {
  /** Eigene Datei, nur für das eigene Benutzerkonto lesbar: Hier liegt der private Schlüssel. */
  fach: Ablagefach
  /** Seite für den Home-Bildschirm aus dem Ordner push-seite. Leer ohne GitHub-Konto. Sie bekommt keine Mitteilung zu sehen. */
  seite: () => Promise<string>
  sende: Sende
  /** Das iPhone nimmt nichts mehr an, zum Beispiel weil die Seite vom Home-Bildschirm gelöscht ist. */
  verloren: () => void
  /** Reist in jeder Mitteilung mit, damit das iPhone ihn auch nach einem neuen Verbinden hat. */
  standschluessel?: () => Promise<string | null>
  /** Pausen vor dem zweiten und dritten Versuch */
  pausen?: number[]
}

const STUNDE = 3_600_000
/** Apple nimmt höchstens 4 KB, davon gehen gut 100 Byte für die Verschlüsselung ab. */
const PLATZ = 3800

/** Steht nicht auf dem Sperrbildschirm, nur auf der Seite */
interface Mehr {
  projekt?: string
  info?: string
  lang?: string
  /** Damit liest die Seite den abgelegten Projektstand. */
  schluessel?: string
}
interface Meldung {
  title: string
  body: string
  mehr?: Mehr
}

/** Push-Mitteilungen aufs iPhone. Der Mac schickt sie verschlüsselt direkt an Apple. */
export class Push {
  private ausweise = new Map<string, { text: string; bis: number }>()

  constructor(private readonly umfeld: Umfeld) {}

  async stand(): Promise<Pushstand> {
    if (!(await this.abo())) return (await this.umfeld.fach.lies('verloren')) === true ? 'verloren' : 'neu'
    return (await this.umfeld.fach.lies('an')) === true ? 'an' : 'aus'
  }

  /** Link zur Seite. Der öffentliche Schlüssel steht hinter dem #, Browser schicken diesen Teil nicht mit. */
  async link(): Promise<string> {
    const seite = await this.umfeld.seite()
    if (!seite) throw new Error('Kein GitHub-Konto')
    return `${seite}#${(await this.schluessel()).oeffentlich}`
  }

  /** Übernimmt den Code vom iPhone, wenn die Probe ankommt. */
  async verbinde(code: string): Promise<Pushergebnis> {
    const abo = liesAbo(code)
    if (!abo) return 'code'
    const ergebnis = await this.schicke(abo, probe())
    if (ergebnis !== 'an') return ergebnis
    await this.umfeld.fach.setze('abo', abo)
    await this.umfeld.fach.setze('verloren', false)
    await this.umfeld.fach.setze('an', true)
    return 'an'
  }

  async probiere(): Promise<Pushergebnis> {
    const abo = await this.abo()
    return abo ? this.schicke(abo, probe()) : 'verloren'
  }

  /** Bringt dem iPhone den Schlüssel für den Projektstand. */
  async meldeStandbereit(): Promise<void> {
    await this.sendeSicher({ title: t('stand.probeTitel'), body: t('stand.probe') })
  }

  async setze(an: boolean): Promise<Pushstand> {
    await this.umfeld.fach.setze('an', an)
    return this.stand()
  }

  async melde(lauf: Lauf): Promise<void> {
    const m = mitteilung(lauf)
    if (!m) return
    const lang = schlicht(lauf.stand === 'fehler' ? lauf.hinweis : lauf.ergebnis).trim()
    const dateien = lauf.dateien.length
    await this.sendeSicher({
      title: m.titel,
      body: m.text,
      mehr: {
        projekt: projektname(lauf.projekt),
        info: [
          lauf.ende !== null && dauer(lauf.ende - lauf.beginn),
          dateien > 0 && t('mitteilung.dateien', { n: dateien })
        ].filter(Boolean).join(', '),
        // Eine einzelne Zeile steht schon in der Mitteilung.
        ...(lang.length > 140 || lang.includes('\n') ? { lang: kuerze(lang, 1500) } : {})
      }
    })
  }

  /** Versucht es bei Netzfehlern noch zweimal. */
  private async sendeSicher(meldung: Meldung): Promise<void> {
    if ((await this.stand()) !== 'an') return
    const pausen = this.umfeld.pausen ?? [5000, 30_000]
    for (let versuch = 0; ; versuch++) {
      const abo = await this.abo()
      if (!abo) return
      const ergebnis = await this.schicke(abo, meldung)
      const pause = pausen[versuch]
      if (ergebnis !== 'netz' || pause === undefined) return
      await new Promise((weiter) => setTimeout(weiter, pause))
    }
  }

  private async abo(): Promise<Abo | null> {
    const wert = await this.umfeld.fach.lies('abo')
    return wert && typeof wert === 'object' ? (wert as Abo) : null
  }

  private neuerSchluessel: Promise<Schluessel> | null = null

  private async schluessel(): Promise<Schluessel> {
    const da = await this.umfeld.fach.lies('schluessel')
    if (da) return da as Schluessel
    // Zwei Aufrufe kurz nacheinander dürfen nicht zwei Schlüssel anlegen.
    this.neuerSchluessel ??= (async () => {
      const neu = erzeugeSchluessel()
      await this.umfeld.fach.setze('schluessel', neu)
      return neu
    })()
    return this.neuerSchluessel
  }

  private async schicke(abo: Abo, { title, body, mehr }: Meldung): Promise<Pushergebnis> {
    try {
      const schluessel = await this.schluessel()
      // mutable: iOS gibt die Mitteilung auch der Seite, die sie für den Verlauf auf dem iPhone ablegt.
      const zeit = Date.now()
      const seite = await this.umfeld.seite()
      if (!seite) return 'abgelehnt'
      const standschluessel = await this.umfeld.standschluessel?.()
      const packe = (m: Mehr | undefined): string =>
        JSON.stringify({
          web_push: 8030,
          mutable: true,
          notification: { title, body, lang: sprache(), navigate: seite, silent: false, data: { zeit, ...m, ...(standschluessel ? { schluessel: standschluessel } : {}) } }
        })
      let inhalt = packe(mehr)
      for (let n = mehr?.lang?.length ?? 0; Buffer.byteLength(inhalt) > PLATZ && n > 0; ) {
        n = Math.max(0, n - 200)
        inhalt = packe({ ...mehr, lang: kuerze(mehr!.lang!, n) })
      }
      const { status, grund } = await this.umfeld.sende(
        abo.endpoint,
        {
          Authorization: `vapid t=${this.ausweisFuer(new URL(abo.endpoint).origin, seite, schluessel)}, k=${schluessel.oeffentlich}`,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          // Ist das iPhone aus, versucht Apple es einen Tag lang.
          TTL: '86400',
          Urgency: 'high'
        },
        new Uint8Array(verschluessele(inhalt, abo))
      )
      if (status >= 200 && status < 300) return 'an'
      console.error('Push nicht angenommen', status, grund)
      if (status === 404 || status === 410) {
        await this.vergiss(abo)
        return 'verloren'
      }
      return status === 429 || status >= 500 ? 'netz' : 'abgelehnt'
    } catch (e) {
      console.error('Push nicht gesendet', e)
      return 'netz'
    }
  }

  private async vergiss(abo: Abo): Promise<void> {
    // Beim Einrichten gehört die Absage zum neuen Code, das gespeicherte iPhone bleibt.
    if ((await this.abo())?.endpoint !== abo.endpoint) return
    await this.umfeld.fach.setze('abo', null)
    await this.umfeld.fach.setze('verloren', true)
    this.umfeld.verloren()
  }

  /** Apple möchte höchstens einen neuen Ausweis pro Stunde und keinen, der länger als einen Tag gilt. */
  private ausweisFuer(dienst: string, seite: string, schluessel: Schluessel): string {
    const da = this.ausweise.get(`${dienst} ${seite}`)
    if (da && da.bis - Date.now() > STUNDE) return da.text
    const bis = Date.now() + 12 * STUNDE
    const text = ausweis(dienst, seite, schluessel, bis)
    this.ausweise.set(`${dienst} ${seite}`, { text, bis })
    return text
  }
}

const probe = (): Meldung => ({ title: t('push.probeTitel'), body: t('mitteilung.probe') })
