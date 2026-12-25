import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { baueZiele } from '../../../../shared/einsortieren'
import {
  baueEbene,
  baueNetz,
  istVoll,
  nichtDabei,
  ordneAn,
  spaltenVon,
  type Ebene,
  type Grund,
  type Kante,
  type Knoten,
  type Punkt,
  type Themenart,
  type Vorschlag
} from '../../../../shared/graph'
import { ergaenzeLink } from '../../../../shared/heute'
import { anzeigename, dateiname } from '../../../../shared/pfad'
import { vorTagen } from '../../../../shared/zeit'
import { Fehlende } from '../../bausteine/Fehlende'
import { KeinVault } from '../../bausteine/KeinVault'
import type { Oeffne } from '../../bausteine/Quelle'
import { Symbol } from '../../bausteine/Symbol'
import { dokumente } from '../../zustand/dokumente'
import { useJetzt, useTexte } from '../../zustand/texte'
import { useAussehen } from '../../zustand/theme'
import type { Vault } from '../../zustand/vault'
import { t } from '../../../../shared/sprache'

// Die 3D-Bibliothek lädt erst, wenn jemand den Graph öffnet.
const Themenraum = lazy(() => import('../../raum/Themenraum').then((m) => ({ default: m.Themenraum })))
const Gehirn = lazy(() => import('../../raum/Gehirn').then((m) => ({ default: m.Gehirn })))

const ansichten = { raum: '3D', flach: t('graph.flach'), gehirn: t('graph.gehirn') } as const
type Ansicht = keyof typeof ansichten
const ANSICHT = 'graph-ansicht'

const SPEICHER = 'graph-vorschlaege'
const alleNotizen = (): boolean => true
const artnamen: Record<Themenart, string> = { projekt: t('projekte.typProjekt'), bereich: t('graph.bereich'), wissen: t('graph.wissen') }
const grundnamen: Record<Grund['art'], string> = {
  text: t('graph.imText'),
  liste: t('graph.inListe'),
  erwaehnt: t('graph.erwaehnt')
}

interface Gemerkt extends Vorschlag {
  verworfen: boolean
}
const KEINE: Gemerkt[] = []

function liesVorschlaege(): Gemerkt[] {
  try {
    const wert: unknown = JSON.parse(localStorage.getItem(SPEICHER) ?? '[]')
    return Array.isArray(wert) ? (wert as Gemerkt[]) : []
  } catch {
    return []
  }
}

const paar = (k: { von: string; nach: string }): string => `${k.von}\n${k.nach}`

interface Eigenschaften {
  vault: Vault
  zeit: Date | null
  oeffne: Oeffne
  melde: (hinweis: string) => void
}

