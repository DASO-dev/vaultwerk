import { aufbau, inVorlagen } from './aufbau'
import { jahrPasst } from './jahr'
import { liesKopf, zerlegeTabellenzeile } from './markdown'
import { etappennummer, heisst, istEtappe, muster, notizsprache, wort } from './notizwoerter'
import { anzeigename, dateiname, normal, ordnerVon } from './pfad'
import { t } from './sprache'

/**
 * Projektvorlagen sind normale Notizen im Ordner "Projektvorlagen" unter den Ressourcen.
 * Hier wird aus Vorlage und Antworten der fertige Plan. Geschrieben wird nur im Hauptprozess.
 */
export const istVorlage = (pfad: string): boolean =>
  inVorlagen(pfad) && heisst(dateiname(ordnerVon(pfad)), 'notiz.projektvorlagen') && vorsatz.test(dateiname(pfad)) && /\.md$/.test(pfad)
const vorsatz = new RegExp(`^${muster('notiz.vorlage')} +(?=\\S)`, 'i')
/** "Vorlage App" und "Template App" heißen beide "App". */
export const ohneVorlage = (name: string): string => name.replace(vorsatz, '')

export interface Frage {
  text: string
  /** Platzhalter ohne Klammern, zum Beispiel "ZIEL" */
  name: string
  art: 'text' | 'datum' | 'auswahl'
  auswahl: string[]
  /** Gilt, wenn nichts eingetragen wird. Leer heißt: Antwort ist Pflicht. */
  sonst: string
}

interface Bedingung {
  frage: string
  antwort: string
  wirkung: 'weg' | 'dazu' | 'code'
  betrifft: string
  /** Nur bei "dazu": nach dieser Etappe */
  nach: number
}

export interface Vorlage {
  pfad: string
  name: string
  beschreibung: string
  typ: string
  fragen: Frage[]
  bedingungen: Bedingung[]
  notiz: string
  /** Weitere Codeblöcke unter "Projektnotiz", nach Überschrift */
  zusaetze: Map<string, string>
  claude: string
  plugins: string
}

export interface Plandatei {
  /** Vault: ab Vault-Wurzel. Code: ab dem neuen Code-Ordner */
  pfad: string
  text: string
}

export interface Projektplan {
  name: string
  /** Ordnername für Code, leer bei Projekten ohne Code */
  kennung: string
  /** Pfad der Projektnotiz */
  notiz: string
  vault: Plandatei[]
  code: Plandatei[]
}

export type Antworten = Record<string, string>

const GRUND = ['NAME', 'ZIEL', 'KENNUNG', 'DATUM']

/** Inhalt der Abschnitte mit ##. Überschriften in Codeblöcken zählen nicht. */
function abschnitte(text: string): Map<string, string[]> {
  const alle = new Map<string, string[]>()
  let aktuell: string[] = []
  let zaun = ''
  for (const zeile of text.split('\n')) {
    const marke = /^(`{3,})(.*)$/.exec(zeile)
    if (zaun) {
      if (marke && marke[1]!.length >= zaun.length && !marke[2]!.trim()) zaun = ''
    } else if (marke) zaun = marke[1]!
    else if (zeile.startsWith('## ')) {
      aktuell = []
      alle.set(normal(zeile.slice(3).trim()), aktuell)
      continue
    }
    aktuell.push(zeile)
  }
  if (zaun) throw new Error(t('vorlagenfehler.codeblock'))
  return alle
}

function codebloecke(zeilen: readonly string[] = []): string[] {
  const bloecke: string[] = []
  let zaun = ''
  let block: string[] = []
  for (const zeile of zeilen) {
    const marke = /^(`{3,})(.*)$/.exec(zeile)
    if (!zaun) {
      if (marke) {
        zaun = marke[1]!
        block = []
      }
    } else if (marke && marke[1]!.length >= zaun.length && !marke[2]!.trim()) {
      bloecke.push(block.join('\n'))
      zaun = ''
    } else block.push(zeile)
  }
  return bloecke
}

/** Tabellenzeilen ohne Kopf */
const tabelle = (zeilen: readonly string[] = []): string[][] =>
  zeilen
    .filter((z) => z.trim().startsWith('|'))
    .slice(2)
    .map(zerlegeTabellenzeile)

