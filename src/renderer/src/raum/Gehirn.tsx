import { nichtDabei } from '../../../shared/graph'
import { Fehlende } from '../bausteine/Fehlende'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Vektor } from '../../../shared/gehirn'
import { baueHirn, verlauf, type Hirn } from '../../../shared/hirn'
import type { Oeffne } from '../bausteine/Quelle'
import { Symbol } from '../bausteine/Symbol'
import { useDump } from '../zustand/dump'
import type { Vault } from '../zustand/vault'
import { wenigBewegung } from './buehne'
import { Hirnszene, TOENE, VERLAUF, type Schild } from './hirnszene'
import { datumsformat, t } from '../../../shared/sprache'

interface Eigenschaften {
  texte: ReadonlyMap<string, string>
  vault: Vault
  oeffne: Oeffne
}

type Zustand =
  | { art: 'frei' }
  | { art: 'zelle'; nr: number }
  | { art: 'thema'; nr: number }
  | { art: 'gedanke'; nr: number }
  | { art: 'verlauf' }

const tagName = datumsformat({ day: '2-digit', month: '2-digit', year: 'numeric' })
/** So breit ist die Karte rechts samt Rand. */
const KARTE = 316

/** Themenname außen an der Rinde. Große Themen mit Mitte im Inneren stehen oben. */
function aussen([x, y, z]: Vektor): Vektor {
  if (Math.hypot(x, y, z) < 0.22) return [0, 0.74, 0]
  const l = Math.hypot(x / 0.82, y / 0.66, z / 1.04)
  return [x / l, y / l, z / l]
}

/** Kontext und Tagesnotizen sind fast überall verlinkt und deshalb am wenigsten interessant. */
const alltagZuletzt = (hirn: Hirn, nummern: number[]): number[] =>
  [...nummern].sort((a, b) => Number(hirn.zellen[a]!.art === 'alltag') - Number(hirn.zellen[b]!.art === 'alltag'))

function schilderFuer(hirn: Hirn, zustand: Zustand, gezeigt: number | null): Schild[] {
  const zelle = (nr: number, wichtig: boolean): Schild => {
    const z = hirn.zellen[nr]!
    return { text: z.name, ort: z.ort, art: z.art, wichtig }
  }
  const liste: Schild[] = []
  if (gezeigt !== null) liste.push(zelle(gezeigt, true))
  if (zustand.art === 'zelle') {
    if (zustand.nr !== gezeigt) liste.push(zelle(zustand.nr, true))
    const nachbarn = hirn.anschluss[zustand.nr]!.map((b) => hirn.bahnen[b]!).map((b) => (b.von === zustand.nr ? b.nach : b.von))
    for (const n of alltagZuletzt(hirn, [...new Set(nachbarn)]).slice(0, 10)) if (n !== gezeigt) liste.push(zelle(n, false))
  } else if (zustand.art === 'frei') {
    for (const t of hirn.themen) liste.push({ text: t.name, ort: aussen(t.mitte), art: t.art, wichtig: false })
  } else if (zustand.art === 'thema') {
    for (const n of hirn.themen[zustand.nr]!.zellen.slice(0, 14)) if (n !== gezeigt) liste.push(zelle(n, false))
  }
  return liste
}

