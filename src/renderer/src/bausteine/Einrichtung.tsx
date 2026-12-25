import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { aufbau, tagesdatum } from '../../../shared/aufbau'
import { liesKopf } from '../../../shared/markdown'
import { fremdesFormat } from '../../../shared/tagesformat'
import { istVorlage } from '../../../shared/vorlagen'
import {
  brauchtEinrichtung,
  errateSprache,
  kandidaten,
  neuerName,
  planeEinrichtung,
  rollen,
  schlageVor,
  vorausgewaehlt,
  waehlbar,
  type Kandidat,
  type Ordnerwahl,
  type Rolle
} from '../../../shared/einrichtung'
import { normal } from '../../../shared/pfad'
import { sprache as appsprache, sprachen, t } from '../../../shared/sprache'
import { dokumente } from '../zustand/dokumente'
import { HINWEIS } from '../zustand/neuladen'
import { useTexte } from '../zustand/texte'
import type { Vault } from '../zustand/vault'
import { Symbol } from './Symbol'

export type Schritt = 'ordner' | 'projekte'

const texte: Record<Rolle, { name: string; wofuer: string }> = {
  inbox: { name: t('ordnerrolle.inbox'), wofuer: t('ordnerrolle.inboxText') },
  projekte: { name: t('leiste.projekte'), wofuer: t('ordnerrolle.projekteText') },
  tagesnotizen: { name: t('ordnerrolle.tagesnotizen'), wofuer: t('ordnerrolle.tagesnotizenText') },
  bereiche: { name: t('graph.bereiche'), wofuer: t('ordnerrolle.bereicheText') },
  ressourcen: { name: t('graph.wissen'), wofuer: t('ordnerrolle.wissenText') }
}
const freiwillig: readonly Rolle[] = ['bereiche', 'ressourcen']

/** So viele einzelne Notizen zeigt die Suche. */
const TREFFER = 30

interface Eigenschaften {
  vault: Vault
  name: string
  /** Beim ersten Öffnen kommen beide Schritte nacheinander, später nur der gewählte. */
  erstesMal: boolean
  start: Schritt
  schliesse: () => void
}