/** Themen und ihre Verbindungen. Zu jeder Linie steht rechts, woher sie kommt. */
export function Graph({ vault, zeit, oeffne, melde }: Eigenschaften) {
  const jetzt = useJetzt(zeit)
  const texte = useTexte(vault, alleNotizen)
  const { kontext, nachPfad } = vault
  const netz = useMemo(
    () => texte && baueNetz(texte, (p) => nachPfad.get(p)?.geaendert ?? 0, kontext.aufloesen),
    [texte, nachPfad, kontext]
  )
  const fehlt = useMemo(() => (netz && texte ? nichtDabei(texte.keys(), (p) => netz.notizen.has(p)) : []), [netz, texte])
  const [pfad, setPfad] = useState('')
  const ebene = useMemo(() => netz && baueEbene(netz, pfad), [netz, pfad])
  const [gewaehlt, setGewaehlt] = useState('')
  const [zeigt, setZeigt] = useState('')
  const [vorschlaege, setVorschlaege] = useState(liesVorschlaege)
  const [sucht, setSucht] = useState(false)
  const [ansicht, setAnsicht] = useState<Ansicht>(() => {
    const wert = localStorage.getItem(ANSICHT)
    return wert && wert in ansichten ? (wert as Ansicht) : 'raum'
  })

  const merke = (neu: Gemerkt[]): void => {
    setVorschlaege(neu)
    localStorage.setItem(SPEICHER, JSON.stringify(neu))
  }
  const gehe = (ziel: string): void => {
    setPfad(ziel)
    setGewaehlt('')
    setZeigt('')
  }

  // Bleibt dieselbe Liste, solange sich nichts ändert, sonst entstünde die 3D-Szene ständig neu.
  const offen = useMemo(() => {
    if (!ebene || ebene.pfad) return KEINE
    const da = new Set(ebene.knoten.map((k) => k.id))
    const vorhanden = new Set(ebene.kanten.map(paar))
    return vorschlaege.filter((v) => !v.verworfen && !vorhanden.has(paar(v)) && da.has(v.von) && da.has(v.nach))
  }, [ebene, vorschlaege])

  if (vault.fehler) return <KeinVault vault={vault} />
  if (!netz || !ebene) return null

  const uebersicht = !ebene.pfad
  // Das Gehirn zeigt jede Notiz, die anderen beiden nur Themen.
  const leer = uebersicht && !ebene.knoten.length && (ansicht !== 'gehirn' || !texte?.size)
  const knoten = new Map(ebene.knoten.map((k) => [k.id, k]))

  const frage = async (): Promise<void> => {
    if (!texte) return
    setSucht(true)
    const beschreibung = new Map(baueZiele(texte, '').map((z) => [z.pfad, z.beschreibung]))
    const themen = ebene.knoten.map((k) => ({ id: k.id, name: k.name, art: k.art, beschreibung: beschreibung.get(k.haupt) ?? '' }))
    const verbunden = [...ebene.kanten, ...vorschlaege].map((k) => [k.von, k.nach] as [string, string])
    const e = await window.dashboard.schlageVerbindungenVor(themen, verbunden).catch(() => ({ art: 'fehler' as const, text: t('claude.startFehler') }))
    setSucht(false)
    if (e.art === 'fehler') return melde(e.text)
    merke([...vorschlaege, ...e.vorschlaege.map((v) => ({ ...v, verworfen: false }))])
    setGewaehlt('')
    if (!e.vorschlaege.length) melde(t('graph.nichtsGefunden'))
  }
  const nimmAn = async (v: Vorschlag): Promise<void> => {
    const [a, b] = [knoten.get(v.von), knoten.get(v.nach)]
    if (!a?.haupt || !b?.haupt) return melde(t('graph.ohneNotiz'))
    // Der Link gehört zum Projekt, wenn eines dabei ist. Dort sucht man ihn.
    const [hier, dort] = b.art === 'projekt' && a.art !== 'projekt' ? [b, a] : [a, b]
    const ok = await dokumente.aendere(hier.haupt, (t) => ergaenzeLink(t, `[[${dort.haupt}|${dort.name}]]: ${v.grund}`))
    melde(ok ? t('graph.eingetragen', { name: hier.name }) : t('graph.linkFehler'))
  }
  const verwirf = (v: Vorschlag): void => {
    merke(vorschlaege.map((x) => (paar(x) === paar(v) ? { ...x, verworfen: true } : x)))
    setGewaehlt('')
  }

  const thema = netz.themen.find((t) => ebene.pfad === t.id || ebene.pfad.startsWith(`${t.id}/`))
  const wahl = gewaehlt.includes('\n') ? null : knoten.get(gewaehlt)
  const kante = ebene.kanten.find((k) => paar(k) === gewaehlt)
  const vorschlag = offen.find((v) => paar(v) === gewaehlt)

  const bild: BildEigenschaften = {
    ebene,
    offen,
    jetzt,
    aktiv: zeigt || gewaehlt,
    waehle: (id) => setGewaehlt(id === gewaehlt ? '' : id),
    zeige: setZeigt,
    betrete: (k) => (k.hatTeile ? gehe(k.id) : k.haupt && oeffne(k.haupt, false))
  }

  return (
    <div className="graph" data-ansicht={ansicht}>
      <header className="graph-kopf">
        <nav aria-label={t('graph.ebene')} hidden={ansicht === 'gehirn'}>
          <button className="quelle" disabled={uebersicht} onClick={() => gehe('')}>
            {t('graph.alleThemen')}
          </button>
          {thema && (
            <>
              <Symbol name="rechts" groesse={14} />
              <button className="quelle" disabled={ebene.pfad === thema.id} onClick={() => gehe(thema.id)}>
                {thema.name}
              </button>
            </>
          )}
          {thema && ebene.pfad !== thema.id && (
            <>
              <Symbol name="rechts" groesse={14} />
              <button className="quelle" disabled>
                {ebene.name}
              </button>
            </>
          )}
        </nav>
        <div className="graph-wahl" role="group" aria-label={t('graph.ansicht')}>
          {(Object.keys(ansichten) as Ansicht[]).map((a) => (
            <button
              key={a}
              aria-pressed={ansicht === a}
              onClick={() => {
                setAnsicht(a)
                localStorage.setItem(ANSICHT, a)
              }}
            >
              {ansichten[a]}
            </button>
          ))}
        </div>
        {uebersicht && !leer && ansicht !== 'gehirn' && (
          <button className="nebenknopf" disabled={sucht} title={t('graph.wasClaudeSieht')} onClick={() => void frage()}>
            {sucht ? t('graph.claudeSucht') : t('graph.vorschlagen')}
          </button>
        )}
      </header>

      {leer ? (
        <div className="platzhalter">
          <p>{t('graph.leer')}</p>
          <p className="leise platzhalter-hilfe">{t('graph.leerHilfe')}</p>
        </div>
      ) : ansicht === 'gehirn' ? (
        <Suspense>
          <Gehirn texte={texte!} vault={vault} oeffne={oeffne} />
        </Suspense>
      ) : ansicht === 'raum' ? (
        <div className="graph-rahmen">
          <Suspense fallback={<div />}>
            <Themenraum key={ebene.pfad} {...bild} gewaehlt={gewaehlt} />
          </Suspense>
          <Legende ebene={ebene} offen={offen.length > 0} raum />
        </div>
      ) : (
        <Bild key={ebene.pfad} {...bild} />
      )}

      <aside className="graph-seite" aria-live="polite" hidden={leer || ansicht === 'gehirn'}>
        {uebersicht && !wahl && !kante && !vorschlag && <Fehlende fehlt={fehlt} />}
        {wahl ? (
          <Themenseite k={wahl} ebene={ebene} jetzt={jetzt} waehle={setGewaehlt} betrete={gehe} oeffne={oeffne} />
        ) : kante ? (
          <Kantenseite k={kante} knoten={knoten} oeffne={oeffne} />
        ) : vorschlag ? (
          <>
            <h2>
              {t('graph.und', { a: knoten.get(vorschlag.von)!.name, b: knoten.get(vorschlag.nach)!.name })}
            </h2>
            <p className="leise">{t('graph.vorschlag')}</p>
            <p>{vorschlag.grund}</p>
            <div className="schnellstart">
              <button className="knopf" onClick={() => void nimmAn(vorschlag)}>
                {t('graph.verlinken')}
              </button>
              <button className="nebenknopf" onClick={() => verwirf(vorschlag)}>
                {t('graph.verwerfen')}
              </button>
            </div>
          </>
        ) : (
          <Ueberblick ebene={ebene} offen={offen} knoten={knoten} waehle={setGewaehlt} />
        )}
      </aside>
    </div>
  )
}