function platzhalter(zelle: string): string {
  const name = /^`?\{\{([A-Z]+)\}\}`?$/.exec(zelle)?.[1]
  if (!name) throw new Error(t('vorlagenfehler.platzhalter', { was: zelle }))
  return name
}

const datumsantwort = new RegExp(`^${muster('vorlage.datum')}\\b`, 'i')
const textantwort = new RegExp(`^${muster('vorlage.text')}\\b`, 'i')

function liesFrage([text = '', name = '', antwort = '']: string[]): Frage {
  const art = datumsantwort.test(antwort) ? 'datum' : textantwort.test(antwort) ? 'text' : 'auswahl'
  const auswahl = art === 'auswahl' ? antwort.split(',').map((a) => a.trim()).filter(Boolean) : []
  if (art === 'auswahl' && auswahl.length < 2) throw new Error(t('vorlagenfehler.auswahl', { was: text }))
  return { text, name: platzhalter(name), art, auswahl, sonst: art === 'auswahl' ? '' : (/„([^“]+)“|[“"]([^”"]+)[”"]/.exec(antwort)?.slice(1).find(Boolean) ?? '') }
}

// Der Platzhalter {nr} steht im Muster maskiert.
const dazumuster = new RegExp(`^${muster('vorlage.kommtDazu').replaceAll('\\{nr\\}', '(\\d+)')}$`, 'i')

function liesBedingung([frage = '', antwort = '', wirkung = '', betrifft = '']: string[]): Bedingung {
  const nach = dazumuster.exec(wirkung)
  const art = nach ? 'dazu' : heisst(wirkung, 'vorlage.entfaellt') ? 'weg' : heisst(wirkung, 'vorlage.codeAnlegen') ? 'code' : null
  if (!art) throw new Error(t('vorlagenfehler.wirkung', { was: wirkung }))
  return { frage: platzhalter(frage), antwort, wirkung: art, betrifft, nach: Number(nach?.slice(1).find(Boolean) ?? 0) }
}

const ueberschrift = (zeile: string): string => /^### (.+)$/.exec(zeile)?.[1]?.trim() ?? ''

/** Bereich eines Abschnitts mit ###, bis zur nächsten Überschrift gleicher oder höherer Ebene */
function bereich(zeilen: readonly string[], passt: (titel: string) => boolean): [number, number] | null {
  const von = zeilen.findIndex((z) => !!ueberschrift(z) && passt(ueberschrift(z)))
  if (von < 0) return null
  const laenge = zeilen.slice(von + 1).findIndex((z) => /^#{1,3} /.test(z))
  return [von, laenge < 0 ? zeilen.length : von + 1 + laenge]
}

const etappenzeile = new RegExp(`^### (${muster('notiz.etappe')})(?: \\d+)?:`, 'i')

/** Englische Vorlagen schreiben {{GOAL}} und {{DATE}}. Gerechnet wird mit den deutschen Namen. */
function deutschePlatzhalter(text: string): string {
  const paare = [['GOAL', 'ZIEL'], ['DATE', 'DATUM'], ['SLUG', 'KENNUNG']] as const
  return paare.reduce<string>((t, [en, de]) => (t.includes(`{{${de}}}`) ? t : t.replaceAll(`{{${en}}}`, `{{${de}}}`)), text)
}

/** Wirft mit einem verständlichen Satz, wenn der Vorlage etwas fehlt. */
export function liesVorlage(pfad: string, roh: string): Vorlage {
  const text = deutschePlatzhalter(roh)
  const teile = abschnitte(text)
  const teil = (s: Parameters<typeof heisst>[1]): string[] | undefined => [...teile].find(([titel]) => heisst(titel, s))?.[1]
  const kopf = teile.values().next().value
  const zeilen = text.slice(liesKopf(text).ende).split('\n')
  const titel = zeilen.find((z) => z.startsWith('# '))?.slice(2).trim() ?? ''
  const absatz = zeilen.slice(zeilen.findIndex((z) => z.startsWith('# ')) + 1).find((z) => z.trim()) ?? ''
  const fragen = tabelle(teil('vorlage.fragen')).map(liesFrage)
  // Die meisten Projekte haben keinen Code. In der eingebauten Vorlage ist das schon angekreuzt.
  if (pfad === EINGEBAUT) for (const f of fragen) if (f.name === 'CODE') f.sonst = f.auswahl[0]!
  const bedingungen = tabelle(teil('vorlage.bedingungen')).map(liesBedingung)
  const [notiz, ...weitere] = codebloecke(teil('vorlage.projektnotiz'))
  const claude = codebloecke(teile.get('claude.md'))[0] ?? ''
  const plugins = codebloecke(teil('vorlage.plugins'))[0] ?? ''
  const typ = liesKopf(text).eigenschaften.find((e) => heisst(e.name, 'notiz.typ'))?.wert

  if (!titel || !kopf) throw new Error(t('vorlagenfehler.ueberschrift'))
  if (!notiz) throw new Error(t('vorlagenfehler.notiz'))
  if (!liesKopf(notiz).ende) throw new Error(t('vorlagenfehler.eigenschaften'))
  for (const pflicht of ['NAME', 'ZIEL']) {
    if (!fragen.some((f) => f.name === pflicht)) throw new Error(t('vorlagenfehler.frageFehlt', { was: `{{${pflicht}}}` }))
  }
  const zusaetze = new Map(weitere.map((w) => [ueberschrift(w.split('\n')[0]!), w]))
  const bekannt = new Set([...GRUND, ...fragen.map((f) => f.name)])
  for (const [, name] of [notiz, claude, ...weitere].join('\n').matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!bekannt.has(name!)) throw new Error(t('vorlagenfehler.ohneFrage', { was: `{{${name}}}` }))
  }
  const braucht = !!codeZeile(notiz) || bedingungen.some((b) => b.wirkung === 'code')
  if (braucht && !claude) throw new Error(t('vorlagenfehler.claude'))
  if (plugins) {
    try {
      JSON.parse(plugins)
    } catch {
      throw new Error(t('vorlagenfehler.plugins'))
    }
  }
  const etappen = notiz.split('\n').map(ueberschrift).filter(istEtappe)
  for (const b of bedingungen) {
    const frage = fragen.find((f) => f.name === b.frage)
    if (!frage?.auswahl.includes(b.antwort)) throw new Error(t('vorlagenfehler.antwort', { antwort: b.antwort, was: `{{${b.frage}}}` }))
    if (b.wirkung === 'weg' && !bereich(notiz.split('\n'), (t) => t === b.betrifft)) {
      throw new Error(t('vorlagenfehler.abschnitt', { was: b.betrifft }))
    }
    if (b.wirkung === 'dazu' && !zusaetze.has(b.betrifft)) throw new Error(t('vorlagenfehler.text', { was: b.betrifft }))
    if (b.wirkung === 'dazu' && !etappen.some((t) => etappennummer(t) === b.nach)) {
      throw new Error(t('vorlagenfehler.etappe', { nr: b.nach }))
    }
  }
  return {
    pfad,
    name: ohneVorlage(titel),
    beschreibung: /^.*?[.!?](?=\s|$)/.exec(absatz)?.[0] ?? absatz,
    typ: typeof typ !== 'string' ? '' : heisst(typ, 'notiz.markeProjekt') ? 'projekt' : typ,
    fragen,
    bedingungen,
    notiz,
    zusaetze,
    claude,
    plugins
  }
}

const codeZeile = (notiz: string): string | undefined =>
  notiz.slice(0, liesKopf(notiz).ende).split('\n').find((z) => z.startsWith('code:'))

/** Ordnername für Code: klein, ohne Umlaute und Leerzeichen */
export const kennungAus = (name: string): string =>
  name
    .normalize('NFC')
    .toLowerCase()
    .replace(/[äöüß]/g, (z) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[z]!)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** Was am Namen nicht geht, leer wenn alles passt. Der Name wird Dateiname und Ziel von Links. */
export function pruefeName(name: string): string {
  if (!name) return t('name.fehlt')
  if (name.length > 80) return t('name.zuLang')
  if (/[\\/:*?"<>|#^[\]{}\p{Cc}]/u.test(name)) return t('name.zeichen')
  if (/^\.|\.$/.test(name)) return t('name.punkt')
  if (!kennungAus(name)) return t('name.leer')
  return ''
}

/** Was am Datum nicht geht, leer wenn alles passt. Ein vertipptes Jahr wie 7288 fällt sonst erst viel später auf. */
export const pruefeDatum = (iso: string): string => (!iso || jahrPasst(iso) ? '' : t('neu.jahrFalsch', { jahr: iso.split('-')[0]! }))

const einzeilig = (wert: string | undefined): string => (wert ?? '').replace(/\s+/g, ' ').trim().normalize('NFC')

/** Antwort, wie sie in die Texte kommt. Leer heißt: fehlt noch. */
export function antwortAuf(frage: Frage, antworten: Antworten): string {
  const wert = einzeilig(antworten[frage.name])
  if (frage.art === 'auswahl') return frage.auswahl.includes(wert) ? wert : frage.sonst
  // Eine Raute oder ein Strich am Anfang würde im Text zur Überschrift oder Liste.
  return wert.replace(/^(?:#+|[-*+>])\s+/, '') || frage.sonst
}

/**
 * Baut alle Texte. Verändert nichts.
 * @param codeOrt Ordner für Code-Projekte, wie er in der Notiz stehen soll, zum Beispiel "~/Developer"
 */
export function planeProjekt(vorlage: Vorlage, antworten: Antworten, datum: string, codeOrt: string): Projektplan {
  const werte = new Map(vorlage.fragen.map((f) => [f.name, antwortAuf(f, antworten)]))
  for (const f of vorlage.fragen) if (!werte.get(f.name)) throw new Error(t('vorlagenfehler.antwortFehlt', { was: f.text }))
  const name = werte.get('NAME')!
  const fehler = pruefeName(name)
  if (fehler) throw new Error(fehler)
  const kennung = kennungAus(name)
  werte.set('KENNUNG', kennung).set('DATUM', datum)
  // In einem Durchgang, damit Platzhalter in den Antworten nur Text bleiben.
  const fuelle = (text: string): string => text.replace(/\{\{([A-Z]+)\}\}/g, (_, n: string) => werte.get(n)!)

  const gilt = vorlage.bedingungen.filter((b) => werte.get(b.frage) === b.antwort)
  let zeilen = vorlage.notiz.split('\n')
  // Erst einfügen, dann weglassen: So passen die Nummern aus der Vorlage.
  for (const b of gilt.filter((x) => x.wirkung === 'dazu')) {
    const [, bis] = bereich(zeilen, (t) => etappennummer(t) === b.nach)!
    zeilen.splice(bis, 0, ...vorlage.zusaetze.get(b.betrifft)!.split('\n'), '')
  }
  for (const b of gilt.filter((x) => x.wirkung === 'weg')) {
    const [von, bis] = bereich(zeilen, (t) => t === b.betrifft)!
    zeilen.splice(von, bis - von)
  }
  let nummer = 0
  zeilen = zeilen.map((z) => z.replace(etappenzeile, (_, name: string) => `### ${name} ${++nummer}:`))

  const mitCode = !!codeZeile(vorlage.notiz) || gilt.some((b) => b.wirkung === 'code')
  if (mitCode) {
    const ende = zeilen.indexOf('---', 1)
    const eigenschaften = zeilen
      .slice(1, ende)
      .filter((z) => !z.startsWith('code:'))
      .map((z) => (/^tags: \[.*\]$/.test(z) && !/\bcoding\b/.test(z) ? z.replace(/\]$/, ', coding]') : z))
    zeilen = ['---', ...eigenschaften, `code: ${codeOrt}/${kennung}`, ...zeilen.slice(ende)]
  }

  const ordner = `${aufbau().projekte}/${name}`
  const notiz = `${ordner}/${name}.md`
  const datei = (text: string): string => `${text.trimEnd()}\n`
  return {
    name,
    kennung: mitCode ? kennung : '',
    notiz,
    vault: [{ pfad: notiz, text: datei(fuelle(zeilen.join('\n'))) }],
    code: mitCode
      ? [
          { pfad: 'CLAUDE.md', text: datei(fuelle(vorlage.claude)) },
          ...(vorlage.plugins ? [{ pfad: '.claude/settings.json', text: datei(vorlage.plugins) }] : []),
          { pfad: '.gitignore', text: ignoriert(vorlage.claude) }
        ]
      : []
  }
}

const nieCommitten = new RegExp(`${muster('vorlage.nieCommitten')}:`, 'i')

/** Aus der Zeile "Nie committen" der CLAUDE.md, damit beides zusammenpasst */
function ignoriert(claude: string): string {
  const zeile = claude.split('\n').find((z) => nieCommitten.test(z)) ?? ''
  const genannt = [...zeile.matchAll(/`([^`]+)`/g)].map((t) => t[1]!)
  return `${[...new Set(['.env.local', '.DS_Store', 'node_modules/', ...genannt.map((g) => (g === 'node_modules' ? 'node_modules/' : g))])].join('\n')}\n`
}

/** Namen der festen Platzhalter in neuen Vorlagen. Außer auf Deutsch gelten die englischen. */
export const platzhalterwort = (name: 'ZIEL' | 'DATUM'): string => (notizsprache() === 'de' ? name : { ZIEL: 'GOAL', DATUM: 'DATE' }[name])

/** Eigenschaften, mit denen jede neue Projektnotiz beginnt */
export const projektkopf = (tags: readonly string[]): string[] => [
  '---', `tags: [${tags.join(', ')}]`, `${wort('notiz.typ')}: ${wort('notiz.markeProjekt')}`, `status: ${wort('notiz.aktiv')}`,
  `${wort('notiz.erstellt')}: {{${platzhalterwort('DATUM')}}}`, '---', ''
]

/** Kennung der eingebauten Vorlage, statt eines Pfads */
export const EINGEBAUT = 'eingebaut'

/** Ein ganz normales Projekt soll immer gehen. Hat der Vault dafür selbst eine Vorlage, gilt die. */
export const brauchtEingebaute = (vorlagen: readonly string[]): boolean =>
  !vorlagen.some((p) => /^(?:(?:anderes|other) )?(?:projekt|project)$/i.test(ohneVorlage(anzeigename(p))))

/** Für Vaults ohne eigene Vorlagen. Bewusst schlank und ohne Bezug auf andere Notizen. */
export function eingebauteVorlage(): string {
  const [ziel, frist] = [platzhalterwort('ZIEL'), notizsprache() === 'de' ? 'FRIST' : 'DUE']
  const etappe = (nr: number, titel: string): string => `### ${wort('notiz.etappe')} ${nr}: ${titel}`
  const wann = wort('vorlage.frageWann')
  return `---
${wort('notiz.typ')}: ${wort('notiz.markeProjekt')}
---

# ${wort('notiz.vorlage')} ${wort('vorlage.eingebautName')}

${wort('vorlage.eingebautText')}

## ${wort('vorlage.fragen')}

| ${wort('vorlage.frage')} | ${wort('vorlage.platzhalter')} | ${wort('vorlage.antwort')} |
|---|---|---|
| ${wort('vorlage.frageName')} | \`{{NAME}}\` | ${wort('vorlage.text')} |
| ${wort('vorlage.frageZiel')} | \`{{${ziel}}}\` | ${wort('vorlage.text')} |
| ${wann} | \`{{${frist}}}\` | ${wort('vorlage.oder', { art: wort('vorlage.datum'), sonst: wort('vorlage.offen') })} |
| ${wort('vorlage.frageCode')} | \`{{CODE}}\` | ${wort('vorlage.nein')}, ${wort('vorlage.ja')} |

## ${wort('vorlage.bedingungen')}

| ${wort('vorlage.frage')} | ${wort('vorlage.antwort')} | ${wort('vorlage.wirkung')} | ${wort('vorlage.betrifft')} |
|---|---|---|---|
| \`{{CODE}}\` | ${wort('vorlage.ja')} | ${wort('vorlage.codeAnlegen')} | |

## ${wort('vorlage.projektnotiz')}

\`\`\`\`markdown
${projektkopf([wort('notiz.markeProjekt')]).join('\n')}
# {{NAME}}

## ${wort('notiz.ziel')}
{{${ziel}}}

## ${wort('notiz.eckdaten')}
- ${wann.replace(/\?$/, '')}: {{${frist}}}

## ${wort('notiz.etappen')}

${etappe(1, wort('vorlage.klaeren'))}
- [ ] ${wort('vorlage.woranFertig')}
- [ ] ${wort('vorlage.schritteAufschreiben')}

${etappe(2, wort('vorlage.umsetzen'))}
- [ ] [${wort('vorlage.schritteAusEins')}]

## ${wort('notiz.spaeter')}

## ${wort('notiz.entscheidungen')}
\`\`\`\`

## CLAUDE.md

\`\`\`\`markdown
${claudeRegeln()}
\`\`\`\`
`
}

/** CLAUDE.md für ein neues Code-Projekt */
export const claudeRegeln = (): string =>
  `# {{NAME}}\n\n{{${platzhalterwort('ZIEL')}}}\n\n${wort('vorlage.claudeRegeln')}\n- ${wort('vorlage.nieCommitten')}: ${wort('vorlage.erzeugteOrdner')}`
