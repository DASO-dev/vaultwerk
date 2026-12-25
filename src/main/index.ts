import '../plugins'
import { istPluginpfad, type Pluginpaket, type Pluginquelle } from '../shared/fremdplugins'
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, screen, session, shell } from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import type { Ziel } from '../shared/einsortieren'
import { istProjekt, setzeAufbau } from '../shared/aufbau'
import type { Lauf } from '../shared/claudelauf'
import type { Projekt } from '../shared/projekte'
import { baueStaende } from '../shared/projektstand'
import { erscheinungen, type Pluginangebot, type Aussehen, type Erscheinung, type Fensterziel, type Claudestand, type Menuereiter, type Vaultergebnis } from '../shared/schnittstelle'
import { eintragName, istReiter, reiterFolge, standardOrdnung } from '../shared/seitenleiste'
import { entwirf, findeClaude, liesClaudestand, probiere, schlageVor, sortiere } from './claude'
import { alsLauf, chatarten, type Chatart } from '../shared/chat'
import { Claudechats } from './claudechat'
import { AlleVaults } from './alle'
import { beiBeschaedigtem } from './beschaedigt'
import { frageGithub, Neuheit, VERSIONEN } from './neuheit'
import { Ablage } from './vault/ablage'
import type { Haken } from '../shared/aufgaben'
import { Claudelaeufe, pruefeCodeordner } from './claudelauf'
import { skillbeschreibung, type Skillinhalt } from '../shared/skills'
import { liesSkillordner, pruefeSkilldateien, Skills } from './skills'
import { ladeVonLink } from './vonlink'
import { Einrichtung, liesWunsch } from './einrichtung'
import { Ablagefach } from './einstellungen'
import { Extras } from './extras'
import { MINDESTENS, passendesMass, type Mass } from './fenstermass'
import { Handy, rufeErinnerung } from './handy'
import { beispielkalender, Kalender, rufeHelfer } from './kalender'
import { setzeMenue } from './menue'
import { Mitteilungen } from './mitteilung'
import { Bibliotheksdienst, holeDatei } from './bibliothek'
import { Fremdplugins, liesPluginordner, pruefePaket } from './fremdplugins'
import { pluginPreload, Pluginraum, sperreFuerPlugins } from './pluginraum'
import { liesPluginstandDatei, Pluginablage } from './pluginstaende'
import { pluginstaende } from '../shared/plugins'
import { alsCode, codeAus, oeffneAnmeldung, oeffneTerminal, zeigeTerminal } from './projekt'
import { kontoAus, meldungenSeite } from '../shared/github'
import { Push, sendeInsNetz } from './push'
import { rufeGithub, Standablage } from './standablage'
import { kenntSprache, setzeSprache, spracheDesMacs, t } from '../shared/sprache'
import { liesSprachwahl } from './sprache'
import { mitgelieferteThemes, neueKennung, STANDARD_THEME } from '../shared/themes'
import { HOECHSTENS, liesAussehen, liesThemetext, Themeablage } from './themes'
import { meldeProtokollAn, starteVault } from './vault/dienst'
import { HAUPT, Vaultliste } from './vaults'
import { Vertrauen } from './vertrauen'
import { istErsetzt } from './version'
import { holeAusNetz, Wetterdienst } from './wetter'

/**
 * Entwicklung und Prüfskripte arbeiten immer mit dem Demo-Vault, siehe demo/baue.mts.
 * Die fertige App und `npm start` (setzt VAULT_ECHT) öffnen den echten Vault.
 */
const ECHT = app.isPackaged || process.env['VAULT_ECHT'] === '1'
const vaults = new Vaultliste(
  join(app.getPath('userData'), 'vaults.json'),
  // TESTVAULT leer: wie beim allerersten Start
  ECHT || process.env['TESTVAULT'] === '' ? '' : join(__dirname, '../..', process.env['TESTVAULT'] ?? 'demo-vault'),
  // Prüfungen sollen echte Vaults nicht einmal anbieten.
  ECHT ? join(app.getPath('appData'), 'obsidian/obsidian.json') : process.env['OBSIDIAN']
)
const HAT_VAULT = !!vaults.aktiv
// Ohne Vault zeigt alles auf einen Ordner, den es nicht gibt. So kann nichts aus Versehen woanders lesen oder schreiben.
const { id: VAULT_ID, pfad: VAULT } = vaults.aktiv ?? { id: HAUPT, pfad: join(app.getPath('userData'), 'kein-vault') }
const IST_HAUPT = VAULT_ID === HAUPT
/** Jeder weitere Vault hat eigene gemerkte Projekte, Entwürfe und Verläufe. Leer heißt: der normale Bereich */
const PARTITION = IST_HAUPT ? '' : `persist:vault-${VAULT_ID}`
/** Name einer Datei oder eines Ordners, der nur für den offenen Vault gilt */
const eigen = (name: string, id = VAULT_ID): string => (id === HAUPT ? name : `${name}-${id}`)
/** Ordner für neue Code-Projekte, ab dem Benutzerordner */
const CODE = ECHT ? 'Developer' : relative(app.getPath('home'), process.env['CODEORT'] ?? join(__dirname, '../../demo-code'))

// Die Fenster laden nichts aus dem Internet, das macht nur der Hauptprozess. Ohne Namensauflösung kann auch ein Plugin
// über den Namen eines Servers nichts verraten.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1')

const einrichtung = new Einrichtung(join(app.getPath('userData'), `${eigen('vault-aufbau')}.json`))
setzeAufbau(einrichtung.aufbau)
// Zuerst, damit wirklich jeder Befehl gesperrt ist.
sperreFuerPlugins()
const fremde = new Fremdplugins(join(app.getPath('userData'), 'plugins'), app.getVersion())
const plugins = new Pluginablage(join(app.getPath('userData'), `${eigen('plugins')}.json`))

/** Ordner, in denen Claude arbeiten darf. Gilt für alle Vaults. */
const vertrauen = new Vertrauen(new Ablagefach(join(app.getPath('userData'), 'vertraute-ordner.json')))