interface BildEigenschaften {
  ebene: Ebene
  offen: Vorschlag[]
  jetzt: Date
  aktiv: string
  waehle: (id: string) => void
  zeige: (id: string) => void
  betrete: (k: Knoten) => void
}

function Bild({ ebene, offen, jetzt, aktiv, waehle, zeige, betrete }: BildEigenschaften) {
  const flaeche = useRef<HTMLDivElement>(null)
  const [groesse, setGroesse] = useState<[number, number] | null>(null)
  useEffect(() => {
    if (!flaeche.current) return
    const b = new ResizeObserver(([e]) => setGroesse([Math.round(e!.contentRect.width), Math.round(e!.contentRect.height)]))
    b.observe(flaeche.current)
    return () => b.disconnect()
  }, [])
  const [breite, hoehe] = groesse ?? [0, 0]
  const voll = istVoll(ebene)
  const spalten = useMemo(() => spaltenVon(ebene.knoten), [ebene])
  // Reicht die Höhe nicht, wird das Bild höher und lässt sich rollen.
  const { orte, hoehe: bildhoehe } = useMemo(
    () => (breite ? ordneAn(ebene, breite, hoehe) : { orte: new Map<string, Punkt>(), hoehe }),
    [ebene, breite, hoehe]
  )

  const linien = [
    ...ebene.kanten.map((k) => ({ ...k, stil: k.gruende.every((g) => g.art === 'erwaehnt') ? 'erwaehnt' : 'fest' })),
    ...offen.map((v) => ({ ...v, staerke: 3, stil: 'vorschlag' }))
  ]
  const nachbarn = new Set<string>()
  if (aktiv) {
    for (const l of linien) if (l.von === aktiv || l.nach === aktiv || paar(l) === aktiv) nachbarn.add(l.von).add(l.nach)
    if (!aktiv.includes('\n')) nachbarn.add(aktiv)
  }
  const staerkste = Math.max(1, ...ebene.kanten.map((k) => k.staerke))
  const alter = (k: Knoten): 'neu' | 'mittel' | 'alt' => {
    const tage = (jetzt.getTime() - k.geaendert) / 86_400_000
    return tage <= 3 ? 'neu' : tage <= 14 ? 'mittel' : 'alt'
  }

  return (
    <div className="graph-rahmen">
      <div className="graph-flaeche" ref={flaeche} onClick={(e) => e.target === e.currentTarget && aktiv && waehle(aktiv)}>
        <div className="graph-bild" style={{ height: bildhoehe }} data-aktiv={aktiv ? '' : undefined}>
          {spalten.map((s) => (
            <h3 key={s.gruppe} style={{ left: spalten.length > 1 ? orte.get(s.knoten[0]!.id)?.x : breite / 2 }}>
              {s.gruppe}
            </h3>
          ))}
          <svg width={breite} height={bildhoehe} aria-hidden="true">
            {linien.map((l) => {
              const a = orte.get(l.von)
              const b = orte.get(l.nach)
              if (!a || !b) return null
              const id = paar(l)
              const d = bogen(a, b, breite)
              return (
                <g
                  key={`${id}${l.stil}`}
                  className="graph-kante"
                  data-stil={l.stil}
                  data-an={aktiv ? (l.von === aktiv || l.nach === aktiv || id === aktiv ? 'ja' : 'nein') : undefined}
                  onClick={(e) => {
                    e.stopPropagation()
                    waehle(id)
                  }}
                >
                  <path d={d} strokeWidth={l.stil === 'vorschlag' ? 2 : l.stil === 'erwaehnt' ? 2 : 1.5 + 4.5 * (l.staerke / staerkste)} />
                  <path className="graph-griff" d={d} />
                </g>
              )
            })}
          </svg>
          {ebene.knoten.map((k) => {
            const p = orte.get(k.id)
            if (!p) return null
            return (
              <button
                key={k.id}
                className="graph-knoten"
                data-art={k.art}
                data-alter={alter(k)}
                data-aussen={k.aussen || undefined}
                data-klein={voll || undefined}
                data-name={p.name}
                data-an={aktiv ? (nachbarn.has(k.id) ? 'ja' : 'nein') : undefined}
                aria-pressed={aktiv === k.id}
                title={k.hatTeile ? t('graph.doppelklick', { name: k.name }) : k.name}
                style={{ left: p.x, top: p.y - p.r }}
                onClick={() => waehle(k.id)}
                onDoubleClick={() => betrete(k)}
                onPointerEnter={() => zeige(k.id)}
                onPointerLeave={() => zeige('')}
              >
                <span className="graph-punkt" style={{ width: 2 * p.r, height: 2 * p.r }}>
                  {k.notizen.length > 1 && p.r >= 15 && k.notizen.length}
                </span>
                <span className="graph-name">{k.name}</span>
              </button>
            )
          })}
        </div>
      </div>
      <Legende ebene={ebene} offen={offen.length > 0} />
    </div>
  )
}

