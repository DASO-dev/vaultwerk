import { setzeTagesangaben, tagesangaben } from '../../shared/tagesformat'
import { liesTagesangaben } from './tagesangaben'
import { app, ipcMain, protocol, shell, type Session } from 'electron'
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { dateiart, endung } from '../../shared/pfad'
import { istProjekt } from '../../shared/aufbau'
import { isoTag } from '../../shared/heute'
import { baueLeiste, brauchtLeiste } from '../../shared/leiste'
import { KEIN_ZUGRIFF, type Anlegeergebnis, type Codeort, type Programm, type VaultAenderung, type VaultStand } from '../../shared/schnittstelle'
import { baueProjekte, type Projekt } from '../../shared/projekte'
import { eingebauteVorlage, EINGEBAUT, istVorlage, liesVorlage, planeProjekt, type Antworten } from '../../shared/vorlagen'
import { fehltNoch, legeProjektAn, pruefePlatz } from '../anlegen'
import { findeGit } from '../git'
import { druckePdf } from '../drucken'
import { liesProjektordner, starteProgramm } from '../projekt'
import { Ablage } from './ablage'
import { Bestand } from './bestand'
import { listeSicherungen, liesSicherung } from './sicherungen'
import { sichererPfad } from './sperre'
import { t } from '../../shared/sprache'

const mime: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf'
}

const SCHRIFTEN: Record<string, string> = {
  rund: '/System/Library/Fonts/SFNSRounded.ttf',
  serifen: '/System/Library/Fonts/NewYork.ttf'
}

/** Nur harmlose Dokumente, nie Programme oder Skripte. */
const externErlaubt = new Set([...Object.keys(mime), 'xlsx', 'xls', 'csv', 'docx', 'pptx', 'txt'])

/** Muss vor app.ready laufen. */
export function meldeProtokollAn(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'vault', privileges: { standard: true, secure: true } },
    { scheme: 'plugin', privileges: { standard: true, secure: true, supportFetchAPI: true } },
    { scheme: 'schrift', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
  ])
}