meldeProtokollAn()

let fenster: BrowserWindow | null = null
let beendet = false

/** Beim Start gemerkt: Danach kann im Programme-Ordner schon eine andere Version liegen. */
const LAEUFT = app.getVersion()
const PLIST = app.isPackaged ? join(process.resourcesPath, '../Info.plist') : ECHT ? '' : (process.env['PLIST'] ?? '')
const ersetzt = (): Promise<boolean> => (PLIST ? istErsetzt(PLIST, LAEUFT) : Promise.resolve(false))
let neustart = false
/** Der Vault, mit dem es nach dem Neustart weitergeht. Gemerkt wird er erst, wenn wirklich beendet wird. */
let wechsel: string | null = null
function starteNeu(zu: string | null = null): void {
  wechsel = zu
  neustart = true
  app.quit()
}

/** Lässt die Oberfläche alles speichern. Liefert, was offen geblieben ist, oder null ohne Antwort. */
function lasseSichern(ziel: BrowserWindow): Promise<string[] | null> {
  return new Promise((fertig) => {
    const { ipc } = ziel.webContents
    const ende = (offen: string[] | null): void => {
      clearTimeout(uhr)
      ipc.removeListener('app:gesichert', antwort)
      ziel.webContents.removeListener('render-process-gone', weg)
      fertig(offen)
    }
    const antwort = (_: unknown, offen: string[]): void => ende(offen)
    // Eine abgestürzte Oberfläche antwortet nicht mehr und hat auch nichts mehr zu speichern.
    const weg = (): void => ende([])
    const uhr = setTimeout(() => ende(null), 5000)
    ipc.once('app:gesichert', antwort)
    ziel.webContents.once('render-process-gone', weg)
    ziel.webContents.send('app:sichern')
  })
}

/** Das Fenster geht erst zu, wenn alles gespeichert ist oder das Verwerfen bestätigt ist. */
function sichereVorSchliessen(ziel: BrowserWindow): void {
  let darfZu = false
  let fragt = false
  ziel.webContents.on('render-process-gone', () => {
    darfZu = true
  })
  ziel.on('close', (ereignis) => {
    if (darfZu) return
    ereignis.preventDefault()
    if (fragt) return
    fragt = true
    void lasseSichern(ziel).then(async (offen) => {
      if (!offen || offen.length) {
        const { response } = await dialog.showMessageBox(ziel, {
          type: 'warning',
          message: t('beenden.nichtGespeichert'),
          detail: offen ? offen.join('\n') : t('beenden.keineAntwort'),
          buttons: [t('beenden.zurueck'), t('beenden.ohneSpeichern')],
          defaultId: 0,
          cancelId: 0
        })
        if (response === 0) {
          fragt = false
          beendet = false
          neustart = false
          return
        }
      }
      darfZu = true
      ziel.close()
      if (beendet) app.quit()
    })
  })
}

/** Wetter und Mac-Kalender. Beides ist freiwillig und erst nach einem Klick aktiv. */
function starteUmfeld(fach: Ablagefach): void {
  // Prüfskripte können das Internet und die Kalenderfreigabe abschalten.
  const offline = !ECHT && process.env['NETZ'] === 'aus'
  const wetter = new Wetterdienst(fach, offline ? () => Promise.reject(new Error('Netz aus')) : holeAusNetz)
  ipcMain.handle('wetter:lesen', () => wetter.lies())
  ipcMain.handle('wetter:suchen', (_, name: unknown) => wetter.suche(name))
  ipcMain.handle('wetter:ort', (_, ort: unknown) => wetter.waehle(ort))

  const beispiel = ECHT ? undefined : process.env['SORTIERER']
  ipcMain.handle('dump:sortieren', (_, nachricht: unknown, ziele: Ziel[], heute: string) =>
    sortiere(nachricht, ziele, heute, join(app.getPath('userData'), 'einsortieren'), beispiel)
  )

  ipcMain.handle('graph:vorschlagen', (_, themen, verbunden) =>
    schlageVor(themen, verbunden, join(app.getPath('userData'), 'einsortieren'), beispiel)
  )

  // Prüfungen fragen weder nach dem echten Konto, noch öffnen sie ein Terminal.
  const nachgestellt = ECHT ? undefined : process.env['CLAUDE_STAND']
  const arbeitsordner = join(app.getPath('userData'), 'einsortieren')
  ipcMain.handle('claude:stand', () => (nachgestellt as Claudestand | undefined) ?? liesClaudestand())
  ipcMain.handle('claude:anmelden', async () => {
    const claude = await findeClaude()
    if (claude && !nachgestellt) await oeffneAnmeldung(claude, join(app.getPath('userData'), 'start'))
  })
  ipcMain.handle('claude:terminal', async () => {
    if (!nachgestellt) await zeigeTerminal()
  })
  ipcMain.handle('claude:probe', () => probiere(arbeitsordner, beispiel))
  ipcMain.handle('vorlage:entwerfen', (_, antworten: unknown, entwurf: unknown, hinweis: unknown) => entwirf(antworten, entwurf, hinweis, arbeitsordner, beispiel))
  ipcMain.handle('willkommen:lesen', async () => (await fach.lies('willkommen')) === true)
  ipcMain.handle('willkommen:merken', () => fach.setze('willkommen', true))
  ipcMain.handle('projekt:codewahl', async () => {
    const ordner = (ECHT ? undefined : process.env['CODEWAHL']) ?? (await waehleOrdner(t('ordnerwahl.code'), t('allgemein.verbinden')))
    if (!ordner) return { code: '', fehler: '' }
    const code = await alsCode(ordner)
    return code ? { code, fehler: '' } : { code: '', fehler: t('ordnerwahl.nichtImBenutzerordner') }
  })

  const kalender = new Kalender(
    ECHT ? rufeHelfer(join(process.resourcesPath, 'kalender')) : beispielkalender(process.env['KALENDER'] === 'verweigert'),
    fach
  )
  ipcMain.handle('kalender:lesen', (_, von: unknown, bis: unknown) => kalender.lies(von, bis))
  ipcMain.handle('kalender:verbinden', () => kalender.verbinde())
  ipcMain.handle('kalender:zeigen', (_, id: unknown, an: unknown) => kalender.zeige(id, an))
  ipcMain.handle('vault:rechte', () =>
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders')
  )
  ipcMain.handle('kalender:rechte', () =>
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars')
  )
}

