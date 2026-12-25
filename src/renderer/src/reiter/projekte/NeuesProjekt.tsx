import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { aufbau } from '../../../../shared/aufbau'
import { isoTag } from '../../../../shared/heute'
import { anzeigename } from '../../../../shared/pfad'
import type { Anlegeergebnis, Codeort } from '../../../../shared/schnittstelle'
import {
  antwortAuf,
  brauchtEingebaute,
  EINGEBAUT,
  eingebauteVorlage,
  ohneVorlage,
  istVorlage,
  liesVorlage,
  planeProjekt,
  pruefeDatum,
  pruefeName,
  type Antworten,
  type Frage,
  type Projektplan,
  type Vorlage
} from '../../../../shared/vorlagen'
import { Karte } from '../../bausteine/Karte'
import { useJetzt, useTexte } from '../../zustand/texte'
import { wort } from '../../../../shared/notizwoerter'
import type { Vault } from '../../zustand/vault'
import type { Bauart } from './Vorlagenbau'
import { t } from '../../../../shared/sprache'

interface Eigenschaften {
  vault: Vault
  zeit: Date | null
  /** Pfad der neuen Projektnotiz */
  fertig: (notiz: string) => void
  abbrechen: () => void
  /** Neue Vorlage, aus einem Projekt oder aus Fragen */
  baueVorlage: (bau: Bauart) => void
}

interface Gelesen {
  pfad: string
  name: string
  vorlage?: Vorlage
  /** Warum sich die Vorlage nicht verwenden lässt */
  fehler?: string
}

/** Angefangene Antworten überstehen einen Wechsel des Reiters, aber keinen Neustart. */
let entwurf: { pfad: string; antworten: Antworten } = { pfad: '', antworten: {} }

function lies(pfad: string, text: string): Gelesen {
  try {
    const vorlage = liesVorlage(pfad, text)
    return { pfad, name: vorlage.name, vorlage }
  } catch (fehler) {
    return { pfad, name: ohneVorlage(anzeigename(pfad)), fehler: (fehler as Error).message }
  }
}

/** "Anderes Projekt" steht am Ende, danach kommt nur noch, was sich nicht verwenden lässt. */
const rang = (g: Gelesen): number => (g.fehler ? 2 : g.vorlage?.typ === 'projekt' ? 1 : 0)