/** Leicht gebogen. Innerhalb einer Spalte weicht die Linie zur Seite aus, statt andere Punkte zu kreuzen. */
function bogen(a: Punkt, b: Punkt, breite: number): string {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  if (Math.abs(dx) < 90) {
    // Zur Bildmitte hin, denn außen stehen die Namen.
    const weite = Math.min(150, 40 + Math.abs(dy) * 0.25)
    const seite = a.name === 'unten' && a.x > breite * 0.4 && a.x < breite * 0.6 ? a.x + weite : a.x < breite / 2 ? a.x + weite : a.x - weite
    return `M${a.x} ${a.y}C${seite} ${a.y + dy * 0.2} ${seite} ${b.y - dy * 0.2} ${b.x} ${b.y}`
  }
  return `M${a.x} ${a.y}C${a.x + dx * 0.45} ${a.y} ${b.x - dx * 0.45} ${b.y} ${b.x} ${b.y}`
}

function Legende({ ebene, offen, raum = false }: { ebene: Ebene; offen: boolean; raum?: boolean }) {
  const arten = [...new Set(ebene.knoten.map((k) => k.art))]
  // Im Dunkeln leuchten neue Kugeln, im Hellen haben sie die kräftigere Farbe.
  useAussehen()
  const dunkel = matchMedia('(prefers-color-scheme: dark)').matches
  return (
    <ul className="graph-legende">
      {arten.length > 1 &&
        arten.map((a) => (
          <li key={a}>
            <span className="graph-punkt" data-art={a} />
            {artnamen[a]}
          </li>
        ))}
      <li>
        <span className="graph-punkt" data-alter="neu" />
        {raum && dunkel ? t('graph.hell') : t('graph.kraeftig')}
      </li>
      <li>{t('graph.dickeLinie')}</li>
      {ebene.kanten.some((k) => k.gruende.every((g) => g.art === 'erwaehnt')) && <li>{raum ? t('graph.feinErwaehnt') : t('graph.gestricheltErwaehnt')}</li>}
      {offen && <li>{raum ? t('graph.blauVorschlag') : t('graph.gepunktetVorschlag')}</li>}
      {raum && <li>{t('graph.ziehen')}</li>}
    </ul>
  )
}