/** Themes und hell oder dunkel. Liefert das Aussehen, mit dem ein neues Fenster beginnt. */
function starteAussehen(fach: Ablagefach, datei: string): () => Aussehen {
  const ablage = new Themeablage(join(app.getPath('userData'), 'themes'))
  const gemerkt = liesAussehen(datei)
  let stand: Aussehen = { theme: ablage.finde(gemerkt.theme), erscheinung: gemerkt.erscheinung }
  nativeTheme.themeSource = stand.erscheinung
  const setze = (neu: Aussehen): void => {
    stand = neu
    for (const f of BrowserWindow.getAllWindows()) f.webContents.send('theme:geaendert', neu)
  }
  ipcMain.handle('app:erscheinung', async (_, wert: Erscheinung) => {
    if (!erscheinungen.includes(wert)) return
    nativeTheme.themeSource = wert
    setze({ ...stand, erscheinung: wert })
    await fach.setze('erscheinung', wert)
  })
  ipcMain.handle('theme:liste', () => ablage.eigene())
  ipcMain.handle('theme:waehlen', async (_, id: unknown) => {
    const theme = ablage.finde(String(id))
    if (!theme && id !== STANDARD_THEME) throw new Error('Unbekanntes Theme')
    setze({ ...stand, theme })
    await fach.setze('theme', theme?.id ?? STANDARD_THEME)
  })
  ipcMain.handle('theme:sichern', async (_, roh: unknown) => {
    const theme = await ablage.sichere(roh)
    if (stand.theme?.id === theme.id) setze({ ...stand, theme })
  })
  ipcMain.handle('theme:loeschen', async (_, id: unknown) => {
    await ablage.loesche(String(id))
    if (stand.theme?.id !== id) return
    setze({ ...stand, theme: null })
    await fach.setze('theme', STANDARD_THEME)
  })
  ipcMain.handle('theme:exportieren', async (_, id: unknown) => {
    const theme = ablage.finde(String(id))
    if (!theme) throw new Error('Unbekanntes Theme')
    const probe = ECHT ? undefined : process.env['THEMEDATEI']
    const optionen = { defaultPath: `${theme.name.replace(/[/:]/g, ' ')}.vaultwerk-theme.json` }
    const ziel = probe ?? (fenster ? await dialog.showSaveDialog(fenster, optionen) : await dialog.showSaveDialog(optionen)).filePath
    if (!ziel) return false
    await writeFile(ziel, `${JSON.stringify(theme, null, 2)}\n`)
    return true
  })
  ipcMain.handle('theme:importieren', async () => {
    const probe = ECHT ? undefined : process.env['THEMEDATEI']
    const optionen: Electron.OpenDialogOptions = { properties: ['openFile'], filters: [{ name: 'Theme', extensions: ['json'] }] }
    const datei = probe ?? (fenster ? await dialog.showOpenDialog(fenster, optionen) : await dialog.showOpenDialog(optionen)).filePaths[0]
    if (!datei) return { id: '', fehler: '' }
    const theme = (await stat(datei)).size > HOECHSTENS ? null : liesThemetext(await readFile(datei, 'utf8'))
    if (!theme) return { id: '', fehler: t('themes.dateiFalsch') }
    // Eine fremde Datei soll kein eigenes und kein mitgeliefertes Theme überschreiben.
    const vergeben = new Set([...(await ablage.eigene()), ...mitgelieferteThemes()].map((x) => x.id))
    const id = vergeben.has(theme.id) ? neueKennung(theme.name, vergeben) : theme.id
    await ablage.sichere({ ...theme, id })
    return { id, fehler: '' }
  })
  return () => stand
}

/** Gemeinsame Ansicht über alle Vaults */
function starteAlle(offene: Ablage): void {
  const ablagen = new Map([[VAULT_ID, offene]])
  const alle = new AlleVaults(() =>
    vaults.bekannte().map(({ id, pfad }) => {
      const ablage = ablagen.get(id) ?? new Ablage(pfad, join(app.getPath('userData'), 'backups', eigen(basename(pfad), id)))
      ablagen.set(id, ablage)
      const aktiv = id === VAULT_ID
      return {
        id,
        pfad,
        aktiv,
        ablage,
        name: basename(pfad),
        aufbau: aktiv ? einrichtung.aufbau : new Einrichtung(join(app.getPath('userData'), `${eigen('vault-aufbau', id)}.json`)).aufbau,
        plugins: aktiv ? pluginstaende() : liesPluginstandDatei(join(app.getPath('userData'), `${eigen('plugins', id)}.json`))
      }
    })
  )
  ipcMain.handle('alle:lesen', (_, heute: unknown) => alle.lies(String(heute)))
  ipcMain.handle('alle:abhaken', (_, id: unknown, pfad: unknown, haken: Haken, an: unknown) => alle.hakeAb(String(id), String(pfad), haken, an === true))
}

/** Für Links zu GitHub. Prüfungen gehen nur ins Internet, wenn sie es ausdrücklich wollen. */
const LINKNETZ = ECHT || process.env['LINKNETZ'] === '1' ? holeDatei : null