/** Gehirn aus den eigenen Notizen. Ein Klick lässt das Signal über die echten Links laufen. */
export function Gehirn({ texte, vault, oeffne }: Eigenschaften) {
  const { kontext, nachPfad } = vault
  const hirn = useMemo(
    () => baueHirn(texte, (p) => nachPfad.get(p)?.geaendert ?? 0, kontext.aufloesen),
    [texte, nachPfad, kontext]
  )
  const fehlt = useMemo(() => {
    const da = new Set(hirn.zellen.map((z) => z.pfad))
    return nichtDabei(texte.keys(), (p) => da.has(p))
  }, [hirn, texte])
  const folge = useMemo(() => verlauf(hirn), [hirn])
  const halter = useRef<HTMLDivElement>(null)
  const szene = useRef<Hirnszene | null>(null)
  const [zustand, setZustand] = useState<Zustand>({ art: 'frei' })
  const [gezeigt, setGezeigt] = useState<number | null>(null)
  const [spielt, setSpielt] = useState(false)
  const [stand, setStand] = useState(1)
  const [voll, setVoll] = useState(false)
  const nachrichten = useDump()

  // Was zuletzt über den Brain Dump hereinkam, das Neueste zuerst
  const gedanken = useMemo(() => {
    const nummer = new Map(hirn.zellen.map((z, i) => [z.pfad, i]))
    return nachrichten
      .flatMap((n) => n.ablage)
      .filter((a) => a.stand === 'drin' && nummer.has(a.pfad))
      .slice(-6)
      .reverse()
      .map((a) => ({ text: a.text, nr: nummer.get(a.pfad)! }))
  }, [nachrichten, hirn])

  useEffect(() => {
    const s = new Hirnszene(halter.current!, hirn, {
      zeige: setGezeigt,
      klick: (nr) => {
        setSpielt(false)
        setZustand(nr === null ? { art: 'frei' } : { art: 'zelle', nr })
      },
      angekommen: (nr) => setZustand({ art: 'zelle', nr })
    })
    szene.current = s
    setGezeigt(null)
    setZustand({ art: 'frei' })
    return () => {
      szene.current = null
      s.beende()
    }
  }, [hirn])

  useEffect(() => {
    const s = szene.current
    if (!s) return
    if (zustand.art === 'zelle') s.waehle(zustand.nr)
    else if (zustand.art === 'thema') s.hebeHervor(new Set(hirn.themen[zustand.nr]!.zellen))
    else if (zustand.art === 'gedanke') s.schicke(zustand.nr)
    else if (zustand.art === 'verlauf') s.zeigeVerlauf(folge.rang)
    else s.lasseFrei()
  }, [zustand, hirn, folge])

  useEffect(() => szene.current?.setzeSchilder(schilderFuer(hirn, zustand, gezeigt)), [hirn, zustand, gezeigt])

  useEffect(() => {
    if (zustand.art === 'verlauf') szene.current?.stelleUhr(stand)
  }, [stand, zustand])

  useEffect(() => {
    if (!spielt) return
    let zuletzt = performance.now()
    let rahmen = requestAnimationFrame(function schritt(jetzt) {
      const dt = (jetzt - zuletzt) / 1000
      zuletzt = jetzt
      setStand((s) => Math.min(1, s + dt / VERLAUF))
      rahmen = requestAnimationFrame(schritt)
    })
    return () => cancelAnimationFrame(rahmen)
  }, [spielt])
  useEffect(() => {
    if (stand >= 1) setSpielt(false)
  }, [stand])

  useEffect(() => {
    const neu = (): void => setVoll(document.fullscreenElement === halter.current)
    document.addEventListener('fullscreenchange', neu)
    return () => document.removeEventListener('fullscreenchange', neu)
  }, [])

  // Im Vollbild stört die Karte, bis jemand etwas anklickt.
  const karte = !voll || zustand.art !== 'frei'
  useEffect(() => {
    if (szene.current) szene.current.versatz = karte ? KARTE / 2 : 0
  }, [karte, hirn])

  const spiele = (): void => {
    if (spielt) return setSpielt(false)
    if (zustand.art !== 'verlauf') setZustand({ art: 'verlauf' })
    // Bei „Bewegung reduzieren“ bleibt der Regler zum Schieben.
    if (wenigBewegung()) return
    if (stand >= 1) setStand(0)
    setSpielt(true)
  }
  const schiebe = (wert: number): void => {
    setSpielt(false)
    if (zustand.art !== 'verlauf') setZustand({ art: 'verlauf' })
    setStand(wert)
  }
  const erreicht = folge.zeiten.length ? Math.floor(stand * (folge.zeiten.length - 1) + 1e-6) : 0

  return (
    <div className="gehirn" ref={halter}>
      {karte && (
        <aside className="hirn-karte" data-fest>
          {zustand.art === 'zelle' ? (
            <Zellkarte
              hirn={hirn}
              nr={zustand.nr}
              waehle={(nr) => setZustand({ art: 'zelle', nr })}
              zurueck={() => setZustand({ art: 'frei' })}
              oeffne={oeffne}
            />
          ) : (
            <>
              <h2>
                {t('graph.notizen', { n: hirn.zellen.length })}, {t('gehirn.verbindungen', { n: hirn.bahnen.length })}
              </h2>
              <p className="matt">{t('gehirn.text')}</p>
              <Fehlende fehlt={fehlt} />
              {gedanken.length > 0 && (
                <section>
                  <h3>{t('gehirn.einsortiert')}</h3>
                  {gedanken.map((g, i) => (
                    <button key={i} className="hirn-zeile" onClick={() => setZustand({ art: 'gedanke', nr: g.nr })}>
                      <span>{g.text}</span>
                      <span className="matt">{t('gehirn.nach', { name: hirn.zellen[g.nr]!.name })}</span>
                    </button>
                  ))}
                </section>
              )}
              <section>
                <h3>{t('gehirn.gegenden')}</h3>
                {hirn.themen.map((t, i) => {
                  const an = zustand.art === 'thema' && zustand.nr === i
                  return (
                    <button
                      key={`${t.art} ${t.name}`}
                      className="hirn-thema"
                      aria-pressed={an}
                      onClick={() =>
                        setZustand(an ? { art: 'frei' } : t.zellen.length === 1 ? { art: 'zelle', nr: t.zellen[0]! } : { art: 'thema', nr: i })
                      }
                    >
                      <span style={{ background: TOENE[t.art] }} />
                      {t.name}
                      <span className="matt">{t.zellen.length}</span>
                    </button>
                  )
                })}
              </section>
            </>
          )}
        </aside>
      )}

      <div className="hirn-leiste" data-fest>
        <button
          className="symbolknopf"
          aria-label={spielt ? t('allgemein.anhalten') : t('gehirn.abspielen')}
          title={spielt ? t('allgemein.anhalten') : t('gehirn.abspielen')}
          onClick={spiele}
        >
          <Symbol name={spielt ? 'pause' : 'spiel'} />
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.002}
          aria-label={t('projekte.verlauf')}
          value={zustand.art === 'verlauf' ? stand : 1}
          onChange={(e) => schiebe(Number(e.target.value))}
        />
        <span className="matt">
          {zustand.art === 'verlauf' && folge.zeiten.length > 0
            ? `${tagName.format(folge.zeiten[erreicht]!)}, ${t('projekte.von', { fertig: erreicht + 1, alle: hirn.zellen.length })}`
            : t('gehirn.zuletzt')}
        </span>
        <button
          className="symbolknopf gehirn-voll"
          aria-label={t('menue.vollbild')}
          title={t('gehirn.vollbild')}
          onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : halter.current?.requestFullscreen())}
        >
          <Symbol name="voll" />
        </button>
      </div>
    </div>
  )
}