interface ThemenEigenschaften {
  k: Knoten
  ebene: Ebene
  jetzt: Date
  waehle: (id: string) => void
  betrete: (pfad: string) => void
  oeffne: Oeffne
}

function Themenseite({ k, ebene, jetzt, waehle, betrete, oeffne }: ThemenEigenschaften) {
  const name = new Map(ebene.knoten.map((x) => [x.id, x.name]))
  const kanten = ebene.kanten.filter((x) => x.von === k.id || x.nach === k.id)
  return (
    <>
      <h2>{k.name}</h2>
      <p className="leise">
        {[artnamen[k.art], k.notizen.length > 1 && t('graph.notizen', { n: k.notizen.length }), t('graph.zuletzt', { wann: vorTagen(new Date(k.geaendert), jetzt) })]
          .filter(Boolean)
          .join(', ')}
      </p>
      <div className="schnellstart">
        {k.hatTeile && (
          <button className="knopf" onClick={() => betrete(k.id)}>
            {t('graph.hineinschauen')}
          </button>
        )}
        {k.haupt && (
          <button className="nebenknopf" onClick={(e) => oeffne(k.haupt, e.metaKey)}>
            {t('heute.notizOeffnen')}
          </button>
        )}
      </div>
      <Abschnitt titel={t('graph.verbundenMit')}>
        {kanten.map((x) => (
          <Zeile key={paar(x)} text={name.get(x.von === k.id ? x.nach : x.von)!} zusatz={t('graph.stellen', { n: x.gruende.length })} klick={() => waehle(paar(x))} />
        ))}
        {!kanten.length && <p className="leise">{t('graph.mitNichts')}</p>}
      </Abschnitt>
    </>
  )
}

