import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  baueAusbildung,
  brauchtAusbildung,
  passendeWoche,
  setzeKonfidenz,
  setzeTabellenwert,
  type Bewertung,
  type Stufe,
  type Thema,
  type Woche,
  type Zeitabschnitt
} from './daten'
import { ausIso, isoTag, liesNotiz } from '../../shared/heute'
import { naechsterAuftrag, pruefung, pruefungsname } from './auftrag'
import { aufbau } from '../../shared/aufbau'
import { anzeigename, dateiname, ordnerVon } from '../../shared/pfad'
import { tageBis } from '../../shared/zeit'
import { Abhaken } from '../../renderer/src/bausteine/Abhaken'
import { Inline } from '../../renderer/src/bausteine/Inline'
import { Karte } from '../../renderer/src/bausteine/Karte'
import { KeinVault } from '../../renderer/src/bausteine/KeinVault'
import { Quelle, type Oeffne } from '../../renderer/src/bausteine/Quelle'
import { Symbol } from '../../renderer/src/bausteine/Symbol'
import type { Reitereigenschaften } from '../../renderer/src/reiter/verzeichnis'
import type { NotizKontext } from '../../renderer/src/notiz/kontext'
import { dokumente } from '../../renderer/src/zustand/dokumente'
import { useHaken, type SetzeHaken } from '../../renderer/src/zustand/haken'
import { linkKlick } from '../../renderer/src/zustand/links'
import { useJetzt, useTexte } from '../../renderer/src/zustand/texte'
import type { Vault } from '../../renderer/src/zustand/vault'
import { Auftrag } from './Tagesauftrag'