interface ZellEigenschaften {
  hirn: Hirn
  nr: number
  waehle: (nr: number) => void
  zurueck: () => void
  oeffne: Oeffne
}

function Zellkarte({ hirn, nr, waehle, zurueck, oeffne }: ZellEigenschaften) {
  const z = hirn.zellen[nr]!
  const bahnen = hirn.anschluss[nr]!.map((b) => hirn.bahnen[b]!)
  const liste = (titel: string, klasse: string, roh: { nr: number; zeile: string }[]) => {
    const eintraege = alltagZuletzt(hirn, roh.map((e) => e.nr)).map((n) => roh.find((e) => e.nr === n)!)
    return eintraege.length > 0 && (
      <section>
        <h3>
          <span className={`hirn-richtung ${klasse}`} />
          {titel} ({eintraege.length})
        </h3>
        {eintraege.map((e) => (
          <button key={e.nr} className="hirn-zeile" onClick={() => waehle(e.nr)}>
            <span>{hirn.zellen[e.nr]!.name}</span>
            {e.zeile !== hirn.zellen[e.nr]!.name && <span className="matt">{e.zeile}</span>}
          </button>
        ))}
      </section>
    )
  }
  return (
    <>
      <button className="hirn-zurueck" onClick={zurueck}>
        <Symbol name="links" groesse={14} />
        {t('gehirn.allesZeigen')}
      </button>
      <h2>{z.name}</h2>
      <p className="matt">
        <span className="hirn-punkt" style={{ background: TOENE[z.art] }} />
        {z.thema}
      </p>
      <button className="knopf" onClick={(e) => oeffne(z.pfad, e.metaKey)}>
        {t('heute.notizOeffnen')}
      </button>
      {liste(t('gehirn.verweistAuf'), 'hinaus', bahnen.filter((b) => b.von === nr).map((b) => ({ nr: b.nach, zeile: b.zeile })))}
      {liste(t('gehirn.erwaehntIn'), 'herein', bahnen.filter((b) => b.nach === nr).map((b) => ({ nr: b.von, zeile: b.zeile })))}
      {!bahnen.length && <p className="matt">{t('gehirn.ohneLinks')}</p>}
    </>
  )
}
