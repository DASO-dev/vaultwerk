import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { istProjekt, projektname, vorlagenordner } from '../../../../shared/aufbau'
import type { Claudestand } from '../../../../shared/schnittstelle'
import { wort } from '../../../../shared/notizwoerter'
import { liesVorlage, type Vorlage } from '../../../../shared/vorlagen'
import { einfacherEntwurf, textAusEntwurf, vorlageAusProjekt, vorlagenname, type Codewahl, type Vorlagenantworten, type Vorlagenentwurf } from '../../../../shared/vorlagenbau'
import { Karte } from '../../bausteine/Karte'
import { useTexte } from '../../zustand/texte'
import type { Vault } from '../../zustand/vault'
import { t } from '../../../../shared/sprache'

export type Bauart = { art: 'fragen' } | { art: 'projekt'; pfad: string }

interface Eigenschaften {
  vault: Vault
  bau: Bauart
  setzeBau: (bau: Bauart) => void
  /** Die Vorlage liegt im Vault und lässt sich gleich verwenden. */
  fertig: (pfad: string) => void
  abbrechen: () => void
}

/** Neue Projektvorlage, aus einem Projekt oder aus Fragen. Geschrieben wird erst nach der Vorschau. */
export function Vorlagenbau(e: Eigenschaften) {
  return e.bau.art === 'fragen' ? <AusFragen {...e} /> : <AusProjekt {...e} pfad={e.bau.pfad} />
}

function useAnlegen(vault: Vault, fertig: (pfad: string) => void) {
  const [hinweis, setHinweis] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const legeAn = async (name: string, text: string): Promise<void> => {
    const sauber = vorlagenname(name)
    if (!sauber) return setHinweis(t('vorlagenbau.nameFehlt'))
    const pfad = `${vorlagenordner()}/${wort('notiz.vorlage')} ${sauber}.md`
    if (vault.nachPfad.has(pfad)) return setHinweis(t('vorlagenbau.gibtEsSchon', { name: sauber }))
    setLaeuft(true)
    // Ohne Ausgangsfassung wird nur neu angelegt, nie überschrieben.
    const art = await window.dashboard.speichereNotiz(pfad, text, null).then((e) => e.art, () => 'fehler' as const)
    setLaeuft(false)
    if (art === 'gespeichert') return fertig(pfad)
    setHinweis(art === 'konflikt' ? t('vorlagenbau.gibtEsSchon', { name: sauber }) : t('vorlagenbau.fehler'))
  }
  return { hinweis, setHinweis, laeuft, legeAn }
}

function AusProjekt({ vault, pfad, setzeBau, fertig, abbrechen }: Eigenschaften & { pfad: string }) {
  const texte = useTexte(vault, istProjekt)
  const [name, setName] = useState('')
  const { hinweis, setHinweis, laeuft, legeAn } = useAnlegen(vault, fertig)
  const projekt = pfad && projektname(pfad)
  const gilt = vorlagenname(name || projekt)
  const quelle = texte?.get(pfad)
  const text = useMemo(() => (quelle === undefined ? '' : vorlageAusProjekt(quelle, projekt, gilt)), [quelle, projekt, gilt])
  if (!texte) return null

  if (!pfad) {
    const projekte = [...texte.keys()].map((p) => [p, projektname(p)] as const).sort((a, b) => a[1].localeCompare(b[1], 'de'))
    return (
      <div className="heute projekt neu">
        <Kopf titel={t('vorlagenbau.ausProjekt')} text={t('vorlagenbau.welches')} abbrechen={abbrechen} />
        <ul className="vorlagen">
          {projekte.map(([p, n]) => (
            <li key={p}>
              <button className="karte" onClick={() => setzeBau({ art: 'projekt', pfad: p })}>
                <strong>{n}</strong>
              </button>
            </li>
          ))}
        </ul>
        {!projekte.length && <p className="leise">{t('vorlagenbau.keinProjekt')}</p>}
      </div>
    )
  }
  return (
    <div className="heute projekt neu">
      <Kopf
        titel={t('vorlagenbau.aus', { name: projekt })}
        text={t('vorlagenbau.wasBleibt')}
        abbrechen={abbrechen}
      />
      <section className="karte fragen">
        <div>
          <label htmlFor="vorlagenname">{t('vorlagenbau.wieHeissen')}</label>
          <input
            id="vorlagenname"
            autoFocus
            autoComplete="off"
            value={name}
            placeholder={projekt}
            onChange={(e) => {
              setName(e.target.value)
              setHinweis('')
            }}
          />
        </div>
      </section>
      <Vorschau text={text} />
      <Ende hinweis={hinweis}>
        <button className="knopf" disabled={laeuft || !text} onClick={() => void legeAn(gilt, text)}>
          {t('vorlagenbau.anlegen')}
        </button>
        <button className="nebenknopf" disabled={laeuft} onClick={() => setzeBau({ art: 'projekt', pfad: '' })}>
          {t('vorlagenbau.anderes')}
        </button>
      </Ende>
    </div>
  )
}

