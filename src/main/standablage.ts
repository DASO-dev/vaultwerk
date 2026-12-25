import { createCipheriv, randomBytes } from 'node:crypto'
import { absender, standAdresse } from '../shared/github'
import type { Stand } from '../shared/projektstand'
import type { Ablageergebnis, Ablagestand } from '../shared/schnittstelle'
import type { Ablagefach } from './einstellungen'

export type Rufe = (url: string, methode: 'GET' | 'PUT', kopf: Record<string, string>, inhalt?: string) => Promise<{ status: number; daten: unknown }>

export const rufeGithub: Rufe = async (url, method, headers, body) => {
  const antwort = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(15_000), ...(body ? { body } : {}) })
  return { status: antwort.status, daten: await antwort.json().catch(() => null) }
}

interface Umfeld {
  /** Eigene Datei, nur für das eigene Benutzerkonto lesbar: Zugang zu GitHub und Schlüssel für den Inhalt */
  fach: Ablagefach
  lies: () => Promise<Stand[]>
  /** Name des GitHub-Kontos, leer solange keins eingetragen ist */
  konto: () => Promise<string>
  rufe: Rufe
  /** GitHub nimmt den Zugang nicht mehr an, meist weil er abgelaufen ist. */
  abgelaufen: () => void
  /** So lange soll sich nichts ändern, bevor der Stand rausgeht, höchstens aber `spaetestens`. */
  ruhe: number
  spaetestens: number
}

/** Verschlüsselt mit AES-256-GCM. Aufgefüllt, damit die Länge nichts über den Inhalt verrät. */
export function verschliesse(staende: readonly Stand[], zeit: number, schluessel: string): string {
  const iv = randomBytes(12)
  const klar = Buffer.from(JSON.stringify({ zeit, staende }))
  const voll = Buffer.concat([klar, Buffer.alloc(Math.ceil((klar.length + 1) / 4096) * 4096 - klar.length, ' ')])
  const chiffre = createCipheriv('aes-256-gcm', Buffer.from(schluessel, 'base64url'), iv)
  const daten = Buffer.concat([chiffre.update(voll), chiffre.final(), chiffre.getAuthTag()])
  return JSON.stringify({ v: 1, iv: iv.toString('base64url'), daten: daten.toString('base64url') })
}

/** Legt den aktuellen Projektstand verschlüsselt bei GitHub ab. Die Seite auf dem iPhone holt ihn beim Öffnen. */
export class Standablage {
  private uhr: NodeJS.Timeout | null = null
  private seit = 0
  private kette: Promise<unknown> = Promise.resolve()

  constructor(private readonly umfeld: Umfeld) {}

  async stand(): Promise<Ablagestand> {
    const { fach } = this.umfeld
    if (!(await fach.lies('zugang'))) return (await fach.lies('abgelaufen')) === true ? 'abgelaufen' : 'neu'
    return (await fach.lies('an')) === true ? 'an' : 'aus'
  }

  /** Den braucht das iPhone zum Lesen. null, solange nichts eingerichtet ist */
  async schluessel(): Promise<string | null> {
    const wert = await this.umfeld.fach.lies('schluessel')
    return typeof wert === 'string' && (await this.stand()) !== 'neu' ? wert : null
  }

  /** Übernimmt den Zugang, wenn damit gleich der erste Stand abgelegt werden kann. */
  async verbinde(eingabe: string): Promise<Ablageergebnis> {
    const zugang = eingabe.trim()
    // Klassische Schlüssel gelten für alle Repositories, die nimmt die App nicht an.
    if (!/^github_pat_\w{20,}$/.test(zugang)) return 'zugang'
    const { fach } = this.umfeld
    // Alte Fassungen bleiben bei GitHub für immer abrufbar. Ein neuer Schlüssel begrenzt, was ein bekannt gewordener öffnet.
    // Das iPhone bekommt ihn mit der Mitteilung, die gleich danach kommt.
    const alt = await fach.lies('schluessel')
    await fach.setze('schluessel', randomBytes(32).toString('base64url'))
    const ergebnis = await this.nacheinander(() => this.lade(zugang, true))
    if (ergebnis !== 'an') {
      await fach.setze('schluessel', alt ?? null)
      return ergebnis === 'abgelaufen' ? 'zugang' : ergebnis
    }
    await fach.setze('zugang', zugang)
    await fach.setze('abgelaufen', false)
    await fach.setze('an', true)
    return 'an'
  }