/** Richtet einen Vault fürs Dashboard ein. Angelegt wird erst am Ende, und nur, was in der Zusammenfassung steht. */
export function Einrichtung({ vault, name, erstesMal, start, schliesse }: Eigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { eintraege } = vault
  const [schritt, setSchritt] = useState<Schritt>(start)
  /** Nach „Später“ ist noch nichts eingerichtet. Dann gilt derselbe Vorschlag wie beim ersten Mal. */
  const [offen] = useState(() => erstesMal || (!window.dashboard.eingerichtet && brauchtEinrichtung((p) => vault.nachPfad.has(p))))
  const [sprache, setSprache] = useState(() => (offen ? errateSprache(eintraege, appsprache()) : aufbau().sprache))
  const [ordner, setOrdner] = useState<Ordnerwahl>(() => {
    if (offen) return schlageVor(eintraege, sprache)
    const { inbox, projekte, tagesnotizen, bereiche, ressourcen } = aufbau()
    return { inbox, projekte, tagesnotizen, bereiche, ressourcen }
  })
  const liste = useMemo(() => kandidaten(eintraege, ordner), [eintraege, ordner])
  /** null, solange niemand etwas angeklickt hat. Dann gilt der Vorschlag. */
  const [auswahl, setAuswahl] = useState<ReadonlySet<string> | null>(null)
  const gewaehlt = useMemo(() => auswahl ?? new Set(vorausgewaehlt(liste, offen ? null : aufbau())), [auswahl, liste, offen])
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  useEffect(() => dialog.current?.showModal(), [])

  const wunsch = (nurNotizen = false) => ({ sprache, ordner, projekte: [...gewaehlt], gezeigt: liste.map((k) => k.id), nurNotizen })
  const plan = useMemo(() => {
    try {
      return { ...planeEinrichtung(eintraege, { sprache, ordner, projekte: [...gewaehlt], nurNotizen: false }), problem: '' }
    } catch (e) {
      return { ordner: [], notizen: [], problem: (e as Error).message }
    }
  }, [eintraege, sprache, ordner, gewaehlt])

  const wechsleSprache = (neu: string): void => {
    setSprache(neu)
    // Ordner, die erst entstehen, heißen dann auch so. Vorhandene bleiben gewählt.
    setOrdner((alt) => Object.fromEntries(rollen.map((r) => [r, vault.nachPfad.has(alt[r]) || alt[r] !== neuerName(r, eintraege, sprache) ? alt[r] : neuerName(r, eintraege, neu)])) as Ordnerwahl)
  }

  const richteEin = async (nurNotizen = false): Promise<void> => {
    if (laeuft) return
    setLaeuft(true)
    setFehler('')
    // Danach lädt das Fenster neu.
    await dokumente.sichereAlle()
    const e = await window.dashboard
      .richteVaultEin(wunsch(nurNotizen))
      .catch(() => ({ art: 'fehler' as const, text: t('einrichtung.fehler'), angelegt: [] }))
    if (e.art === 'fertig') {
      sessionStorage.setItem(HINWEIS, e.angelegt.length ? t('einrichtung.fertigNeu', { was: e.angelegt.length === 1 ? e.angelegt[0]!.replace(/\/$/, '') : t(e.angelegt.every((x) => x.endsWith('/')) ? 'einrichtung.mehrereOrdner' : 'einrichtung.mehrere', { n: e.angelegt.length }) }) : t('einrichtung.fertigNichts'))
      return
    }
    setLaeuft(false)
    setFehler(e.angelegt.length ? `${e.text} ${t('einrichtung.schonAngelegt', { was: e.angelegt.join(', ') })}` : e.text)
  }

  const neues = [...plan.ordner.map((o) => t('einrichtung.ordner', { name: o })), ...plan.notizen.map((n) => t('einrichtung.notiz', { name: n.pfad }))]
  const letzter = !erstesMal || schritt === 'projekte'
  const zeile = (r: Rolle): ReactNode => (
    <Ordnerzeile key={r} rolle={r} vault={vault} sprache={sprache} wert={ordner[r]} setze={(o) => setOrdner({ ...ordner, [r]: o })} />
  )
  return (
    <dialog
      ref={dialog}
      className="auswahl einrichtung"
      aria-labelledby="einrichtung-titel"
      onCancel={(e) => laeuft && e.preventDefault()}
      onClose={schliesse}
    >
      {schritt === 'ordner' ? (
        <>
          <h2 id="einrichtung-titel">{erstesMal ? t('einrichtung.titel', { name }) : t('einrichtung.titelSpaeter')}</h2>
          <p className="leise">
            {erstesMal && `${t('einrichtung.wozu')} `}
            {t('einrichtung.sicher')}
          </p>
          <div className="ordnerwahl">
            <label className="einstellung">
              <div>
                <strong>{t('einrichtung.sprache')}</strong>
                <p className="leise">{t('einrichtung.spracheText')}</p>
              </div>
              <select value={sprache} onChange={(e) => wechsleSprache(e.target.value)}>
                {sprachen().map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {rollen.filter((r) => !freiwillig.includes(r)).map(zeile)}
            <div className="ordnerwahl-titel">
              <strong>{t('einrichtung.freiwillig')}</strong>
              <p className="leise">{t('einrichtung.freiwilligText')}</p>
            </div>
            {freiwillig.map(zeile)}
          </div>
        </>
      ) : (
        <>
          <h2 id="einrichtung-titel">{t('einrichtung.projekte')}</h2>
          <p className="leise">{t('einrichtung.projekteText')}</p>
          <Projektwahl vault={vault}
            liste={liste}
            gewaehlt={gewaehlt}
            projektordner={ordner.projekte}
            schalte={(k) => {
              const neu = new Set(gewaehlt)
              if (!neu.delete(k.id)) neu.add(k.id)
              setAuswahl(neu)
            }}
          />
        </>
      )}

      <p className={plan.problem || fehler ? 'abweichung' : 'leise'} role="status">
        {fehler || plan.problem || (letzter && (neues.length ? t('einrichtung.wirdAngelegt', { was: neues.join(', ') }) : t('einrichtung.nichtsNeues')))}
      </p>
      <div className="einrichtung-ende">
        {erstesMal && schritt === 'ordner' && (
          <button className="nebenknopf" disabled={laeuft} onClick={() => void richteEin(true)}>
            {t('einrichtung.nurNotizen')}
          </button>
        )}
        {erstesMal && schritt === 'projekte' && (
          <button className="nebenknopf" disabled={laeuft} onClick={() => setSchritt('ordner')}>
            {t('allgemein.zurueck')}
          </button>
        )}
        <span />
        <button className="nebenknopf" disabled={laeuft} onClick={() => dialog.current?.close()}>
          {erstesMal ? t('allgemein.spaeter') : t('allgemein.abbrechen')}
        </button>
        {letzter ? (
          <button className="knopf" disabled={laeuft || !!plan.problem} onClick={() => void richteEin()}>
            {laeuft ? t('einrichtung.laeuft') : erstesMal ? t('allgemein.einrichten') : t('einrichtung.uebernehmen')}
          </button>
        ) : (
          <button className="knopf" disabled={!!plan.problem} onClick={() => setSchritt('projekte')}>
            {t('allgemein.weiter')}
          </button>
        )}
      </div>
    </dialog>
  )
}

function Ordnerzeile({ rolle, vault, sprache, wert, setze }: { rolle: Rolle; vault: Vault; sprache: string; wert: string; setze: (ordner: string) => void }) {
  const da = useMemo(() => waehlbar(vault.eintraege), [vault.eintraege])
  const neu = useMemo(() => neuerName(rolle, vault.eintraege, sprache), [rolle, vault.eintraege, sprache])
  const { name, wofuer } = texte[rolle]
  return (
    <label className="einstellung">
      <div>
        <strong>{name}</strong>
        <p className="leise">{wofuer}</p>
        {rolle === 'tagesnotizen' && fremdesFormat() && <p className="abweichung">{t('einrichtung.fremdesFormat', { format: fremdesFormat() })}</p>}
      </div>
      <select value={wert} onChange={(e) => setze(e.target.value)}>
        {freiwillig.includes(rolle) ? <option value="">{t('einrichtung.keiner')}</option> : !da.includes(neu) && <option value={neu}>{t('einrichtung.neu', { name: neu })}</option>}
        {!!wert && wert !== neu && !da.includes(wert) && <option value={wert}>{t('einrichtung.neu', { name: wert })}</option>}
        {da.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  )
}

interface Projektwahleigenschaften {
  liste: readonly Kandidat[]
  vault: Vault
  gewaehlt: ReadonlySet<string>
  projektordner: string
  schalte: (k: Kandidat) => void
}

const brauchtWahl = (pfad: string): boolean => !tagesdatum(pfad) && !istVorlage(pfad)

function Projektwahl({ vault, liste, gewaehlt, projektordner, schalte }: Projektwahleigenschaften) {
  const texte = useTexte(vault, brauchtWahl)
  /** Einzelne Notizen mit Status oder Kästchen sind oft Projekte. Ein Status zählt am meisten. */
  const wieProjekt = useMemo(() => {
    const punkte = new Map<string, number>()
    for (const [pfad, text] of texte ?? []) {
      const n = Math.min(99, text.match(/^\s*[-*+]\s+\[[ xX/]\]/gm)?.length ?? 0) + (liesKopf(text).eigenschaften.some((e) => /^(status|deadline|due)$/i.test(e.name)) ? 100 : 0)
      if (n) punkte.set(pfad, n)
    }
    return punkte
  }, [texte])
  const [suche, setSuche] = useState('')
  const gesucht = normal(suche.trim())
  const passt = (k: Kandidat): boolean => normal(`${k.ordner || k.notiz} ${k.name}`).includes(gesucht)
  const innen = liste.filter((k) => k.imProjektordner && passt(k))
  // Schon Gewähltes steht immer da, einzelne Notizen sonst nur bei einer Suche.
  const aussen = liste.filter((k) => !k.imProjektordner && k.ordner && passt(k))
  const notizen = liste
    .filter((k) => !k.imProjektordner && !k.ordner && passt(k) && (gesucht || gewaehlt.has(k.id) || wieProjekt.has(k.notiz)))
    .sort((a, b) => Number(gewaehlt.has(b.id)) - Number(gewaehlt.has(a.id)) || (wieProjekt.get(b.notiz) ?? 0) - (wieProjekt.get(a.notiz) ?? 0))
  const gruppe = (titel: string, k: readonly Kandidat[]) =>
    k.length > 0 && (
      <section key={titel}>
        <h3 className="leise">{titel}</h3>
        {k.map((x) => (
          <label key={x.id} className="projektwahl">
            <input type="checkbox" checked={gewaehlt.has(x.id)} onChange={() => schalte(x)} />
            <span>
              {x.name}
              <small className="leise">
                {x.ordner ? `${x.ordner}, ${t('graph.notizen', { n: x.notizen })}` : x.notiz}
                {x.neu && gewaehlt.has(x.id) && `, ${t('einrichtung.bekommtNotiz')}`}
              </small>
            </span>
          </label>
        ))}
      </section>
    )
  return (
    <>
      <div className="suchzeile">
        <Symbol name="suche" />
        <input type="search" placeholder={t('einrichtung.suchen')} aria-label={t('einrichtung.suchen')} value={suche} onChange={(e) => setSuche(e.target.value)} />
      </div>
      <div className="projektwahlliste">
        {gruppe(t('einrichtung.in', { ordner: projektordner }), innen)}
        {gruppe(t('einrichtung.andereOrdner'), aussen)}
        {gruppe(t('einrichtung.einzelne'), notizen.slice(0, TREFFER))}
        {!innen.length && !aussen.length && !notizen.length && (
          <p className="leise">{gesucht ? t('allgemein.nichtsGefunden') : liste.length ? t('einrichtung.sucheNotiz') : t('einrichtung.leer')}</p>
        )}
        {!gesucht && innen.length + aussen.length + notizen.length > 0 && liste.some((k) => !k.imProjektordner && !k.ordner && !wieProjekt.has(k.notiz)) && <p className="leise">{t('einrichtung.sucheNotiz')}</p>}
      </div>
      <p className="leise">{t('einrichtung.ausgewaehlt', { n: gewaehlt.size })}</p>
    </>
  )
}