export function NeuesProjekt({ vault, zeit, fertig, abbrechen, baueVorlage }: Eigenschaften) {
  const texte = useTexte(vault, istVorlage)
  const datum = isoTag(useJetzt(zeit))
  const [{ pfad, antworten }, setEntwurf] = useState(entwurf)
  const [code, setCode] = useState<Codeort | null>(null)
  const [zeigtPlan, setZeigtPlan] = useState(false)
  const [hinweis, setHinweis] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [rest, setRest] = useState<string[]>([])

  useEffect(() => void window.dashboard.codeOrt().then(setCode), [])

  const vorlagen = useMemo(
    () =>
      texte && [...texte, ...(brauchtEingebaute([...texte.keys()]) ? [[EINGEBAUT, eingebauteVorlage()] as const] : [])].map(([p, t]) => lies(p, t)).sort((a, b) => rang(a) - rang(b) || a.name.localeCompare(b.name, 'de')),
    [texte]
  )
  const vorlage = vorlagen?.find((v) => v.pfad === pfad)?.vorlage

  const merke = (neu: typeof entwurf): void => {
    entwurf = neu
    setEntwurf(neu)
    setHinweis('')
  }

  if (!vorlagen || !code) return null

  if (!vorlage) {
    return (
      <div className="heute projekt neu">
        <header className="seitenkopf">
          <h1>{t('neu.titel')}</h1>
          <button className="nebenknopf" onClick={abbrechen}>
            {t('allgemein.abbrechen')}
          </button>
        </header>
        <p className="leise">
          {t('neu.was')}
        </p>
        <ul className="vorlagen">
          {vorlagen.map((v) => (
            <li key={v.pfad}>
              <button
                className="karte"
                disabled={!!v.fehler}
                onClick={() => merke({ pfad: v.pfad, antworten })}
              >
                <strong>{v.name}</strong>
                {v.fehler ? (
                  <span className="abweichung">{t('neu.vorlageFehlerhaft', { grund: v.fehler })}</span>
                ) : (
                  <span className="leise">{v.vorlage?.beschreibung}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
        <h2 className="vorlagen-neu">{t('neu.eigeneVorlage')}</h2>
        <ul className="vorlagen">
          <li>
            <button className="karte" onClick={() => baueVorlage({ art: 'fragen' })}>
              <strong>{t('neu.ausFragen')}</strong>
              <span className="leise">{t('neu.ausFragenText')}</span>
            </button>
          </li>
          <li>
            <button className="karte" onClick={() => baueVorlage({ art: 'projekt', pfad: '' })}>
              <strong>{t('neu.ausProjekt')}</strong>
              <span className="leise">{t('neu.ausProjektText')}</span>
            </button>
          </li>
        </ul>
      </div>
    )
  }

  const offen = vorlage.fragen.filter((f) => !antwortAuf(f, antworten))
  const name = vorlage.fragen.find((f) => f.name === 'NAME')
  const namensfehler = name && antworten['NAME']?.trim() ? pruefeName(antwortAuf(name, antworten)) : ''
  const fehlerVon = (f: Frage): string => (f.name === 'NAME' ? namensfehler : f.art === 'datum' ? pruefeDatum(antworten[f.name] ?? '') : '')
  const fehler = vorlage.fragen.map(fehlerVon).find(Boolean) ?? ''
  const plan = offen.length || fehler ? null : planeProjekt(vorlage, antworten, datum, code.ort)

  const zurVorschau = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (fehler) return setHinweis(fehler)
    if (!plan) return setHinweis(t('neu.fehltNoch', { was: offen.map((f) => f.text).join(' ') }))
    const problem = await window.dashboard
      .pruefePlatz(plan.name, plan.kennung)
      .catch(() => t('neu.platzFehler'))
    setHinweis(problem)
    if (!problem) setZeigtPlan(true)
  }

  const legeAn = async (): Promise<void> => {
    if (!plan || laeuft) return
    setLaeuft(true)
    setHinweis('')
    const e = await window.dashboard
      .legeProjektAn(vorlage.pfad, antworten, datum, plan)
      .catch((): Anlegeergebnis => ({ art: 'fehler', text: t('neu.anlegenFehler'), entstanden: [] }))
    if (e.art === 'angelegt') {
      entwurf = { pfad: '', antworten: {} }
      return fertig(e.notiz)
    }
    setLaeuft(false)
    setHinweis(e.text)
    setRest(e.entstanden)
  }

  if (zeigtPlan && plan) {
    return (
      <div className="heute projekt neu">
        <header className="seitenkopf">
          <h1>{plan.name}</h1>
          <p className="leise">{t('neu.vorschauText')}</p>
        </header>
        <Planansicht plan={plan} code={code} />
        {hinweis && (
          <div role="alert">
            <p className="abweichung">{hinweis}</p>
            {rest.length > 0 && (
              <>
                <p>{t('neu.schonEntstanden')}</p>
                <ul className="pfadliste">
                  {rest.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <div className="schnellstart">
          <button className="knopf" disabled={laeuft || rest.length > 0} onClick={() => void legeAn()}>
            {t('neu.anlegen')}
          </button>
          <button
            className="nebenknopf"
            disabled={laeuft}
            onClick={() => {
              setZeigtPlan(false)
              setHinweis('')
              setRest([])
            }}
          >
            {t('allgemein.zurueck')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <form className="heute projekt neu" noValidate onSubmit={(e) => void zurVorschau(e)}>
      <header className="seitenkopf">
        <h1>{t('neu.titel')}</h1>
        <button className="nebenknopf" type="button" onClick={abbrechen}>
          {t('allgemein.abbrechen')}
        </button>
      </header>
      <p className="leise">{t('neu.vorlage', { name: vorlage.name })}</p>
      <section className="karte fragen">
        {vorlage.fragen.map((f, i) => (
          <Feld
            key={f.name}
            frage={f}
            wert={antworten[f.name] ?? (f.art === 'auswahl' ? f.sonst : '')}
            zuerst={i === 0}
            fehler={fehlerVon(f)}
            setze={(wert) => merke({ pfad, antworten: { ...antworten, [f.name]: wert } })}
          />
        ))}
      </section>
      {hinweis && (
        <p className="abweichung" role="alert">
          {hinweis}
        </p>
      )}
      <div className="schnellstart">
        <button className="knopf" type="submit">
          {t('neu.vorschau')}
        </button>
        <button className="nebenknopf" type="button" onClick={() => merke({ pfad: '', antworten })}>
          {t('neu.andereVorlage')}
        </button>
      </div>
    </form>
  )
}

interface FeldEigenschaften {
  frage: Frage
  wert: string
  zuerst: boolean
  fehler: string
  setze: (wert: string) => void
}

function Feld({ frage, wert, zuerst, fehler, setze }: FeldEigenschaften) {
  const id = useId()
  if (frage.art === 'auswahl') {
    return (
      <fieldset>
        <legend>{frage.text}</legend>
        <div className="wahl">
          {frage.auswahl.map((a) => (
            <label key={a}>
              <input type="radio" name={id} checked={wert === a} onChange={() => setze(a)} />
              <span>{a}</span>
            </label>
          ))}
        </div>
      </fieldset>
    )
  }
  const gemeinsam = {
    id,
    value: wert,
    'aria-invalid': !!fehler || undefined,
    'aria-describedby': fehler || frage.sonst ? `${id}-hilfe` : undefined
  }
  return (
    <div>
      <label htmlFor={id}>{frage.text}</label>
      {frage.name === 'ZIEL' ? (
        <textarea {...gemeinsam} rows={2} onChange={(e) => setze(e.target.value)} />
      ) : (
        <input
          {...gemeinsam}
          type={frage.art === 'datum' ? 'date' : 'text'}
          autoFocus={zuerst}
          autoComplete="off"
          onChange={(e) => setze(e.target.value)}
        />
      )}
      {fehler ? (
        <p className="abweichung" id={`${id}-hilfe`}>
          {fehler}
        </p>
      ) : (
        frage.sonst && (
          <p className="leise" id={`${id}-hilfe`}>
            {t('neu.ohneEingabe', { wert: frage.sonst })}
          </p>
        )
      )}
    </div>
  )
}

function Planansicht({ plan, code }: { plan: Projektplan; code: Codeort }) {
  const projekt = `${aufbau().projekte}/${plan.name}`
  return (
    <>
      <Karte titel={t('neu.imVault')} zusatz={`${projekt}/`}>
        <Datei pfad={`${plan.name}.md`} text={plan.vault[0]!.text} />
        <p className="leererordner">{wort('notiz.tagebuch')}/ {t('neu.leererOrdner')}</p>
      </Karte>
      {plan.kennung ? (
        <Karte titel={t('neu.codeOrdner')} zusatz={`${code.ort}/${plan.kennung}/`}>
          {plan.code.map((d) => (
            <Datei key={d.pfad} pfad={d.pfad} text={d.text} />
          ))}
          {code.git ? <p className="leererordner">.git/ {t('neu.leeresGit')}</p> : <p className="leise">{t('neu.gitFehlt')}</p>}
          {code.fehlt && <p className="leise">{t('neu.codeOrtNeu', { ordner: code.ort })}</p>}
        </Karte>
      ) : (
        <p className="leise">{t('neu.keinCode')}</p>
      )}
    </>
  )
}

function Datei({ pfad, text }: { pfad: string; text: string }) {
  return (
    <details className="plandatei">
      <summary>{pfad}</summary>
      <pre tabIndex={0}>{text}</pre>
    </details>
  )
}