const stufen: Record<Stufe, { name: string; klasse: string }> = {
  1: { name: 'sicher', klasse: 'sicher' },
  2: { name: 'mittel', klasse: 'mittel' },
  3: { name: 'unsicher', klasse: 'unsicher' }
}
/** Zum Beispiel "Zeit einplanen: Mo", "Zeit für die Praxisblöcke einplanen" oder "Zeit freihalten" */
const zeitzeile = /\bzeit\b.*\b(einplanen|freihalten)\b/i
const datumMitJahr = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
const kurz = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`

type SetzeWert = (b: Bewertung, wert: string) => Promise<boolean>

export function Ausbildung({ vault, zeit, oeffne, beiLink, melde }: Reitereigenschaften) {
  const jetzt = useJetzt(zeit)
  const heute = isoTag(jetzt)
  const texte = useTexte(vault, brauchtAusbildung)
  const daten = useMemo(() => texte && baueAusbildung(texte), [texte])
  const auftrag = useMemo(
    () => texte && naechsterAuftrag([...texte].map(([pfad, text]) => liesNotiz(pfad, text)), heute),
    [texte, heute]
  )
  const [gewaehlt, setGewaehlt] = useState<number | null>(null)
  const [vorschau, setVorschau] = useState<string | null>(null)
  const { setze: setzeHaken } = useHaken(melde)
  const termin = pruefung()
  const tage = termin ? tageBis(jetzt, termin) : -1

  const setzeWert = useCallback<SetzeWert>(
    async (b, wert) => {
      const { tabelle, blatt } = b
      const ergebnisse: boolean[] = []
      if (tabelle) ergebnisse.push(await dokumente.aendere(tabelle.pfad, (t) => setzeTabellenwert(t, tabelle.name, wert)))
      // Punkte gehören nur in den Wochenplan.
      if (blatt && b.art === 'konfidenz') {
        ergebnisse.push(await dokumente.aendere(blatt.pfad, (t) => setzeKonfidenz(t, wert)))
      }
      const ok = ergebnisse.every(Boolean)
      if (!ok) {
        melde(
          ergebnisse.some(Boolean)
            ? 'Nur an einer von zwei Stellen gespeichert. Bitte noch einmal eintragen.'
            : 'Nicht gespeichert. Die Zeile ist nicht eindeutig zu finden oder die Notiz lässt sich nicht schreiben.'
        )
      }
      return ok
    },
    [melde]
  )

  if (vault.fehler) return <KeinVault vault={vault} />
  if (!daten) return null

  const woche = daten.wochen.find((w) => w.nr === gewaehlt) ?? passendeWoche(daten.wochen, heute)
  const laeuft = woche && woche.von <= heute && heute <= woche.bis
  // In der laufenden Woche steht auch schon die Vorbereitung der nächsten.
  const danach = laeuft ? daten.wochen.find((w) => w.nr > woche.nr) : undefined
  const { kontext } = vault

  return (
    <div className="heute ausbildung" onClick={linkKlick(beiLink)}>
      <header className="seitenkopf">
        <h1>Ausbildung</h1>
        {!termin && <p className="leise">Den Tag der Prüfung trägst du unter Erweiterungen ein.</p>}
        {termin && tage >= 0 && (
          <p className="leise">
            {tage === 0 ? 'Heute ist' : `Noch ${tage} ${tage === 1 ? 'Tag' : 'Tage'} bis zur`} {pruefungsname()} am{' '}
            {datumMitJahr.format(termin)}
          </p>
        )}
      </header>

      {!woche && (
        <Karte titel="Wochen">
          {aufbau().bereiche ? (
            <>
              <p>Es gibt noch keine Wochenpläne. So findet die App sie:</p>
              <ol className="ausbildung-hilfe">
                <li>
                  Lege im Vault den Ordner <code>{aufbau().bereiche}/Ausbildung/Arbeitsblätter/Wochen</code> an, darin einen Ordner pro Woche.
                </li>
                <li>
                  In jede Woche kommt eine Notiz, die so beginnt:
                  <pre>{'---\ntags: [ausbildung, wochenplan]\ntitel: Woche 1, Grundlagen\nwoche: 1\nzeitraum: 04.01.2027 bis 08.01.2027\n---'}</pre>
                </li>
                <li>
                  Die Tage stehen unter der Überschrift „Wochenübersicht“ in einer Tabelle, mit Tag und Schwerpunkt in den ersten zwei Spalten.
                </li>
              </ol>
              <p className="leise">PDFs im Ordner der Woche erscheinen als Druckpakete.</p>
            </>
          ) : (
            <p>Dafür braucht es einen Ordner für Bereiche. Den wählst du in den Einstellungen unter „Dieser Vault“.</p>
          )}
        </Karte>
      )}
      {woche && (
        <>
          <Zeitstrahl abschnitte={daten.zeitstrahl} aktiv={woche.nr} heute={heute} waehle={setGewaehlt} />
          <div className="spalten">
            <div className="spalte">
              {auftrag && <Auftrag auftrag={auftrag} jetzt={jetzt} kontext={kontext} oeffne={oeffne} setze={setzeHaken} />}
              <Tage woche={woche} heute={heute} kontext={kontext} oeffne={oeffne} />
              <Karte titel={`Lernstand Woche ${woche.nr}`} zusatz="1 sicher, 2 mittel, 3 unsicher">
                {woche.bewertungen.length ? (
                  <Bewertungen liste={woche.bewertungen} oeffne={oeffne} setze={setzeWert} />
                ) : (
                  <p className="leise">Für diese Woche ist kein Lernstand vorgesehen.</p>
                )}
              </Karte>
            </div>
            <div className="spalte">
              <Karte titel="Vorbereitung">
                <Vorbereitung woche={woche} kontext={kontext} oeffne={oeffne} setze={setzeHaken} />
                {danach && <Vorbereitung woche={danach} kontext={kontext} oeffne={oeffne} setze={setzeHaken} />}
              </Karte>
              <Druckpakete woche={woche} vault={vault} zeige={setVorschau} melde={melde} />
            </div>
          </div>
        </>
      )}

      {daten.themen.length + daten.weitere.length + daten.punkte.length + daten.teil2.length > 0 && (
        <Karte titel="Lernstand gesamt" zusatz="Lücken zuerst, das unsicherste Blatt zählt">
          <Themen themen={daten.themen} oeffne={oeffne} setze={setzeWert} />
          {daten.weitere.length > 0 && (
            <details className="themenblock">
              <summary>Themen ohne Arbeitsblatt ({daten.weitere.length})</summary>
              <Bewertungen liste={daten.weitere} mitWoche oeffne={oeffne} setze={setzeWert} />
            </details>
          )}
          {daten.punkte.length > 0 && (
            <details className="themenblock">
              <summary>Tests mit Punkten ({daten.punkte.length})</summary>
              <Bewertungen liste={daten.punkte} mitWoche oeffne={oeffne} setze={setzeWert} />
            </details>
          )}
          {daten.teil2.length > 0 && (
            <details className="themenblock">
              <summary>Erst für Teil 2</summary>
              <Themen themen={daten.teil2} oeffne={oeffne} setze={setzeWert} />
            </details>
          )}
        </Karte>
      )}

      {vorschau && <Pdf pfad={vorschau} vault={vault} schliesse={() => setVorschau(null)} melde={melde} />}
    </div>
  )
}

interface ZeitstrahlEigenschaften {
  abschnitte: Zeitabschnitt[]
  aktiv: number
  heute: string
  waehle: (nr: number) => void
}

function Zeitstrahl({ abschnitte, aktiv, heute, waehle }: ZeitstrahlEigenschaften) {
  return (
    <ol className="zeitstrahl" aria-label="Wochen bis zur Prüfung">
      {abschnitte.map(({ von, bis, datum, woche }) => {
        const zustand = woche && (woche.bis < heute ? 'vorbei' : woche.von <= heute ? 'laeuft' : undefined)
        return (
          <li key={von} style={{ flexGrow: bis - von + 1 }}>
            {woche ? (
              <button
                className="abschnitt"
                data-zustand={zustand}
                aria-pressed={woche.nr === aktiv}
                title={woche.titel}
                onClick={() => waehle(woche.nr)}
              >
                <span className="abschnitt-nr">{von}</span>
                <span className="leise">{kurz(datum)}</span>
              </button>
            ) : (
              <div className="abschnitt fremd" title="Mechanik, anderer Ausbilder">
                <span className="abschnitt-nr">{von === bis ? von : `${von} bis ${bis}`}</span>
                <span>Mechanik, anderer Ausbilder</span>
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

interface Teil {
  kontext: NotizKontext
  oeffne: Oeffne
}

function Tage({ woche, heute, kontext, oeffne }: { woche: Woche; heute: string } & Teil) {
  return (
    <Karte titel={`Woche ${woche.nr}`} zusatz={`${kurz(woche.von)} bis ${datumMitJahr.format(ausIso(woche.bis))}`}>
      <p className="auftrag-titel">
        <Quelle name={woche.titel} pfad={woche.pfad} oeffne={oeffne} />
      </p>
      <ol className="tage">
        {woche.tage.map((t, i) => (
          <li key={i} aria-current={t.datum === heute ? 'date' : undefined}>
            <span className="uhrzeit">{t.name}</span>
            <div>
              <p className="tag-titel">
                <Inline text={t.schwerpunkt} kontext={kontext} />
              </p>
              {t.zellen.map((z) => (
                <p key={z.titel}>
                  <span className="leise">{z.titel}: </span>
                  <Inline text={z.text} kontext={kontext} />
                </p>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </Karte>
  )
}

function Vorbereitung({ woche, kontext, oeffne, setze }: { woche: Woche; setze: SetzeHaken } & Teil) {
  const offen = woche.vorbereitung.filter((a) => !a.erledigt).length
  return (
    <div className="gruppe">
      <h3>
        <Quelle name={`Woche ${woche.nr}, ${offen ? `${offen} offen` : 'alles erledigt'}`} pfad={woche.pfad} oeffne={oeffne} />
      </h3>
      {woche.vorbereitung.map((a) => (
        <div key={`${a.zeile}${a.kern}`} className={zeitzeile.test(a.text) ? 'wichtig' : undefined}>
          <Abhaken erledigt={a.erledigt} setze={(an) => setze(a.pfad, a, an)}>
            <Inline text={a.text} kontext={kontext} />
          </Abhaken>
        </div>
      ))}
    </div>
  )
}

interface BewertungenEigenschaften {
  liste: Bewertung[]
  mitWoche?: boolean
  oeffne: Oeffne
  setze: SetzeWert
}

function Bewertungen({ liste, mitWoche = false, oeffne, setze }: BewertungenEigenschaften) {
  return (
    <ul className="bewertungen">
      {liste.map((b) => (
        <li key={b.id}>
          <div>
            <Quelle name={b.name} pfad={b.blatt?.pfad ?? b.tabelle!.pfad} oeffne={oeffne} />
            {mitWoche && b.woche && <span className="leise"> Woche {b.woche}</span>}
            {b.bemerkung && <p className="leise">{b.bemerkung}</p>}
            {b.abweichung && (
              <p className="abweichung">Wochenplan und Arbeitsblatt sind verschieden. Neu eintragen gleicht beide an.</p>
            )}
            {b.art === 'konfidenz' && !b.stufe && b.wert && <p className="abweichung">Eingetragen ist „{b.wert}“</p>}
          </div>
          {b.art === 'punkte' ? <Punkte b={b} setze={setze} /> : <Stufenwahl b={b} setze={setze} />}
        </li>
      ))}
    </ul>
  )
}

function Stufenwahl({ b, setze }: { b: Bewertung; setze: SetzeWert }) {
  // Sofort zeigen, danach gilt wieder, was in den Notizen steht.
  const [geklickt, setGeklickt] = useState<Stufe | 0 | null>(null)
  useEffect(() => setGeklickt(null), [b])
  const stufe = geklickt ?? b.stufe
  return (
    <div className="stufenwahl" role="group" aria-label={`Konfidenz ${b.name}`}>
      {([1, 2, 3] as const).map((s) => (
        <button
          key={s}
          className={stufen[s].klasse}
          aria-pressed={stufe === s}
          aria-label={`${s}, ${stufen[s].name}`}
          title={stufe === s ? 'Noch einmal klicken löscht den Wert' : stufen[s].name}
          onClick={() => {
            // Bei einer Abweichung gleicht ein Klick auf denselben Wert beide Stellen an.
            const neu = stufe === s && !b.abweichung ? 0 : s
            setGeklickt(neu)
            void setze(b, neu ? String(neu) : '').then((ok) => {
              if (!ok) setGeklickt(null)
            })
          }}
        >
          {s}
        </button>
      ))}
    </div>
  )
}

function Punkte({ b, setze }: { b: Bewertung; setze: SetzeWert }) {
  const [eingabe, setEingabe] = useState(b.wert)
  const verworfen = useRef(false)
  useEffect(() => setEingabe(b.wert), [b.wert])
  return (
    <input
      className="punkte"
      aria-label={`Punkte ${b.name}`}
      inputMode="decimal"
      placeholder="Punkte"
      value={eingabe}
      onChange={(e) => {
        if (/^[\d.,/ ]{0,10}$/.test(e.target.value)) setEingabe(e.target.value)
      }}
      onFocus={() => {
        verworfen.current = false
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') verworfen.current = true
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      onBlur={() => {
        const neu = eingabe.trim()
        if (verworfen.current) setEingabe(b.wert)
        else if (neu !== b.wert) void setze(b, neu).then((ok) => !ok && setEingabe(b.wert))
      }}
    />
  )
}

function Themen({ themen, oeffne, setze }: { themen: Thema[]; oeffne: Oeffne; setze: SetzeWert }) {
  return (
    <div className="themen">
      {themen.map((t) => (
        <details key={t.ar} className="thema">
          <summary>
            <span className={`ampel ${t.stufe ? stufen[t.stufe].klasse : 'offen'}`} aria-hidden="true" />
            <span className="thema-name">{t.name}</span>
            <span className="leise">
              {t.stufe ? stufen[t.stufe].name : 'noch offen'}
              {t.stufe && t.offen ? `, ${t.offen} von ${t.blaetter.length} offen` : `, ${t.blaetter.length} ${t.blaetter.length === 1 ? 'Blatt' : 'Blätter'}`}
            </span>
          </summary>
          <Bewertungen liste={t.blaetter} oeffne={oeffne} setze={setze} />
        </details>
      ))}
    </div>
  )
}

interface PdfTeil {
  vault: Vault
  melde: (hinweis: string) => void
}

/** Öffnen und Drucken für eine PDF, Fehler landen als Hinweis unten im Fenster. */
const pdfBefehl = (befehl: (pfad: string) => Promise<void>, fehler: string, melde: (h: string) => void) => (pfad: string) =>
  void befehl(pfad).catch(() => melde(fehler))

function Druckpakete({ woche, vault, zeige, melde }: { woche: Woche; zeige: (pfad: string) => void } & PdfTeil) {
  const rang = (name: string): number => (/azubi/i.test(name) ? 0 : /ausbilder/i.test(name) ? 1 : 2)
  const pdfs = vault.eintraege
    .filter((e) => e.art === 'pdf' && ordnerVon(e.pfad) === woche.ordner)
    .map((e) => e.pfad)
    .sort((a, b) => rang(dateiname(a)) - rang(dateiname(b)) || a.localeCompare(b, 'de'))
  const drucke = pdfBefehl(window.dashboard.drucke, 'Drucken hat nicht geklappt.', melde)
  return (
    <Karte titel="Druckpakete" zusatz={`${pdfs.length} PDF`}>
      <ul className="pdfs">
        {pdfs.map((pfad) => {
          const name = anzeigename(pfad).replace(/\.pdf$/i, '')
          return (
            <li key={pfad}>
              <button className="quelle" title="Vorschau" onClick={() => zeige(pfad)}>
                <Symbol name="pdf" groesse={16} />
                {name}
              </button>
              <button className="nebenknopf" aria-label={`${name} drucken`} onClick={() => drucke(pfad)}>
                Drucken
              </button>
            </li>
          )
        })}
      </ul>
      {!pdfs.length && <p className="leise">In diesem Ordner liegen keine PDFs.</p>}
    </Karte>
  )
}

function Pdf({ pfad, vault, schliesse, melde }: { pfad: string; schliesse: () => void } & PdfTeil) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const stand = vault.nachPfad.get(pfad)?.geaendert ?? 0
  return (
    <dialog ref={dialog} className="pdf-vorschau" onClose={schliesse} aria-labelledby="pdf-titel">
      <header>
        <h2 id="pdf-titel">{anzeigename(pfad)}</h2>
        <button
          className="nebenknopf"
          onClick={() => pdfBefehl(window.dashboard.oeffneExtern, 'Die Datei ließ sich nicht öffnen.', melde)(pfad)}
        >
          Öffnen
        </button>
        <button
          className="nebenknopf"
          onClick={() => pdfBefehl(window.dashboard.drucke, 'Drucken hat nicht geklappt.', melde)(pfad)}
        >
          Drucken
        </button>
        <button className="symbolknopf" aria-label="Schließen" onClick={() => dialog.current?.close()}>
          <Symbol name="kreuz" />
        </button>
      </header>
      <iframe
        title={anzeigename(pfad)}
        src={`vault://datei/${pfad.split('/').map(encodeURIComponent).join('/')}?v=${stand}#toolbar=0&navpanes=0&view=FitH`}
      />
    </dialog>
  )
}
