import { liesAbschnitte, liesAufgaben, type Aufgabe } from './aufgaben'
import { istProjekt, istTagebuch, istUebernommen, projektname, projektordner, tagebuch, tagesdatum, uebernommenesProjekt } from './aufbau'
import { aufgabenAus, liesNotiz, type Notiz } from './heute'
import { wikilinkMuster, zerlegeWikilink, type Aufloesung } from './links'
import { bedeutet, heisst, istEtappe, liesZustand, muster, wort, zustaende } from './notizwoerter'
import { dateiname, ordnerVon } from './pfad'
import { t } from './sprache'

export interface Verlaufseintrag {
  /** JJJJ-MM-TT */
  datum: string
  pfad: string
  zeilen: string[]
}

export interface Etappe {
  titel: string
  aufgaben: Aufgabe[]
  /** Text hinter "Fertig, wenn:" */
  fertigWenn: string
  /** Es gibt Aufgaben, und alle sind abgehakt */
  fertig: boolean
}

export interface Projekt {
  pfad: string
  name: string
  /** Eigener Ordner, leer bei einzelnen Notizen */
  ordner: string
  /** "aktiv", "pausiert", "abgeschlossen" oder der Wortlaut aus den Eigenschaften */
  status: string
  /** Zum Beispiel "App" oder "Website" */
  typ: string
  ziel: string
  eckdaten: string[]
  etappen: Etappe[]
  /** Aufgaben unter "Nächste Schritte" */
  schritte: Aufgabe[]
  /** Punkte ohne Kästchen unter "Ideen" und "Später" */
  ideen: string[]
  /** Aufgaben unter "Ideen" und "Später" */
  spaeter: Aufgabe[]
  /** Aufgaben aus den anderen Notizen im Ordner, nur bei übernommenen Projekten */
  ausNotizen: Aufgabe[]
  /** Offene Punkte aus dem Tagebuch, neueste zuerst */
  offen: Aufgabe[]
  /** Alle Kästchen der Notiz */
  kaestchen: { erledigt: number; offen: number }
  /** Neueste zuerst */
  entscheidungen: string[]
  /** Tagebuch und Erwähnungen in den allgemeinen Tagesnotizen, neueste zuerst */
  verlauf: Verlaufseintrag[]
  /** Ordner für das Tagebuch. Leer bei Projekten, die nur aus einer einzelnen Notiz bestehen. */
  tagebuch: string
  /** Steht ein Code-Ordner in den Eigenschaften? Aufgelöst wird er nur im Hauptprozess. */
  hatCode: boolean
}

/** Links auf alle Tagebuch-Einträge eines Tages, für die allgemeine Tagesnotiz */
export const tagebuchLinks = (pfade: Iterable<string>, iso: string): string[] =>
  [...pfade].filter((p) => tagebuch(p)?.datum === iso).sort().map(tagebuchLink)

export const tagebuchLink = (pfad: string): string => `[[${pfad}|${wort('notiz.tagebuch')} ${dateiname(tagebuch(pfad)?.ordner ?? '')}]]`

export const brauchtProjekte = (pfad: string): boolean =>
  istProjekt(pfad) || !!tagesdatum(pfad) || istTagebuch(pfad) || !!uebernommenesProjekt(pfad)

/** Der Name steht mit im Dateinamen, damit Links auf Tagesnotizen eindeutig bleiben. */
export const tagebuchPfad = (projekt: Projekt, iso: string): string => `${projekt.tagebuch}/${iso} ${projekt.name}.md`

export const neuerTagebucheintrag = (projekt: Projekt, iso: string): string =>
  `---\ntags: [${wort('notiz.markeTagebuch')}]\ndate: ${iso}\n---\n\n# ${iso} ${projekt.name}\n\n${wort('notiz.projekt')}: [[${projekt.pfad}|${projekt.name}]]\n\n` +
  `## ${wort('notiz.wasPassiertIst')}\n- \n\n## ${wort('notiz.entscheidungen')}\n- \n\n## ${wort('notiz.offen')}\n- [ ] \n`