/** Skills von Claude Code, allgemein und pro Projekt */
function starteSkills(fach: Ablagefach, liesText: (pfad: string) => Promise<string | null>): void {
  const skills = new Skills({
    // Prüfungen fassen die echten Skills nie an.
    claude: ECHT ? join(app.getPath('home'), '.claude') : join(app.getPath('userData'), 'claude'),
    fach,
    papierkorb: (pfad) => shell.trashItem(pfad)
  })
  /** Den Code-Ordner liest der Hauptprozess selbst aus der Notiz. null: für alle Projekte */
  const codeVon = async (projekt: unknown): Promise<string | null> => {
    if (projekt === '') return null
    const text = istProjekt(String(projekt)) ? await liesText(String(projekt)) : null
    const ordner = await pruefeCodeordner(text === null ? '' : codeAus(text), VAULT, ECHT ? undefined : join(app.getPath('home'), CODE))
    if (typeof ordner !== 'string') throw new Error(ordner.text)
    return ordner
  }
  ipcMain.handle('skill:liste', async (_, projekt: unknown) => skills.liste(await codeVon(projekt)))
  ipcMain.handle('skill:lesen', async (_, projekt: unknown, name: unknown, ort: unknown, quelle: unknown) =>
    skills.lies(await codeVon(projekt), String(name), (['projekt', 'alle', 'plugin', 'konto'] as const).find((o) => o === ort), String(quelle ?? ''))
  )
  ipcMain.handle('skill:schalten', async (_, projekt: unknown, name: unknown, an: unknown) => {
    const code = await codeVon(projekt)
    if (!code) throw new Error('Kein Projekt')
    return skills.schalte(code, String(name), an === true)
  })
  ipcMain.handle('skill:ordner', async () => {
    const ordner = (ECHT ? undefined : process.env['SKILLWAHL']) ?? (await waehleOrdner(t('skills.ordnerWaehlen'), t('skills.ansehen')))
    if (!ordner) return { inhalt: null, fehler: '' }
    return liesSkillordner(ordner).then((inhalt) => ({ inhalt, fehler: '' }), (e: Error) => ({ inhalt: null, fehler: e.message }))
  })
  ipcMain.handle('skill:link', async (_, link: unknown, pfad: unknown) => {
    try {
      const e = await ladeVonLink(String(link), 'SKILL.md', typeof pfad === 'string' ? pfad : null, LINKNETZ)
      return e.art === 'auswahl' ? { inhalt: null, funde: e.funde, fehler: '' } : { inhalt: pruefeSkilldateien(e.name, e.dateien), funde: [], fehler: '' }
    } catch (e) {
      return { inhalt: null, funde: [], fehler: (e as Error).message }
    }
  })
  ipcMain.handle('skill:hinzufuegen', async (_, projekt: unknown, inhalt: Skillinhalt) => skills.fuegeHinzu(await codeVon(projekt), inhalt))
  ipcMain.handle('skill:entfernen', async (_, projekt: unknown, name: unknown) => skills.entferne(await codeVon(projekt), String(name)))
}

/** Bibliothek, dazu das Installieren und Entfernen von Plugins */
function starteBibliothek(raum: Pluginraum): void {
  const dienst = new Bibliotheksdienst(
    app.isPackaged ? join(process.resourcesPath, 'library') : join(__dirname, '../../library'),
    ECHT ? holeDatei : null
  )
  // Angebote bleiben hier. Die Oberfläche nennt nur die Nummer, damit installiert wird, was geprüft wurde.
  const angebote = new Map<number, { paket: Pluginpaket; quelle: Pluginquelle }>()
  let nummer = 0
  const biete = (paket: Pluginpaket, quelle: Pluginquelle): { angebot: Pluginangebot; fehler: string } => {
    const nr = ++nummer
    angebote.clear()
    angebote.set(nr, { paket, quelle })
    const alt = fremde.finde(paket.manifest.id)
    return { angebot: { nr, manifest: paket.manifest, bisher: alt && { version: alt.version, rechte: alt.permissions } }, fehler: '' }
  }
  const scheitert = (e: unknown): { angebot: null; fehler: string } => ({ angebot: null, fehler: (e as Error).message })
  ipcMain.handle('bibliothek:lesen', () => dienst.lies())
  ipcMain.handle('fremd:holen', async (_, id: unknown) => {
    try {
      return biete(pruefePaket(await dienst.lade('plugins', String(id)), app.getVersion()), 'bibliothek')
    } catch (e) {
      return scheitert(e)
    }
  })
  ipcMain.handle('fremd:ordner', async () => {
    const ordner = (ECHT ? undefined : process.env['PLUGINWAHL']) ?? (await waehleOrdner(t('fremd.ordnerWaehlen'), t('allgemein.oeffnen')))
    if (!ordner) return { angebot: null, fehler: '' }
    try {
      return biete(await liesPluginordner(ordner, app.getVersion()), 'ordner')
    } catch (e) {
      return scheitert(e)
    }
  })
  ipcMain.handle('fremd:link', async (_, link: unknown, pfad: unknown) => {
    try {
      const e = await ladeVonLink(String(link), 'plugin.json', typeof pfad === 'string' ? pfad : null, LINKNETZ)
      if (e.art === 'auswahl') return { angebot: null, funde: e.funde, fehler: '' }
      // In einem Repository liegt oft mehr als das Plugin selbst.
      const dateien = e.dateien.filter((d) => istPluginpfad(d.pfad)).map((d) => ({ pfad: d.pfad, inhalt: Buffer.from(d.daten).toString('base64') }))
      return { ...biete(pruefePaket(dateien, app.getVersion()), 'link'), funde: [] }
    } catch (e) {
      return { ...scheitert(e), funde: [] }
    }
  })
  ipcMain.handle('fremd:installieren', (_, nr: unknown): string => {
    const a = angebote.get(Number(nr))
    if (!a) return t('fremd.fehler')
    try {
      const { id } = fremde.installiere(a.paket, a.quelle, a.paket.manifest.permissions)
      plugins.schalte(id, true)
    } catch (e) {
      return (e as Error).message
    }
    angebote.clear()
    ladeNeu()
    return ''
  })
  ipcMain.handle('fremd:entfernen', async (_, id: unknown) => {
    if (plugins.legeZurueck(String(id))) return ladeNeu()
    fremde.entferne(String(id))
    plugins.vergiss(String(id))
    await raum.vergiss(String(id))
    ladeNeu()
  })
  ipcMain.handle('bibliothek:skill', async (_, name: unknown) => {
    try {
      const dateien = (await dienst.lade('skills', String(name))).map((d) => ({ pfad: d.pfad, text: Buffer.from(d.inhalt, 'base64').toString('utf8') }))
      const kopf = dateien.find((d) => d.pfad === 'SKILL.md')!
      return { inhalt: { name: String(name), beschreibung: skillbeschreibung(kopf.text), dateien: [kopf, ...dateien.filter((d) => d !== kopf)] }, fehler: '' }
    } catch (e) {
      return { inhalt: null, fehler: (e as Error).message }
    }
  })
}