  async setze(an: boolean): Promise<Ablagestand> {
    await this.umfeld.fach.setze('an', an)
    if (an) this.geaendert()
    return this.stand()
  }

  /** Bei jeder Änderung an einer Projektnotiz und einmal beim Start, falls die App vorher zu war */
  geaendert(): void {
    const jetzt = Date.now()
    if (this.uhr) clearTimeout(this.uhr)
    else this.seit = jetzt
    this.plane(Math.max(0, Math.min(this.umfeld.ruhe, this.seit + this.umfeld.spaetestens - jetzt)))
  }

  private plane(warte: number): void {
    this.uhr = setTimeout(() => {
      this.uhr = null
      void this.gleicheAb().catch((e) => console.error('Stand nicht abgelegt', e))
    }, warte)
  }

  beende(): void {
    if (this.uhr) clearTimeout(this.uhr)
    this.uhr = null
  }

  gleicheAb(): Promise<void> {
    return this.nacheinander(async () => {
      if ((await this.stand()) !== 'an') return
      const ergebnis = await this.lade(String(await this.umfeld.fach.lies('zugang')), false)
      if (ergebnis === 'netz' && !this.uhr) this.plane(this.umfeld.spaetestens)
      if (ergebnis !== 'abgelaufen' && ergebnis !== 'rechte') return
      await this.umfeld.fach.setze('zugang', null)
      await this.umfeld.fach.setze('abgelaufen', true)
      this.umfeld.abgelaufen()
    })
  }

  private nacheinander<T>(tu: () => Promise<T>): Promise<T> {
    const arbeit = this.kette.then(tu)
    this.kette = arbeit.catch(() => undefined)
    return arbeit
  }

  private async lade(zugang: string, immer: boolean): Promise<Ablageergebnis | 'abgelaufen'> {
    const { fach, lies, rufe } = this.umfeld
    const staende = await lies()
    // Ohne Zugriff auf den Vault stünde sonst plötzlich nichts mehr auf dem iPhone.
    if (!staende.length) return immer ? 'leer' : 'an'
    const konto = await this.umfeld.konto()
    if (!konto) return 'konto'
    // Der Zugang gilt nur für dieses eine Repository, nicht für die Seite.
    const url = standAdresse(konto)
    const fassung = JSON.stringify([konto, staende])
    if (!immer && (await fach.lies('zuletzt')) === fassung) return 'an'
    const kopf = { Authorization: `Bearer ${zugang}`, Accept: 'application/vnd.github+json', 'User-Agent': 'meldungen', 'X-GitHub-Api-Version': '2022-11-28' }
    try {
      const da = await rufe(url, 'GET', kopf)
      const sha = (da.daten as { sha?: unknown } | null)?.sha
      if (da.status === 401) return 'abgelaufen'
      if (da.status !== 200 && da.status !== 404) return da.status >= 500 || da.status === 429 ? 'netz' : 'rechte'
      const content = Buffer.from(verschliesse(staende, Date.now(), String(await fach.lies('schluessel')))).toString('base64')
      const { status } = await rufe(url, 'PUT', kopf, JSON.stringify({ message: 'Stand', content, committer: absender(konto), author: absender(konto), ...(typeof sha === 'string' ? { sha } : {}) }))
      if (status === 200 || status === 201) {
        await fach.setze('zuletzt', fassung)
        return 'an'
      }
      console.error('Stand nicht angenommen', status)
      return status === 401 ? 'abgelaufen' : status >= 500 || status === 429 || status === 409 ? 'netz' : 'rechte'
    } catch (e) {
      console.error('Stand nicht gesendet', e)
      return 'netz'
    }
  }
}