const einzugVon = (zeile: string): number => zeile.length - zeile.trimStart().length
const ohneMarke = (zeile: string): string => zeile.trim().replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX/-]\]\s+)?/, '')

/** Zeilen, die das Projekt verlinken, mit allem, was darunter eingerückt ist */
function erwaehnungen(notiz: Notiz, meint: (ziel: string) => boolean): string[] {
  const { zeilen } = notiz
  const links = liesAbschnitte(zeilen).find((a) => bedeutet(a.titel, 'Verknüpfungen'))
  const gefunden: string[] = []
  for (let i = 0; i < zeilen.length; i++) {
    if (links && i >= links.von && i < links.bis) continue
    const zeile = zeilen[i]!
    const passend = [...zeile.matchAll(wikilinkMuster)].filter((t) => meint(zerlegeWikilink(t[2]!).ziel))
    if (!passend.length) continue
    // "[[Projekt]]:" allein sagt auf der Karte des Projekts nichts Neues.
    const text = ohneMarke(zeile)
    const rest = text.startsWith(passend[0]![0]) ? text.slice(passend[0]![0].length).replace(/^\s*:?\s*/, '') : text
    if (rest) gefunden.push(rest)
    const einzug = einzugVon(zeile)
    while (i + 1 < zeilen.length && zeilen[i + 1]!.trim() && einzugVon(zeilen[i + 1]!) > einzug) {
      gefunden.push(ohneMarke(zeilen[++i]!))
    }
  }
  return gefunden
}

const abschnittsZeilen = ({ zeilen }: Notiz, titel: string): string[] => {
  const a = liesAbschnitte(zeilen).find((x) => bedeutet(x.titel, titel))
  return a ? zeilen.slice(a.von, a.bis) : []
}

/** Listenpunkte der obersten Ebene, ohne leere */
const punkte = (zeilen: readonly string[]): string[] =>
  zeilen.filter((z) => /^(?:[-*+]|\d+[.)])\s+\S/.test(z)).map(ohneMarke).filter(Boolean)

/** Unter diesen Überschriften stehen in anderen Vaults meist die Aufgaben. */
export const SCHRITTNAMEN = ['Nächste Schritte', 'Aufgaben']

function schritteAus(notiz: Notiz): Aufgabe[] {
  for (const titel of istUebernommen(notiz.pfad) ? SCHRITTNAMEN : SCHRITTNAMEN.slice(0, 1)) {
    const gefunden = aufgabenAus(notiz, titel)
    if (gefunden) return gefunden
  }
  return []
}