/** Aufgaben an Claude Code schicken und verfolgen */
function starteLaeufe(
  fach: Ablagefach,
  liesText: (pfad: string) => Promise<string | null>,
  liesProjekte: () => Promise<Projekt[]>
): { laeufe: Claudelaeufe; chats: Claudechats; standablage: Standablage } {
  const ersatz = ECHT ? undefined : process.env['CLAUDE_ERSATZ']
  const mitteilungen = new Mitteilungen({
    fach,
    istVorn: () => !!fenster?.isFocused(),
    hinweis: (text) => fenster?.webContents.send('app:hinweis', text),
    zeigeProjekt: (pfad) => zeigeDashboard(pfad, true)
  })
  ipcMain.handle('mitteilung:lesen', () => mitteilungen.sindAn())
  ipcMain.handle('mitteilung:gefragt', () => mitteilungen.istGefragt())
  ipcMain.handle('mitteilung:setzen', (_, an: unknown) => mitteilungen.setze(an === true))
  ipcMain.handle('mitteilung:rechte', () => shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension'))
  const handy = new Handy(
    // Prüfungen legen nie echte Erinnerungen an.
    ECHT ? rufeErinnerung(join(process.resourcesPath, 'erinnerung')) : () => Promise.resolve(process.env['ERINNERUNG'] ?? 'fehlt'),
    fach
  )
  ipcMain.handle('handy:lesen', () => handy.istAn())
  const konto = async (): Promise<string> => kontoAus(String((await fach.lies('github')) ?? ''))
  ipcMain.handle('github:lesen', konto)
  ipcMain.handle('github:setzen', async (_, eingabe: unknown): Promise<string> => {
    const neu = kontoAus(String(eingabe))
    if (neu) await fach.setze('github', neu)
    return neu
  })
  const standablage = new Standablage({
    fach: new Ablagefach(join(app.getPath('userData'), 'standablage.json'), true),
    lies: async () => baueStaende(await liesProjekte()),
    // Prüfungen schreiben nie zu GitHub.
    konto,
    rufe: ECHT ? rufeGithub : (_, methode) => Promise.resolve({ status: methode === 'GET' ? 404 : Number(process.env['GITHUB_ERSATZ'] ?? 201), daten: null }),
    abgelaufen: () => fenster?.webContents.send('app:hinweis', t('stand.abgelaufenHinweis')),
    ruhe: 60_000,
    spaetestens: 5 * 60_000
  })
  const push = new Push({
    fach: new Ablagefach(join(app.getPath('userData'), 'push.json'), true),
    seite: async () => {
      const k = await konto()
      return (ECHT ? undefined : process.env['PUSHSEITE']) ?? (k && meldungenSeite(k))
    },
    sende: sendeInsNetz,
    standschluessel: () => standablage.schluessel(),
    verloren: () => fenster?.webContents.send('app:hinweis', t('push.verlorenHinweis'))
  })
  // Immer nur ein Weg aufs iPhone, sonst käme alles doppelt.
  ipcMain.handle('handy:setzen', async (_, an: unknown) => {
    const stand = await handy.setze(an === true)
    if (stand === 'an') await push.setze(false)
    return stand
  })
  ipcMain.handle('push:lesen', () => push.stand())
  ipcMain.handle('push:setzen', async (_, an: unknown) => {
    const stand = await push.setze(an === true)
    if (stand === 'an') await handy.setze(false)
    return stand
  })
  ipcMain.handle('push:link', async () => clipboard.writeText(await push.link()))
  ipcMain.handle('push:verbinden', async (_, code: unknown) => {
    const ergebnis = await push.verbinde(String(code))
    if (ergebnis === 'an') await handy.setze(false)
    return ergebnis
  })
  ipcMain.handle('push:probe', () => push.probiere())
  ipcMain.handle('stand:lesen', () => standablage.stand())
  ipcMain.handle('stand:setzen', (_, an: unknown) => standablage.setze(an === true))
  ipcMain.handle('stand:verbinden', async (_, zugang: unknown) => {
    const ergebnis = await standablage.verbinde(String(zugang))
    if (ergebnis === 'an') void push.meldeStandbereit()
    return ergebnis
  })
  ipcMain.handle('handy:rechte', () =>
    shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Reminders')
  )
  const sagBescheid = (lauf: Lauf): void => {
    void mitteilungen.melde(lauf)
    // Wer gerade ins Dashboard schaut, braucht es nicht auch noch auf dem Handy.
    if (fenster?.isFocused()) return
    void push.melde(lauf)
    void handy.melde(lauf)
  }
  const laeufe = new Claudelaeufe({
    fach: new Ablagefach(join(app.getPath('userData'), `${eigen('claude-laeufe')}.json`)),
    vault: VAULT,
    lies: liesText,
    melde: (liste) => {
      for (const f of BrowserWindow.getAllWindows()) f.webContents.send('lauf:geaendert', liste)
    },
    beendet: sagBescheid,
    belegt: (ordner) => chats.aendertIn(ordner),
    vertraut: (ordner) => vertrauen.gilt(ordner),
    ...(ECHT ? {} : { nurIn: join(app.getPath('home'), CODE) }),
    // Nur für Prüfungen: ein nachgestelltes Claude Code
    ...(ersatz ? { finde: () => Promise.resolve(ersatz) } : {})
  })
  const chats = new Claudechats({
    fach: new Ablagefach(join(app.getPath('userData'), `${eigen('claude-chats')}.json`), true),
    vault: VAULT,
    ablage: join(app.getPath('userData'), 'gespraeche'),
    lies: liesText,
    melde: (meldung) => fenster?.webContents.send('chat:geaendert', meldung),
    // Wer zuschaut, sieht die Antwort schon.
    beendet: (chat) => void (fenster?.isFocused() || sagBescheid(alsLauf(chat))),
    belegt: (ordner) => laeufe.arbeitetIn(ordner),
    vertraut: (ordner) => vertrauen.gilt(ordner),
    frei: () => laeufe.weiter(),
    ...(ECHT ? {} : { nurIn: join(app.getPath('home'), CODE) }),
    ...(ersatz ? { finde: () => Promise.resolve(ersatz) } : {})
  })
  ipcMain.handle('vertrauen:liste', () => vertrauen.liste())
  ipcMain.handle('vertrauen:geben', (_, ordner: unknown) => vertrauen.gib(String(ordner)))
  ipcMain.handle('vertrauen:nehmen', async (_, ordner: unknown) => {
    await vertrauen.nimm(String(ordner))
    return vertrauen.liste()
  })
  ipcMain.handle('chat:liste', () => chats.liste())
  ipcMain.handle('chat:senden', async (_, id: unknown, projekt: unknown, text: unknown, art: unknown) => {
    if (!chatarten.includes(art as Chatart)) throw new Error('Unbekannte Art')
    const ergebnis = await chats.sende(String(id), String(projekt), String(text), art as Chatart)
    if (ergebnis.art === 'gesendet') void mitteilungen.kuendigeAn()
    return ergebnis
  })
  ipcMain.handle('chat:anhalten', (_, id: unknown) => chats.halteAn(String(id)))
  ipcMain.handle('chat:loeschen', (_, id: unknown) => chats.loesche(String(id)))
  ipcMain.handle('chat:terminal', async (_, id: unknown) => {
    const ziel = await chats.fuersTerminal(String(id))
    if (!ziel) throw new Error('Keine Sitzung')
    await oeffneTerminal(ziel.ordner, join(app.getPath('userData'), 'start'), ziel.sitzung)
  })
  ipcMain.handle('lauf:liste', () => laeufe.liste())
  ipcMain.handle('lauf:senden', async (_, projekt: unknown, quelle: unknown, zeile: unknown, kern: unknown, zusatz: unknown) => {
    const ergebnis = await laeufe.sende(String(projekt), String(quelle), Number(zeile), String(kern), String(zusatz ?? ''))
    if (ergebnis.art === 'gesendet') void mitteilungen.kuendigeAn()
    return ergebnis
  })
  ipcMain.handle('lauf:starten', (_, id: unknown) => laeufe.starteNochmal(String(id)))
  ipcMain.handle('lauf:antworten', (_, id: unknown, text: unknown) => laeufe.antworte(String(id), String(text)))
  ipcMain.handle('lauf:anhalten', (_, id: unknown) => laeufe.halteAn(String(id)))
  ipcMain.handle('lauf:wegraeumen', (_, id: unknown) => laeufe.raeumeWeg(String(id)))
  ipcMain.handle('lauf:terminal', async (_, id: unknown) => {
    const ziel = await laeufe.fuersTerminal(String(id))
    if (!ziel) throw new Error('Keine Sitzung')
    await oeffneTerminal(ziel.ordner, join(app.getPath('userData'), 'start'), ziel.sitzung)
  })
  return { laeufe, chats, standablage }
}

/** Erst antworten, dann beginnen alle Fenster von vorn. */
const ladeNeu = (): void => void setTimeout(() => BrowserWindow.getAllWindows().forEach((f) => f.webContents.reload()), 150)

/** Alle Lizenztexte im Finder. Bei der Entwicklung liegt nur die eigene Lizenz da. */
const zeigeLizenzen = (): void =>
  shell.showItemInFolder(app.isPackaged ? join(process.resourcesPath, 'lizenzen/LICENSE.md') : join(__dirname, '../../LICENSE.md'))

/** Dieselbe Oberfläche für alle Fenster. teil wählt eines der kleinen Fenster. */
function lade(ziel: BrowserWindow, teil = ''): void {
  const url = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && url) void ziel.loadURL(teil ? `${url}#${teil}` : url)
  else void ziel.loadFile(join(__dirname, '../renderer/index.html'), teil ? { hash: teil } : {})
}