const LEER: Vorlagenantworten = { name: '', ziel: '', schritte: '', fragen: '', code: 'nein' }
/** Überstehen einen Wechsel des Reiters, aber keinen Neustart. */
let gemerkt: { antworten: Vorlagenantworten; entwurf: Vorlagenentwurf | null } = { antworten: LEER, entwurf: null }

const codefragen: [Codewahl, string][] = [['nein', t('vorlagenbau.nein')], ['ja', t('vorlagenbau.ja')], ['frage', t('vorlagenbau.malSo')]]

function AusFragen({ vault, fertig, abbrechen }: Eigenschaften) {
  const [{ antworten, entwurf }, setStand] = useState(gemerkt)
  const [wunsch, setWunsch] = useState('')
  const [denkt, setDenkt] = useState(false)
  const [claude, setClaude] = useState<Claudestand>('unklar')
  useEffect(() => void window.dashboard.liesClaudestand().then(setClaude, () => undefined), [])
  const { hinweis, setHinweis, laeuft, legeAn } = useAnlegen(vault, (pfad) => {
    gemerkt = { antworten: LEER, entwurf: null }
    fertig(pfad)
  })
  const merke = (neu: Partial<typeof gemerkt>): void => {
    gemerkt = { ...gemerkt, ...neu }
    setStand(gemerkt)
    setHinweis('')
  }
  const text = useMemo(() => (entwurf ? textAusEntwurf(entwurf) : ''), [entwurf])
  const mitClaude = claude === 'bereit' || claude === 'unklar'

  const frage = async (bisher: Vorlagenentwurf | null): Promise<void> => {
    if (denkt) return
    setDenkt(true)
    setHinweis('')
    const e = await window.dashboard.entwirfVorlage(antworten, bisher, wunsch).catch(() => ({ art: 'fehler' as const, text: t('claude.startFehler') }))
    setDenkt(false)
    if (e.art === 'fehler') return setHinweis(e.text)
    merke({ entwurf: e.entwurf })
    setWunsch('')
  }
  const los = (e: FormEvent): void => {
    e.preventDefault()
    if (!vorlagenname(antworten.name)) return setHinweis(t('vorlagenbau.wofuerFehlt'))
    if (mitClaude) void frage(null)
    else merke({ entwurf: einfacherEntwurf({ ...antworten, name: vorlagenname(antworten.name) }) })
  }

  if (entwurf) {
    return (
      <div className="heute projekt neu">
        <Kopf titel={t('neu.vorlage', { name: entwurf.name })} text={t('vorlagenbau.entwurf')} abbrechen={abbrechen} />
        <Vorschau text={text} />
        {mitClaude && (
          <section className="karte fragen">
            <div>
              <label htmlFor="vorlagenwunsch">{t('vorlagenbau.aendern')}</label>
              <textarea id="vorlagenwunsch" rows={2} value={wunsch} disabled={denkt} placeholder={t('vorlagenbau.aendernBeispiel')} onChange={(e) => setWunsch(e.target.value)} />
            </div>
          </section>
        )}
        <Ende hinweis={hinweis}>
          <button className="knopf" disabled={laeuft || denkt} onClick={() => void legeAn(entwurf.name, text)}>
            {t('vorlagenbau.anlegen')}
          </button>
          {mitClaude && (
            <button className="nebenknopf" disabled={denkt || !wunsch.trim()} onClick={() => void frage(entwurf)}>
              {denkt ? t('vorlagenbau.ueberarbeitet') : t('vorlagenbau.ueberarbeiten')}
            </button>
          )}
          <button className="nebenknopf" disabled={laeuft || denkt} onClick={() => merke({ entwurf: null })}>
            {t('vorlagenbau.zuFragen')}
          </button>
        </Ende>
      </div>
    )
  }

  const feld = (name: 'ziel' | 'schritte' | 'fragen', titel: string, hilfe: string, reihen: number) => (
    <div>
      <label htmlFor={`bau-${name}`}>{titel}</label>
      <textarea id={`bau-${name}`} rows={reihen} value={antworten[name]} aria-describedby={`bau-${name}-hilfe`} onChange={(e) => merke({ antworten: { ...antworten, [name]: e.target.value } })} />
      <p className="leise" id={`bau-${name}-hilfe`}>
        {hilfe}
      </p>
    </div>
  )
  return (
    <form className="heute projekt neu" noValidate onSubmit={los}>
      <Kopf
        titel={t('vorlagenbau.ausFragen')}
        text={mitClaude ? t('vorlagenbau.mitClaude') : t('vorlagenbau.ohneVerbindung')}
        abbrechen={abbrechen}
      />
      <section className="karte fragen">
        <div>
          <label htmlFor="bau-name">{t('vorlagenbau.frageArt')}</label>
          <input id="bau-name" autoFocus autoComplete="off" maxLength={60} value={antworten.name} placeholder={t('vorlagenbau.frageArtBeispiel')} onChange={(e) => merke({ antworten: { ...antworten, name: e.target.value } })} />
        </div>
        {feld('ziel', t('vorlagenbau.frageEnde'), t('vorlagenbau.frageEndeBeispiel'), 2)}
        {feld('schritte', t('vorlagenbau.frageSchritte'), t('vorlagenbau.frageSchritteBeispiel'), 5)}
        {feld('fragen', t('vorlagenbau.frageAnders'), t('vorlagenbau.frageAndersBeispiel'), 3)}
        <fieldset>
          <legend>{t('vorlagenbau.frageCode')}</legend>
          <div className="wahl">
            {codefragen.map(([wert, name]) => (
              <label key={wert}>
                <input type="radio" name="bau-code" checked={antworten.code === wert} onChange={() => merke({ antworten: { ...antworten, code: wert } })} />
                <span>{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <Ende hinweis={hinweis}>
        <button className="knopf" type="submit" disabled={denkt}>
          {denkt ? t('vorlagenbau.entwirft') : t('vorlagenbau.entwerfen')}
        </button>
        {mitClaude && (
          <button
            className="nebenknopf"
            type="button"
            disabled={denkt}
            onClick={() => (vorlagenname(antworten.name) ? merke({ entwurf: einfacherEntwurf({ ...antworten, name: vorlagenname(antworten.name) }) }) : setHinweis(t('vorlagenbau.wofuerFehlt')))}
          >
            {t('vorlagenbau.ohneClaude')}
          </button>
        )}
      </Ende>
    </form>
  )
}

function Kopf({ titel, text, abbrechen }: { titel: string; text: string; abbrechen: () => void }) {
  return (
    <header>
      <div className="seitenkopf">
        <h1>{titel}</h1>
        <button className="nebenknopf" type="button" onClick={abbrechen}>
          {t('allgemein.abbrechen')}
        </button>
      </div>
      <p className="leise">{text}</p>
    </header>
  )
}

function Ende({ hinweis, children }: { hinweis: string; children: ReactNode }) {
  return (
    <>
      {hinweis && (
        <p className="abweichung" role="alert">
          {hinweis}
        </p>
      )}
      <div className="schnellstart">{children}</div>
    </>
  )
}

/** Zeigt die Vorlage so, wie sie sich später verhält, und nicht als Rohtext. */
function Vorschau({ text }: { text: string }) {
  const vorlage = useMemo((): Vorlage | null => {
    try {
      return text ? liesVorlage('', text) : null
    } catch {
      return null
    }
  }, [text])
  if (!vorlage) return text ? <p className="abweichung">{t('vorlagenbau.gehtNicht')}</p> : null
  const abschnitte: { titel: string; punkte: string[] }[] = []
  for (const z of vorlage.notiz.split('\n')) {
    const titel = /^#{2,3} (.+)$/.exec(z)?.[1]
    if (titel) abschnitte.push({ titel, punkte: [] })
    else if (z.trim() && abschnitte.length && !z.startsWith('{{ZIEL}}')) abschnitte.at(-1)!.punkte.push(z.replace(/^\s*[-*+]\s+(?:\[ \]\s*)?/, '').replace(/\*\*/g, '').replace(/\{\{[A-Z]+\}\}/g, '…'))
  }
  return (
    <>
      <Karte titel={t('vorlagenbau.fragenBeimAnlegen')} zusatz={String(vorlage.fragen.length)}>
        <ul className="punkte-liste alles">
          {vorlage.fragen.map((f) => (
            <li key={f.name}>
              {f.text} <span className="leise">{f.art === 'auswahl' ? f.auswahl.join(', ') : f.art === 'datum' ? t('vorlagenbau.datum') : ''}</span>
            </li>
          ))}
        </ul>
      </Karte>
      <Karte titel={t('vorlagenbau.aufbau')}>
        <div className="vorlagenaufbau">
          {abschnitte.map((a, i) => (
            <div key={i}>
              <strong>{a.titel}</strong>
              {a.punkte.length > 0 && (
                <ul>
                  {a.punkte.map((p, n) => (
                    <li key={n}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        <details className="plandatei">
          <summary>{t('vorlagenbau.text')}</summary>
          <pre tabIndex={0}>{text}</pre>
        </details>
      </Karte>
    </>
  )
}