/** Erster normaler Text, wenn es keinen Abschnitt "Ziel" gibt */
function ersterAbsatz({ zeilen }: Notiz): string {
  const istText = (z: string): boolean => !!z.trim() && !/^\s*(?:#|>|[-*+]\s|\d+[.)]\s|\||!\[|```|---|%%)/.test(z)
  const von = zeilen.findIndex(istText)
  if (von < 0) return ''
  const laenge = zeilen.slice(von).findIndex((z) => !istText(z))
  return zeilen.slice(von, laenge < 0 ? undefined : von + laenge).map((z) => z.replace(/\s+/g, ' ').trim()).join('\n')
}

const fertigmuster = new RegExp(muster('notiz.fertigWenn'), 'i')
const fertigvorsatz = new RegExp(`^\\**${muster('notiz.fertigWenn')}:?\\**:?\\s*`, 'i')

function liesEtappen(notiz: Notiz): Etappe[] {
  return liesAbschnitte(notiz.zeilen)
    .filter((a) => istEtappe(a.titel))
    .map(({ titel, von, bis }) => {
      const aufgaben = liesAufgaben(notiz.pfad, notiz.zeilen, von, bis)
      const zeile = notiz.zeilen.slice(von, bis).find((z) => fertigmuster.test(z)) ?? ''
      return {
        titel,
        aufgaben,
        fertigWenn: ohneMarke(zeile).replace(fertigvorsatz, ''),
        fertig: aufgaben.length > 0 && aufgaben.every((a) => a.erledigt)
      }
    })
}

/** Mit Datum zuerst, neueste oben. Neues steht meist weiter unten in der Notiz. */
function liesEntscheidungen(notiz: Notiz): string[] {
  const datum = (text: string): string => /\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? ''
  return punkte(abschnittsZeilen(notiz, 'Entscheidungen'))
    .reverse()
    .sort((a, b) => datum(b).localeCompare(datum(a)))
}

/** Was unter "Ideen" und "Später" steht. Zeilen, die schon als Schritt oder Etappe zählen, kommen nicht noch einmal. */
function liesIdeen(notiz: Notiz): Pick<Projekt, 'ideen' | 'spaeter'> {
  const abschnitte = liesAbschnitte(notiz.zeilen)
  const heisst = (...titel: string[]) => abschnitte.filter((a) => titel.some((x) => bedeutet(a.titel, x)))
  const schonDa = [...heisst('Nächste Schritte'), ...abschnitte.filter((a) => istEtappe(a.titel))]
  const drin = (liste: typeof abschnitte, nr: number): boolean => liste.some((a) => nr >= a.von && nr < a.bis)
  const gesucht = heisst('Ideen', 'Später')
  // Andere Zeilen sind leer, die Nummern bleiben gleich.
  const zeilen = notiz.zeilen.map((z, i) => (drin(gesucht, i) && !drin(schonDa, i) ? z : ''))
  return {
    ideen: punkte(zeilen.filter((z) => !/^(?:[-*+]|\d+[.)])\s+\[[ xX/-]\]/.test(z))),
    spaeter: liesAufgaben(notiz.pfad, zeilen)
  }
}

const typen: Record<string, string> = { app: 'App', website: 'Website' }