function Kantenseite({ k, knoten, oeffne }: { k: Kante; knoten: Map<string, Knoten>; oeffne: Oeffne }) {
  const [alle, setAlle] = useState(false)
  useEffect(() => setAlle(false), [k])
  const gruende = alle ? k.gruende : k.gruende.slice(0, 6)
  return (
    <>
      <h2>
        {t('graph.und', { a: knoten.get(k.von)!.name, b: knoten.get(k.nach)!.name })}
      </h2>
      <p className="leise">{t('graph.darum')}</p>
      <ul className="graph-gruende">
        {gruende.map((g, i) => (
          <li key={i}>
            <p>{g.zeile}</p>
            <p className="leise">
              {grundnamen[g.art]},{' '}
              <button className="quelle" title={t('heute.notizOeffnen')} onClick={(e) => oeffne(g.pfad, e.metaKey)}>
                {anzeigename(dateiname(g.pfad))}
              </button>
            </p>
          </li>
        ))}
      </ul>
      {gruende.length < k.gruende.length && (
        <button className="mehr" onClick={() => setAlle(true)}>
          {t('heute.weitere', { n: k.gruende.length - gruende.length })}
        </button>
      )}
    </>
  )
}

interface UeberblickEigenschaften {
  ebene: Ebene
  offen: Vorschlag[]
  knoten: Map<string, Knoten>
  waehle: (id: string) => void
}

/** Ohne Auswahl: was an diesem Bild auffällt */
function Ueberblick({ ebene, offen, knoten, waehle }: UeberblickEigenschaften) {
  const verbunden = new Set(ebene.kanten.flatMap((k) => [k.von, k.nach]))
  const allein = ebene.knoten.filter((k) => !verbunden.has(k.id))
  const zeile = (k: { von: string; nach: string }, zusatz: string): ReactNode => (
    <Zeile key={paar(k)} text={t('graph.und', { a: knoten.get(k.von)!.name, b: knoten.get(k.nach)!.name })} zusatz={zusatz} klick={() => waehle(paar(k))} />
  )
  return (
    <>
      <h2>{ebene.name}</h2>
      <p className="leise">{t('graph.klick')}</p>
      {offen.length > 0 && <Abschnitt titel={t('graph.vorschlaege')}>{offen.map((v) => zeile(v, v.grund))}</Abschnitt>}
      {ebene.kanten.length > 0 && (
        <Abschnitt titel={t('graph.engsten')}>
          {ebene.kanten.slice(0, 5).map((k) => zeile(k, t('graph.stellen', { n: k.gruende.length })))}
        </Abschnitt>
      )}
      {allein.length > 0 && (
        <Abschnitt titel={t('graph.allein')}>
          {allein.slice(0, 8).map((k) => (
            <Zeile key={k.id} text={k.name} zusatz={ebene.pfad ? '' : artnamen[k.art]} klick={() => waehle(k.id)} />
          ))}
          {allein.length > 8 && <p className="leise">{t('graph.undWeitere', { n: allein.length - 8 })}</p>}
        </Abschnitt>
      )}
      {ebene.weggelassen > 0 && <p className="leise">{t('graph.ausgeblendet', { n: ebene.weggelassen })}</p>}
    </>
  )
}

function Abschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section>
      <h3>{titel}</h3>
      {children}
    </section>
  )
}

function Zeile({ text, zusatz, klick }: { text: string; zusatz: string; klick: () => void }) {
  return (
    <button className="graph-zeile" onClick={klick}>
      <span>{text}</span>
      {zusatz && <span className="leise">{zusatz}</span>}
    </button>
  )
}
