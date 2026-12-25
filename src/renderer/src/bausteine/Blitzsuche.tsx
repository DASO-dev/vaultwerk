import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { anzeigename, dateiart, ordnerVon } from '../../../shared/pfad'
import { bereiteVor, aehnlicheSuche, hebeHervor, sucheAlle, suchworte, type Suchnotiz, type Treffer } from '../../../shared/suche'
import type { Ort } from '../zustand/tabs'
import { useTexte } from '../zustand/texte'
import type { Vault } from '../zustand/vault'
import { Symbol } from './Symbol'
import { t } from '../../../shared/sprache'

const ZULETZT = 'zuletzt'
/** So viele Treffer stehen zuerst da. */
const SEITE = 30

/** Zuletzt geöffnete Dateien, neueste zuerst */
export function merkeGeoeffnet(pfad: string): void {
  localStorage.setItem(ZULETZT, JSON.stringify([pfad, ...liesZuletzt().filter((p) => p !== pfad)].slice(0, 12)))
}

function liesZuletzt(): string[] {
  try {
    const wert: unknown = JSON.parse(localStorage.getItem(ZULETZT) ?? '[]')
    return Array.isArray(wert) ? wert.filter((p): p is string => typeof p === 'string') : []
  } catch {
    return []
  }
}

/** Schon vorbereitete Dateien. Neu vorbereitet wird nur, was sich geändert hat. */
const vorbereitet = new Map<string, { text: string | undefined; notiz: Suchnotiz }>()

const alleNotizen = (): boolean => true

interface Eigenschaften {
  vault: Vault
  oeffne: (ort: Ort, neuerTab: boolean) => void
  schliesse: () => void
}

export function Blitzsuche({ vault, oeffne, schliesse }: Eigenschaften) {
  const dialog = useRef<HTMLDialogElement>(null)
  const liste = useRef<HTMLUListElement>(null)
  const [eingabe, setEingabe] = useState('')
  const [nr, setNr] = useState(0)
  const gesucht = useDeferredValue(eingabe)
  const texte = useTexte(vault, alleNotizen)
  useEffect(() => dialog.current?.showModal(), [])

  const notizen = useMemo(
    () =>
      vault.eintraege
        .filter((e) => e.art !== 'ordner')
        .map((e) => {
          const text = texte?.get(e.pfad)
          const bekannt = vorbereitet.get(e.pfad)
          if (bekannt && bekannt.text === text && bekannt.notiz.geaendert === e.geaendert) return bekannt.notiz
          const notiz = bereiteVor(e, text)
          vorbereitet.set(e.pfad, { text, notiz })
          return notiz
        }),
    [vault.eintraege, texte]
  )
  const worte = useMemo(() => suchworte(gesucht), [gesucht])
  const [grenze, setGrenze] = useState(SEITE)
  useEffect(() => setGrenze(SEITE), [gesucht])
  const { alle, statt } = useMemo((): { alle: Treffer[]; statt: string } => {
    if (!worte.length) {
      const zuletzt = liesZuletzt().filter((p) => vault.nachPfad.has(p)).slice(0, 8)
      return { alle: zuletzt.map((pfad) => ({ pfad, name: anzeigename(pfad), zeile: '', abschnitt: '' })), statt: '' }
    }
    const genau = sucheAlle(notizen, gesucht)
    // Vielleicht nur vertippt. Erst wenn alles gelesen ist, steht fest, dass es das Wort nicht gibt.
    const aehnlich = !genau.length && texte ? aehnlicheSuche(notizen, gesucht) : ''
    return aehnlich ? { alle: sucheAlle(notizen, aehnlich), statt: aehnlich } : { alle: genau, statt: '' }
  }, [notizen, gesucht, worte, vault.nachPfad, texte])
  const treffer = useMemo(() => alle.slice(0, grenze), [alle, grenze])
  const markierte = useMemo(() => (statt ? suchworte(statt) : worte), [statt, worte])
  const aktiv = Math.min(nr, treffer.length - 1)

  useEffect(() => {
    liste.current?.children[aktiv]?.scrollIntoView({ block: 'nearest' })
  }, [aktiv])

  const nimm = (t: Treffer | undefined, neuerTab: boolean): void => {
    if (!t) return
    // Stand der Treffer im Text, ist die Stelle in der Notiz gleich markiert.
    oeffne({ pfad: t.pfad, abschnitt: t.abschnitt, ...(t.zeile && worte.length ? { suche: statt || gesucht.trim() } : {}) }, neuerTab)
    schliesse()
  }
  const beiTaste = (e: KeyboardEvent): void => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const schritt = e.key === 'ArrowDown' ? 1 : -1
      setNr(treffer.length ? (aktiv + schritt + treffer.length) % treffer.length : 0)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      nimm(treffer[aktiv], e.metaKey)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="blitzsuche"
      aria-label={t('leiste.suche')}
      onClose={schliesse}
      onClick={(e) => e.target === dialog.current && schliesse()}
    >
      <div className="suchzeile">
        <Symbol name="suche" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="suchtreffer"
          aria-activedescendant={treffer.length ? `treffer-${aktiv}` : undefined}
          aria-label={t('suche.platzhalter')}
          placeholder={t('suche.platzhalter')}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={eingabe}
          onChange={(e) => {
            setEingabe(e.target.value)
            setNr(0)
          }}
          onKeyDown={beiTaste}
        />
      </div>
      {!worte.length && treffer.length > 0 && <p className="leise suchkopf">{t('suche.zuletzt')}</p>}
      {statt && <p className="leise suchkopf">{t('suche.statt', { eingabe: gesucht.trim(), statt })}</p>}
      <ul id="suchtreffer" role="listbox" ref={liste}>
        {treffer.map((x, i) => {
          const art = dateiart(x.pfad)
          return (
            <li
              key={x.pfad}
              id={`treffer-${i}`}
              role="option"
              aria-selected={i === aktiv}
              onMouseMove={() => i !== aktiv && setNr(i)}
              onClick={(e) => nimm(x, e.metaKey)}
            >
              <Symbol name={art === 'notiz' ? 'notizen' : art === 'pdf' || art === 'bild' ? art : 'datei'} />
              <span>
                <strong>
                  <Hervorgehoben text={x.name} worte={markierte} />
                </strong>
                <span className="leise">
                  {x.zeile ? <Hervorgehoben text={x.zeile} worte={markierte} /> : ordnerVon(x.pfad) || t('allgemein.hauptordner')}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
      {worte.length > 0 && !treffer.length && <p className="leise suchkopf">{texte ? t('allgemein.nichtsGefunden') : t('suche.liest')}</p>}
      {alle.length > treffer.length && (
        <p className="leise suchkopf">
          {t('suche.vonTreffern', { zeigt: treffer.length, n: alle.length })}{' '}
          <button className="mehr" onClick={() => setGrenze(grenze + 100)}>
            {t('suche.mehr')}
          </button>
        </p>
      )}
      <p className="leise suchfuss">{t('suche.tasten')}</p>
    </dialog>
  )
}

function Hervorgehoben({ text, worte }: { text: string; worte: string[] }) {
  return hebeHervor(text, worte).map((s, i) => (s.treffer ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>))
}
