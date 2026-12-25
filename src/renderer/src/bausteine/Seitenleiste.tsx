import { useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { Reiter } from '../../../shared/schnittstelle'
import {
  eintragName,
  eintragSymbol,
  istReiter,
  mitVersteckten,
  nurSichtbare,
  neueLagen,
  reiterFolge,
  ruecke,
  verschiebe,
  zielBei,
  type Kasten,
  type Leisteneintrag,
  type Ordnung,
  type Zone
} from '../../../shared/seitenleiste'
import { t } from '../../../shared/sprache'
import { setzeOrdnung, useOrdnung } from '../zustand/ordnung'
import { useLayout } from '../zustand/theme'
import { alsSymbol, Menuesymbol } from './Symbol'
import { Vaultwahl } from './Vaultwahl'

/** Abstand zwischen zwei Einträgen, wie im CSS */
const ABSTAND = 2

interface Eigenschaften {
  reiter: Reiter
  sichtbar: readonly Reiter[]
  melde: (hinweis: string) => void
  waehle: (reiter: Reiter) => void
  suche: () => void
  einstellungen: () => void
  children?: ReactNode
}

interface Zug {
  id: Leisteneintrag
  zeiger: number
  start: number
  kaesten: Kasten[]
  /** Erst nach ein paar Punkten ist es ein Ziehen und kein Klick. */
  laeuft: boolean
  neu: Ordnung
}

export function Seitenleiste({ reiter, sichtbar, melde, waehle, suche, einstellungen, children }: Eigenschaften) {
  const ganze = useOrdnung()
  // Gezogen und gezeichnet wird nur, was zu sehen ist.
  const ordnung = useMemo(() => nurSichtbare(ganze, sichtbar), [ganze, sichtbar])
  const knoepfe = useRef(new Map<Leisteneintrag, HTMLButtonElement>())
  const zug = useRef<Zug | null>(null)
  const geradeGezogen = useRef(false)
  /** Der losgelassene Eintrag gleitet noch, die neue Reihenfolge gilt erst danach. */
  const landet = useRef(false)
  const folge = reiterFolge(ordnung)
  const { menu } = useLayout()
  const quer = menu === 'top' || menu === 'dock'
  // Cmd + 1, 2, 3 im Menü folgen der Reihenfolge in der Leiste.
  useEffect(() => void window.dashboard.meldeReihenfolge(reiterFolge(ordnung).map((id) => ({ id, name: eintragName(id) }))), [ordnung])

  // Nach dem Umsortieren stehen die Einträge schon richtig, die Verschiebung vom Ziehen fällt weg.
  useLayoutEffect(() => {
    for (const k of knoepfe.current.values()) {
      k.style.transition = 'none'
      k.style.transform = ''
      delete k.dataset['gezogen']
    }
    // Erst nach dem Zeichnen wieder weich
    const uhr = requestAnimationFrame(() => {
      for (const k of knoepfe.current.values()) k.style.transition = ''
    })
    return () => cancelAnimationFrame(uhr)
  }, [ordnung])

  /** Nur wenn wirklich etwas fehlt, darf die Liste rollen. Sonst würde beim Ziehen am Rand abgeschnitten. */
  const reiterliste = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = reiterliste.current
    if (!el) return
    const miss = (): void => void el.toggleAttribute('data-voll', el.scrollHeight > el.clientHeight + 1)
    const beobachter = new ResizeObserver(miss)
    beobachter.observe(el)
    miss()
    return () => beobachter.disconnect()
  }, [ordnung, menu])
  useEffect(() => void reiterliste.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }), [reiter])

  const runter = (e: PointerEvent, id: Leisteneintrag): void => {
    // Ein Druck, der nie zum Ziehen wurde, zählt nicht mehr.
    // Oben und im Dock stehen die Einträge nebeneinander. Gezogen wird nur untereinander, sonst geht es mit den Pfeiltasten.
    if (quer || e.button !== 0 || zug.current?.laeuft) return
    geradeGezogen.current = false
    // Ein zweites Ziehen in diesem Moment würde mit der alten Reihenfolge rechnen.
    if (landet.current) return
    const kaesten = (['oben', 'unten'] as Zone[]).flatMap((zone) =>
      ordnung[zone].map((eintrag): Kasten => {
        const r = knoepfe.current.get(eintrag)!.getBoundingClientRect()
        return { id: eintrag, zone, y: r.top, h: r.height }
      })
    )
    zug.current = { id, zeiger: e.pointerId, start: e.clientY, kaesten, laeuft: false, neu: ordnung }
  }

  const bewegt = (e: PointerEvent): void => {
    const z = zug.current
    if (!z || e.pointerId !== z.zeiger) return
    // Losgelassen wurde außerhalb, davon erfährt der Knopf nichts. Ohne gedrückte Taste wird nicht gezogen.
    if (!(e.buttons & 1)) return hoch(e, true)
    const weg = e.clientY - z.start
    const knopf = knoepfe.current.get(z.id)!
    if (!z.laeuft) {
      if (Math.abs(weg) < 5) return
      z.laeuft = true
      knopf.setPointerCapture(e.pointerId)
      knopf.dataset['gezogen'] = ''
    }
    const eigener = z.kaesten.find((k) => k.id === z.id)!
    // Der gezogene Eintrag klebt am Zeiger, die anderen machen Platz.
    knopf.style.transform = `translateY(${weg}px)`
    const ziel = zielBei(z.kaesten, z.id, eigener.y + eigener.h / 2 + weg)
    z.neu = verschiebe(ordnung, z.id, ziel.zone, ziel.stelle)
    const lagen = neueLagen(z.kaesten, z.neu, ABSTAND)
    for (const k of z.kaesten) {
      if (k.id !== z.id) knoepfe.current.get(k.id)!.style.transform = `translateY(${lagen.get(k.id)! - k.y}px)`
    }
  }

  const hoch = (e: PointerEvent, abgebrochen = false): void => {
    const z = zug.current
    if (!z || e.pointerId !== z.zeiger) return
    zug.current = null
    if (!z.laeuft) return
    // Nach einem Abbruch folgt kein Klick, den man schlucken müsste.
    geradeGezogen.current = !abgebrochen
    const knopf = knoepfe.current.get(z.id)!
    const neu = abgebrochen ? ordnung : z.neu
    const eigener = z.kaesten.find((k) => k.id === z.id)!
    // Das letzte Stück gleitet an seinen Platz, dann gilt die neue Reihenfolge.
    delete knopf.dataset['gezogen']
    knopf.style.transform = `translateY(${neueLagen(z.kaesten, neu, ABSTAND).get(z.id)! - eigener.y}px)`
    landet.current = true
    setTimeout(() => {
      landet.current = false
      setzeOrdnung(mitVersteckten(ganze, neu))
    }, 170)
  }

  const taste = (e: KeyboardEvent, id: Leisteneintrag): void => {
    const zurueck = e.key === (quer ? 'ArrowLeft' : 'ArrowUp')
    if (!e.altKey || (!zurueck && e.key !== (quer ? 'ArrowRight' : 'ArrowDown'))) return
    e.preventDefault()
    if (zug.current || landet.current) return
    setzeOrdnung(mitVersteckten(ganze, ruecke(ordnung, id, zurueck ? -1 : 1)))
    // Zwischen den Blöcken entsteht der Knopf neu, der Fokus soll mitgehen.
    requestAnimationFrame(() => knoepfe.current.get(id)?.focus())
  }

  const zeichne = (id: Leisteneintrag) => {
    const nr = istReiter(id) ? folge.indexOf(id) + 1 : 0
    return (
      <button
        key={id}
        ref={(k) => {
          if (k) knoepfe.current.set(id, k)
          return () => {
            // Wechselt ein Eintrag den Block, steht hier schon der neue Knopf.
            if (knoepfe.current.get(id) === k) knoepfe.current.delete(id)
          }
        }}
        // Die Ordner liegen nur im Hintergrund, deshalb klein und grau.
        className={id === 'notizen' ? 'reiter hintergrund' : 'reiter'}
        aria-current={id === reiter ? 'page' : undefined}
        aria-description={t(quer ? 'leiste.pfeile' : 'leiste.ziehen')}
        title={menu === 'top' ? eintragName(id) : undefined}
        onPointerDown={(e) => runter(e, id)}
        onPointerMove={bewegt}
        onPointerUp={hoch}
        onPointerCancel={(e) => hoch(e, true)}
        onKeyDown={(e) => taste(e, id)}
        onClick={() => {
          // Der Klick am Ende eines Ziehens soll nichts öffnen.
          if (geradeGezogen.current) return void (geradeGezogen.current = false)
          if (istReiter(id)) waehle(id)
          else if (id === 'suche') suche()
          else einstellungen()
        }}
      >
        <Menuesymbol name={alsSymbol(eintragSymbol(id))} text={eintragName(id)} />
        <span>{eintragName(id)}</span>
        <kbd>{id === 'suche' ? '⌘K' : id === 'einstellungen' ? '⌘,' : nr <= 9 ? `⌘${nr}` : ''}</kbd>
      </button>
    )
  }

  return (
    <aside className="leiste">
      <Vaultwahl melde={melde} />
      <nav ref={reiterliste} aria-label={t('leiste.reiter')}>
        {ordnung.oben.map(zeichne)}
      </nav>
      <div className="leiste-unten">
        {ordnung.unten.map(zeichne)}
        {children}
      </div>
    </aside>
  )
}