export function baueProjekte(texte: ReadonlyMap<string, string>, aufloesen: (ziel: string) => Aufloesung): Projekt[] {
  const notizen = [...texte].map(([pfad, text]) => liesNotiz(pfad, text))
  const mitDatum = (lies: (pfad: string) => string | undefined): { datum: string; notiz: Notiz }[] =>
    notizen
      .flatMap((notiz) => {
        const datum = lies(notiz.pfad)
        return datum ? [{ datum, notiz }] : []
      })
      .sort((a, b) => b.datum.localeCompare(a.datum))
  const tage = mitDatum(tagesdatum)
  const buecher = mitDatum((p) => tagebuch(p)?.datum)

  const rang = (p: Projekt): number => (istAbgeschlossen(p) ? 2 : p.status === 'pausiert' ? 1 : 0)
  return notizen
    .filter((n) => istProjekt(n.pfad))
    .map((notiz): Projekt => {
      const meint = (ziel: string): boolean => {
        const a = aufloesen(ziel)
        return a.art === 'gefunden' && a.pfad === notiz.pfad
      }
      const alle = liesAufgaben(notiz.pfad, notiz.zeilen)
      const erledigt = alle.filter((a) => a.erledigt).length
      const ordner = projektordner(notiz.pfad)
      const eigene = buecher.filter((b) => !!ordner && tagebuch(b.notiz.pfad)?.ordner === ordner)
      const uebernommen = istUebernommen(notiz.pfad)
      const etappen = liesEtappen(notiz)
      const ideen = liesIdeen(notiz)
      const schritte = schritteAus(notiz)
      // Aufgaben stehen auch unter anderen Überschriften, zum Beispiel "Todo".
      const verteilt = alle.filter((a) => ![...etappen.flatMap((e) => e.aufgaben), ...schritte, ...ideen.spaeter].some((b) => b.zeile === a.zeile))
      const typ = (notiz.wert('typ') || notiz.wert('type')).trim()
      return {
        pfad: notiz.pfad,
        name: projektname(notiz.pfad),
        ordner,
        status: liesZustand(notiz.wert('status')),
        typ: typen[typ.toLowerCase()] ?? (typ && !heisst(typ, 'notiz.markeProjekt') ? typ : !typ && notiz.tags.includes('coding') ? 'Coding' : t('projekte.typProjekt')),
        ziel: (abschnittsZeilen(notiz, 'Ziel').map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') || (uebernommen ? ersterAbsatz(notiz) : '')).slice(0, uebernommen ? 400 : undefined),
        eckdaten: punkte(abschnittsZeilen(notiz, 'Eckdaten')),
        etappen,
        schritte: [...schritte, ...verteilt],
        ...ideen,
        ausNotizen: uebernommen
          ? notizen
              .filter((n) => uebernommenesProjekt(n.pfad) === notiz.pfad && !istTagebuch(n.pfad) && !istProjekt(n.pfad))
              .flatMap((n) => liesAufgaben(n.pfad, n.zeilen))
          : [],
        offen: eigene.flatMap((b) => aufgabenAus(b.notiz, 'Offen') ?? []),
        kaestchen: { erledigt, offen: alle.length - erledigt },
        entscheidungen: liesEntscheidungen(notiz),
        verlauf: [
          ...eigene.map((b) => ({ ...b, zeilen: punkte(abschnittsZeilen(b.notiz, 'Was passiert ist')) })),
          ...tage.map((t) => ({ ...t, zeilen: erwaehnungen(t.notiz, meint) }))
        ]
          .filter((e) => e.zeilen.length)
          .map(({ datum, notiz: n, zeilen }) => ({ datum, pfad: n.pfad, zeilen }))
          .sort((a, b) => b.datum.localeCompare(a.datum)),
        // Neue Einträge kommen dorthin, wo schon welche liegen.
        tagebuch: ordner && (eigene[0] ? ordnerVon(eigene[0].notiz.pfad) : `${ordner}/${wort('notiz.tagebuch')}`),
        hatCode: !!notiz.wert('code').trim()
      }
    })
    .sort(
      (a, b) =>
        rang(a) - rang(b) ||
        (b.verlauf[0]?.datum ?? '').localeCompare(a.verlauf[0]?.datum ?? '') ||
        a.name.localeCompare(b.name, 'de')
    )
}

/** Zustand zum Anzeigen, in der Sprache der App */
export const statusname = ({ status }: Pick<Projekt, 'status'>): string => {
  const bekannt = zustaende.find((z) => z === status)
  return bekannt ? t(`status.${bekannt}`) : status
}

export const istAbgeschlossen = (p: Projekt): boolean => p.status === 'abgeschlossen'

/** Weder pausiert noch abgeschlossen. Ohne Angabe gilt ein Projekt als aktiv. */
export const istAktiv = (p: Projekt): boolean => !p.status || p.status === 'aktiv'

export const fertigeEtappen = (p: Projekt): number => p.etappen.filter((e) => e.fertig).length

export function kurzstand(p: Projekt): string {
  if (p.etappen.length) return t('projekt.etappen', { fertig: fertigeEtappen(p), n: p.etappen.length })
  return p.kaestchen.offen ? t('projekt.offen', { n: p.kaestchen.offen }) : ''
}

/** Erster offener Punkt: aus der aktuellen Etappe, sonst aus "Nächste Schritte", sonst aus dem Tagebuch */
export function naechsterSchritt(p: Projekt): string {
  const etappe = p.etappen.find((e) => !e.fertig)
  const offen = [...(etappe?.aufgaben ?? []), ...p.schritte, ...p.offen].find((a) => !a.erledigt)
  return offen?.text ?? ''
}