let pluginraum: Pluginraum | null = null

/** Was das Fenster nach dem Laden zeigen soll */
let fensterziel: Fensterziel | null = null

function zeigeDashboard(pfad?: string, projekt = false): void {
  const ziel = pfad ? { pfad, projekt } : null
  if (!fenster) {
    fensterziel = ziel
    return oeffneFenster()
  }
  if (fenster.isMinimized()) fenster.restore()
  fenster.show()
  app.focus({ steal: true })
  if (!ziel) return
  if (fenster.webContents.isLoading()) fensterziel = ziel
  else fenster.webContents.send('app:oeffne', ziel)
}

async function waehleOrdner(message = t('ordnerwahl.vault'), buttonLabel = t('ordnerwahl.vaultOeffnen')): Promise<string | undefined> {
  const optionen: Electron.OpenDialogOptions = {
    message,
    buttonLabel,
    properties: ['openDirectory']
  }
  const { canceled, filePaths } = await (fenster ? dialog.showOpenDialog(fenster, optionen) : dialog.showOpenDialog(optionen))
  return canceled ? undefined : filePaths[0]
}

/** Größe und Lage vom letzten Mal, einmal beim Start gelesen */
let fenstermass: unknown
let merkeFenster: (mass: Mass) => void = () => undefined