export function starteVault(
  wurzel: string,
  code: string,
  neuerCode: (ordner: string) => Promise<unknown>,
  sicherungen: string,
  sitzung: Session,
  melde: (aenderung: VaultAenderung) => void
): {
  bestand: Bestand
  ablage: Ablage
  zaehleOffen: () => Promise<number>
  liesProjekte: () => Promise<Projekt[]>
  liesText: (pfad: string) => Promise<string | null>
} {
  const ablage = new Ablage(wurzel, sicherungen)
  const bestand = new Bestand(wurzel, melde)
  let bereit: Promise<void> | null = null
  const liesAngaben = async (): Promise<void> => setzeTagesangaben(await liesTagesangaben(wurzel))
  // Nach einem Fehler startet der nächste Aufruf einen neuen Versuch.
  const starte = (): Promise<void> =>
    (bereit ??= bestand.starte().then(liesAngaben).catch((fehler: NodeJS.ErrnoException) => {
      bereit = null
      throw new Error(fehler.code === 'EPERM' || fehler.code === 'EACCES' ? KEIN_ZUGRIFF : 'Vault nicht lesbar', { cause: fehler })
    }))
  // Der Fehler wird beim Laden an die Oberfläche gegeben. Klappt es, erfahren auch die kleinen Fenster davon.
  starte().then(
    () => melde({ eintraege: bestand.eintraege, betroffen: [] }),
    () => undefined
  )

  ipcMain.handle('vault:laden', async (): Promise<VaultStand> => {
    await starte()
    // Noch einmal, falls sich in Obsidian inzwischen etwas geändert hat.
    await liesAngaben()
    return { name: basename(wurzel), tagesangaben: tagesangaben(), eintraege: bestand.eintraege }
  })

  void ablage.raeumeAuf().catch((fehler) => console.error('Sicherungen nicht aufgeräumt', fehler))
  ipcMain.handle('vault:lesen', (_, pfad) => ablage.lies(pfad))
  ipcMain.handle('vault:speichern', (_, pfad, text, basis, sichereImmer) =>
    ablage.speichere(pfad, text, basis, sichereImmer === true)
  )
  ipcMain.handle('vault:aufheben', (_, pfad, text) => ablage.hebeAuf(pfad, String(text)))

  ipcMain.handle('sicherung:liste', () => listeSicherungen(sicherungen))
  ipcMain.handle('sicherung:lesen', (_, id: unknown) => liesSicherung(sicherungen, id))

  ipcMain.handle('vault:extern', async (_, pfad: unknown) => {
    const echt = await sichererPfad(wurzel, pfad)
    const art = dateiart(echt)
    if (art === 'notiz' || art === 'obsidian') {
      await shell.openExternal(`obsidian://open?path=${encodeURIComponent(echt)}`)
    } else if (externErlaubt.has(endung(echt))) {
      const fehler = await shell.openPath(echt)
      if (fehler) throw new Error(fehler)
    } else {
      shell.showItemInFolder(echt)
    }
  })

  ipcMain.handle('app:webseite', async (_, url: unknown) => {
    const { protocol: art, href } = new URL(String(url))
    if (!['https:', 'http:', 'mailto:'].includes(art)) throw new Error('Adresse nicht erlaubt')
    await shell.openExternal(href)
  })

  ipcMain.handle('vault:drucken', async (_, pfad: unknown) => {
    const echt = await sichererPfad(wurzel, pfad)
    if (dateiart(echt) !== 'pdf') throw new Error('Keine PDF')
    await druckePdf(echt, basename(echt))
  })

  // Die Oberfläche nennt nur die Projektnotiz. Welcher Ordner gemeint ist, liest der Hauptprozess selbst.
  const projektnotiz = async (pfad: unknown): Promise<string> => {
    const echt = await sichererPfad(wurzel, pfad)
    if (!istProjekt(String(pfad)) || dateiart(echt) !== 'notiz') throw new Error('Kein Projekt')
    return echt
  }
  ipcMain.handle('projekt:lesen', async (_, pfad: unknown) => liesProjektordner(await projektnotiz(pfad)))
  ipcMain.handle('projekt:starten', async (_, pfad: unknown, programm: Programm) =>
    starteProgramm(await projektnotiz(pfad), programm, join(app.getPath('userData'), 'start'))
  )

  // Der Hauptprozess baut den Plan selbst aus der Vorlage. Der Plan der Oberfläche dient nur zum Vergleich.
  const codeOrdner = join(app.getPath('home'), code)
  ipcMain.handle('projekt:codeort', async (): Promise<Codeort> => ({ ort: `~/${code}`, fehlt: await fehltNoch(codeOrdner), git: !!(await findeGit()) }))
  ipcMain.handle('projekt:platz', (_, name: unknown, kennung: unknown) =>
    pruefePlatz(wurzel, codeOrdner, String(name), String(kennung))
  )
  ipcMain.handle(
    'projekt:anlegen',
    async (_, vorlage: unknown, antworten: Antworten, datum: unknown, gezeigt: unknown): Promise<Anlegeergebnis> => {
      if (typeof vorlage !== 'string' || (vorlage !== EINGEBAUT && !istVorlage(vorlage))) throw new Error('Keine Vorlage')
      if (typeof datum !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) throw new Error('Ungültiges Datum')
      const notiz = vorlage === EINGEBAUT ? { text: eingebauteVorlage() } : await ablage.lies(vorlage)
      if (!notiz) return { art: 'fehler', text: t('anlegen.vorlageWeg'), entstanden: [] }
      const plan = planeProjekt(liesVorlage(vorlage, notiz.text), antworten, datum, `~/${code}`)
      if (JSON.stringify(plan) !== JSON.stringify(gezeigt)) {
        return { art: 'fehler', text: t('anlegen.vorlageGeaendert'), entstanden: [] }
      }
      const ergebnis = await legeProjektAn(wurzel, codeOrdner, plan)
      if (ergebnis.art === 'angelegt' && plan.kennung) await neuerCode(join(codeOrdner, plan.kennung))
      await bestand.gleicheAb()
      return ergebnis
    }
  )

  // Zwei Schriften, die auf jedem Mac liegen, die der Browser aber nicht mit Namen findet: schrift://mac/<Name>
  sitzung.protocol.handle('schrift', async (anfrage) => {
    const datei = SCHRIFTEN[new URL(anfrage.url).pathname.slice(1)]
    const daten = datei ? await readFile(datei).catch(() => null) : null
    return daten
      ? new Response(new Uint8Array(daten), { headers: { 'content-type': 'font/ttf', 'access-control-allow-origin': '*', 'cache-control': 'max-age=31536000' } })
      : new Response(null, { status: 404 })
  })

  // Bilder und PDFs aus dem Vault: vault://datei/<Pfad>
  sitzung.protocol.handle('vault', async (anfrage) => {
    try {
      const pfad = decodeURIComponent(new URL(anfrage.url).pathname.slice(1))
      const typ = mime[endung(pfad)]
      if (!typ) return new Response(null, { status: 403 })
      const daten = await readFile(await sichererPfad(wurzel, pfad))
      return new Response(new Uint8Array(daten), { headers: { 'content-type': typ, 'cache-control': 'no-cache' } })
    } catch {
      return new Response(null, { status: 404 })
    }
  })

  const gelesen = new Map<string, { stand: number; text: string }>()
  const liesAlle = async (brauche: (pfad: string) => boolean): Promise<Map<string, string>> => {
    const texte = new Map<string, string>()
    for (const { pfad, art, geaendert } of bestand.eintraege) {
      if (art !== 'notiz' || !brauche(pfad)) continue
      const bekannt = gelesen.get(pfad)
      const text = bekannt?.stand === geaendert ? bekannt.text : (await ablage.lies(pfad).catch(() => null))?.text
      if (text === undefined) continue
      gelesen.set(pfad, { stand: geaendert, text })
      texte.set(pfad, text)
    }
    return texte
  }
  /** Offene Aufgaben von heute, für die Zahl in der Menüleiste */
  const zaehleOffen = async (): Promise<number> => baueLeiste(await liesAlle(brauchtLeiste), isoTag(new Date())).offen
  /** Nur die Projektnotizen selbst, ohne Verlauf und Tagebuch */
  const liesProjekte = async (): Promise<Projekt[]> => baueProjekte(await liesAlle(istProjekt), () => ({ art: 'fehlt' }))

  return { bestand, ablage, zaehleOffen, liesProjekte, liesText: async (pfad) => (await ablage.lies(pfad))?.text ?? null }
}