function oeffneFenster(): void {
  const neu = new BrowserWindow({
    ...passendesMass(fenstermass, screen.getAllDisplays().map((d) => d.workArea)),
    minWidth: MINDESTENS.width,
    minHeight: MINDESTENS.height,
    show: false,
    title: 'Vaultwerk',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 20, y: 20 },
    vibrancy: 'sidebar',
    visualEffectState: 'followWindow',
    webPreferences: {
      partition: PARTITION,
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Für die PDF-Vorschau
      plugins: true,
      // Für installierte Plugins. Welche Ansichten es geben darf, entscheidet pluginraum.ts.
      webviewTag: true
    }
  })
  fenster = neu
  pluginraum?.sichere(neu)

  neu.once('ready-to-show', () => {
    neu.show()
    if (!app.isPackaged) {
      const ms = Date.now() - (process.getCreationTime() ?? Date.now())
      console.log(`Fenster sichtbar nach ${Math.round(ms)} ms`)
    }
  })
  sichereVorSchliessen(neu)
  // Beim Ziehen kommen viele Meldungen, gemerkt wird erst danach.
  let uhr: NodeJS.Timeout | null = null
  const merke = (): void => {
    if (uhr) clearTimeout(uhr)
    uhr = setTimeout(() => {
      if (neu.isDestroyed()) return
      fenstermass = neu.getNormalBounds()
      merkeFenster(fenstermass as Mass)
    }, 400)
  }
  neu.on('resize', merke)
  neu.on('move', merke)
  neu.on('closed', () => {
    fenster = null
  })

  // Die Oberfläche bleibt auf ihrer eigenen Seite.
  neu.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  neu.webContents.on('will-navigate', (ereignis) => ereignis.preventDefault())

  lade(neu)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (app.isReady()) zeigeDashboard()
  })
  let laeufe: Claudelaeufe | null = null
  let chats: Claudechats | null = null
  /** Aufgaben und Gespräche, die ein Neustart abbrechen würde */
  const arbeitet = (): number => (laeufe?.arbeitet() ?? 0) + (chats?.arbeitet() ?? 0)
  let standablage: Standablage | null = null
  app.on('before-quit', (ereignis) => {
    if (!beendet && arbeitet()) {
      const antwort = dialog.showMessageBoxSync({
        type: 'question',
        message: t('beenden.claudeArbeitet', { n: arbeitet() }),
        detail: t('beenden.claudeText'),
        buttons: [t('beenden.weiterarbeiten'), t('beenden.trotzdem')],
        defaultId: 0,
        cancelId: 0
      })
      if (antwort === 0) {
        neustart = false
        return ereignis.preventDefault()
      }
    }
    beendet = true
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('activate', () => {
    if (fenster || !app.isReady()) return
    // Ohne Fenster ist alles gespeichert, der Neustart fällt nicht auf. Eine laufende Aufgabe geht vor.
    void ersetzt().then((ja) => {
      if (ja && !arbeitet()) starteNeu()
      else if (!fenster) oeffneFenster()
    })
  })

  void app.whenReady().then(async () => {
    const einstellungen = join(app.getPath('userData'), 'einstellungen.json')
    const mac = spracheDesMacs(ECHT ? app.getPreferredSystemLanguages() : (process.env['SPRACHE'] ?? 'de').split(','))
    const land = app.getLocaleCountryCode()
    let sprachwahl = liesSprachwahl(einstellungen)
    setzeSprache(sprachwahl || mac, land)
    ipcMain.handle('app:testkopie', () => !ECHT)
    ipcMain.handle('app:ersetzt', ersetzt)
    ipcMain.handle('app:neustart', () => starteNeu())
    ipcMain.handle('app:ziel', () => {
      const ziel = fensterziel
      fensterziel = null
      return ziel
    })
    const fach = new Ablagefach(einstellungen)
    fenstermass = await fach.lies('fenster')
    merkeFenster = (mass) => void fach.setze('fenster', mass).catch((e) => console.error('Fenstergröße nicht gemerkt', e))
    const aussehen = starteAussehen(fach, einstellungen)
    // Prüfungen fragen nie bei GitHub nach.
    const neuheit = new Neuheit(fach, app.getVersion(), ECHT ? frageGithub : () => Promise.resolve(process.env['NEUHEIT']))
    ipcMain.handle('neuheit:schauen', () => neuheit.schaue())
    ipcMain.handle('neuheit:spaeter', (_, version: unknown) => neuheit.spaeter(String(version)))
    ipcMain.handle('neuheit:oeffnen', () => shell.openExternal(VERSIONEN))
    ipcMain.handle('neuheit:lesen', () => neuheit.istAn())
    ipcMain.handle('neuheit:setzen', (_, an: unknown) => neuheit.setze(an === true))
    starteUmfeld(fach)
    const { bestand, ablage, zaehleOffen, liesProjekte, liesText } = starteVault(
      VAULT,
      CODE,
      // Was die App gerade selbst angelegt hat, ist kein fremder Ordner.
      (ordner) => vertrauen.gib(ordner),
      join(app.getPath('userData'), 'backups', eigen(basename(VAULT))),
      session.fromPartition(PARTITION),
      (aenderung) => {
        for (const f of BrowserWindow.getAllWindows()) f.webContents.send('vault:geaendert', aenderung)
        void extras.aktualisiere()
        pluginraum?.meldeAenderung(aenderung.betroffen)
        // Das iPhone zeigt immer den ersten Vault. Leer heißt: gerade zum ersten Mal gelesen
        if (IST_HAUPT && (!aenderung.betroffen.length || aenderung.betroffen.some(istProjekt))) standablage?.geaendert()
      }
    )
    ipcMain.on('vault:aufbau', (e) => (e.returnValue = { aufbau: einrichtung.aufbau, eingerichtet: einrichtung.eingerichtet, hatVault: HAT_VAULT, plugins: pluginstaende(), fremdplugins: fremde.liste(), mehrereVaults: vaults.bekannte().length > 1, aussehen: aussehen(), sprache: { code: sprachwahl || mac, land, wahl: sprachwahl, mac } }))
    ipcMain.handle('vault:einrichten', async (_, wunsch: unknown) => {
      await bestand.gleicheAb()
      const ergebnis = await einrichtung.richteEin(VAULT, bestand.eintraege, liesWunsch(wunsch))
      await bestand.gleicheAb()
      if (ergebnis.art === 'fehler') return ergebnis
      setzeAufbau(einrichtung.aufbau)
      void extras.aktualisiere()
      if (IST_HAUPT) standablage?.geaendert()
      ladeNeu()
      return ergebnis
    })
    starteAlle(ablage)
    starteSkills(fach, liesText)
    pluginraum = new Pluginraum(
      {
        plugins: fremde,
        fach: new Ablagefach(join(app.getPath('userData'), `${eigen('plugin-speicher')}.json`)),
        eintraege: () => bestand.eintraege,
        lies: (pfad) => ablage.lies(pfad),
        // Vor jeder Änderung durch ein Plugin wird gesichert, nicht nur vor der ersten am Tag.
        speichere: (pfad, text, version) => ablage.speichere(pfad, text, version, true),
        oeffne: (pfad) => zeigeDashboard(pfad),
        hinweis: (text) => fenster?.webContents.send('app:hinweis', text)
      },
      pluginPreload(__dirname)
    )
    pluginraum.starte()
    starteBibliothek(pluginraum)
    ;({ laeufe, chats, standablage } = starteLaeufe(fach, liesText, liesProjekte))
    const wechsle = (id: string): Vaultergebnis => {
      if (id === VAULT_ID && HAT_VAULT) return { art: 'abgebrochen' }
      if (arbeitet()) return { art: 'fehler', text: t('vaultwahl.claudeArbeitet') }
      const ziel = vaults.uebernimm(id)
      if (!vaults.kennt(ziel)) return { art: 'fehler', text: t('vaultwahl.ordnerWeg') }
      // Erst antworten, dann beenden
      setTimeout(() => starteNeu(ziel), 100)
      return { art: 'wechselt' }
    }
    ipcMain.handle('vaults:liste', () => vaults.liste())
    ipcMain.handle('vaults:wechseln', (_, id: unknown) => wechsle(String(id)))
    ipcMain.handle('vaults:entfernen', (_, id: unknown) => {
      vaults.entferne(String(id))
      return vaults.liste()
    })
    ipcMain.handle('vaults:hinzufuegen', async (): Promise<Vaultergebnis> => {
      const probe = ECHT ? undefined : process.env['VAULTWAHL']
      const ordner = probe ?? (await waehleOrdner())
      if (!ordner) return { art: 'abgebrochen' }
      const neu = vaults.fuegeHinzu(ordner)
      return 'fehler' in neu ? { art: 'fehler', text: neu.fehler } : wechsle(neu.id)
    })
    const extras = new Extras({
      partition: PARTITION,
      fach,
      lade,
      zeigeDashboard,
      zaehle: zaehleOffen,
      aktiv: HAT_VAULT && (ECHT || process.env['EXTRAS'] === '1')
    })
    let reihenfolge: Menuereiter[] | undefined
    // Bis sich das Fenster meldet, gilt die übliche Reihenfolge.
    const menue = (folge = reihenfolge): void => {
      reihenfolge = folge
      app.setAboutPanelOptions({ applicationName: 'Vaultwerk', applicationVersion: app.getVersion(), copyright: 'Copyright 2026 DASO', credits: t('ueber.text') })
      setzeMenue(() => fenster, zeigeDashboard, () => extras.zeigeSchnellnotiz(), zeigeLizenzen, folge ?? reiterFolge(standardOrdnung()).map((id) => ({ id, name: eintragName(id) })))
    }
    menue()
    ipcMain.handle('sprache:setzen', async (_, wahl: unknown) => {
      if (typeof wahl !== 'string' || (wahl && !kenntSprache(wahl))) throw new Error('Unbekannte Sprache')
      await fach.setze('sprache', wahl)
      sprachwahl = wahl
      setzeSprache(sprachwahl || mac, land)
      reihenfolge = undefined
      menue()
      ladeNeu()
    })
    ipcMain.handle('plugin:schalten', (_, id: unknown, an: unknown) => {
      plugins.schalte(String(id), an === true)
      void extras.aktualisiere()
      ladeNeu()
    })
    ipcMain.handle('plugin:wert', (e, id: unknown, feld: unknown, wert: unknown) => {
      const ok = plugins.setzeWert(String(id), String(feld), wert)
      // Das eigene Fenster weiß es schon, dort wird vielleicht gerade weitergetippt.
      if (ok) for (const f of BrowserWindow.getAllWindows()) if (f.webContents !== e.sender) f.webContents.reload()
      return ok
    })
    ipcMain.handle('app:reihenfolge', (_, folge: unknown) => {
      // Nur gültige Reiter mit Namen. Ausgeblendete fehlen auch im Menü.
      if (!Array.isArray(folge) || !folge.length || folge.length > 60) return
      const liste = (folge as Partial<Menuereiter>[]).flatMap((r): Menuereiter[] =>
        typeof r?.id === 'string' && istReiter(r.id) && typeof r.name === 'string' && r.name ? [{ id: r.id, name: r.name.slice(0, 60) }] : []
      )
      if (liste.length === folge.length && new Set(liste.map((r) => r.id)).size === liste.length) menue(liste)
    })
    await extras.starte()
    // Um Mitternacht zählt ein neuer Tag.
    setInterval(() => void extras.aktualisiere(), 60_000)
    app.on('browser-window-focus', () => void bestand.gleicheAb())
    app.on('will-quit', () => {
      bestand.beende()
      standablage?.beende()
      laeufe?.beendeAlle()
      chats?.beendeAlle()
      if (!neustart) return
      if (wechsel) vaults.waehle(wechsel)
      app.relaunch()
    })
    if (!extras.startetVersteckt()) oeffneFenster()
    beiBeschaedigtem((dateien) => {
      const frage: Electron.MessageBoxOptions = {
        type: 'warning',
        message: t('beschaedigt.titel'),
        detail: t('beschaedigt.text', { dateien: dateien.map((d) => basename(d)).join(', ') }),
        buttons: [t('beschaedigt.gut'), t('beschaedigt.zeigen')],
        cancelId: 0
      }
      void (fenster ? dialog.showMessageBox(fenster, frage) : dialog.showMessageBox(frage)).then(({ response }) => response === 1 && shell.showItemInFolder(dateien[0]!))
    })
  })
}
