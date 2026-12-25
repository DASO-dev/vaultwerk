import { defaultKeymap, history, historyField, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { Annotation, Compartment, EditorState, Transaction, type Extension } from '@codemirror/state'
import { EditorView, keymap, placeholder, type Command } from '@codemirror/view'
import { useEffect, useRef, type RefObject } from 'react'
import { istErledigtesZeichen, ueberschriftAus } from '../../../shared/aufgaben'
import { kleinsteAenderung, type Aenderung } from '../../../shared/markdown'
import { normal } from '../../../shared/pfad'
import { oeffneAdresse } from '../zustand/links'
import { darstellung, klappe, kopfEndeVon } from './darstellung'
import { notizKontext, notizpfad, type NotizKontext } from './kontext'
import { oeffneSuche, suchfeld, zeigeFunde } from './suchfeld'
import { vorschlaege } from './vorschlaege'
import { t } from '../../../shared/sprache'

let gleichSchreiben = false
/** Die nächste geöffnete Notiz bekommt den Cursor, zum Beispiel nach dem Anlegen. */
export const schreibeGleich = (): void => void (gleichSchreiben = true)

/** Rückgängig soll auch gehen, wenn man zwischendurch in einer anderen Notiz war. */
const verlaeufe = new Map<string, { doc: string; json: unknown }>()
function merkeVerlauf(pfad: string, state: EditorState): void {
  verlaeufe.delete(pfad)
  verlaeufe.set(pfad, { doc: state.sliceDoc(), json: state.toJSON({ verlauf: historyField }) })
  if (verlaeufe.size > 20) verlaeufe.delete(verlaeufe.keys().next().value!)
}

export interface EditorGriff {
  text: () => string
  /** Änderung aus den Eigenschaften-Feldern. Lässt sich mit Cmd + Z zurücknehmen. */
  aendere: (aenderung: Aenderung) => void
}

interface Eigenschaften {
  pfad: string
  text: string
  schreibbar: boolean
  abschnitt: string
  /** Ändert sich, wenn derselbe Abschnitt noch einmal gemeint ist */
  sprung?: number | undefined
  /** Gesuchte Wörter, wenn die Notiz aus der Suche kommt */
  suche?: string | undefined
  /** Mit Suchfeld bei Cmd + F, auch ohne Cursor in der Notiz */
  allein?: boolean
  kontext: NotizKontext
  griff: RefObject<EditorGriff | null>
  beiAenderung: (text: string) => void
  beiLink: (inhalt: string, neuerTab: boolean) => void
}

/** Darf das ausgeblendete Frontmatter ändern */
const darfKopf = Annotation.define<boolean>()
const vonAussen = Annotation.define<boolean>()

const aufgabeMuster = /^(\s*(?:>\s?)*\s*(?:[-*+]|\d+[.)])\s+\[)([ xX/-])(?=\])/

function schalteAufgabe(view: EditorView, pos: number): boolean {
  const zeile = view.state.doc.lineAt(pos)
  const treffer = aufgabeMuster.exec(zeile.text)
  if (!treffer || view.state.readOnly) return false
  const from = zeile.from + treffer[1]!.length
  view.dispatch({ changes: { from, to: from + 1, insert: istErledigtesZeichen(treffer[2]!) ? ' ' : 'x' }, userEvent: 'input' })
  return true
}
const schalteAmCursor: Command = (view) => schalteAufgabe(view, view.state.selection.main.head)

const linkVon = (e: Event): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>('[data-ziel], [data-url]') : null

export function Ansicht({ pfad, text, schreibbar, abschnitt, sprung, suche, allein = false, kontext, griff, beiAenderung, beiLink }: Eigenschaften) {
  const halter = useRef<HTMLDivElement>(null)
  const ansicht = useRef<EditorView | null>(null)
  const fach = useRef(new Compartment())
  const start = useRef({ text, kontext, schreibbar })
  const rueckrufe = useRef({ beiAenderung, beiLink })
  rueckrufe.current = { beiAenderung, beiLink }

  useEffect(() => {
    const alt = verlaeufe.get(pfad)
    const gilt = alt?.doc === start.current.text ? alt : null
    const view = new EditorView({
      parent: halter.current!,
      state: ((extensions: Extension): EditorState => (gilt ? EditorState.fromJSON(gilt.json, { extensions }, { verlauf: historyField }) : EditorState.create({ doc: start.current.text, extensions })))([
          EditorState.readOnly.of(!start.current.schreibbar),
          EditorView.editable.of(start.current.schreibbar),
          EditorView.contentAttributes.of({ 'aria-label': t('notizansicht.notiz'), autocorrect: 'off', autocapitalize: 'off' }),
          EditorView.lineWrapping,
          EditorState.allowMultipleSelections.of(true),
          // Das ausgeblendete Frontmatter übersteht auch "Alles auswählen" und Löschen.
          EditorState.changeFilter.of((tr) => {
            const ende = tr.annotation(darfKopf) || tr.annotation(vonAussen) ? 0 : kopfEndeVon(tr.startState.sliceDoc())
            return ende ? [0, ende] : true
          }),
          history(),
          markdown({ base: markdownLanguage }),
          keymap.of([{ key: 'Mod-Enter', run: schalteAmCursor }, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          placeholder(t('notizansicht.schreiben')),
          vorschlaege,
          suchfeld,
          notizpfad.of(pfad),
          fach.current.of(notizKontext.of(start.current.kontext)),
          darstellung,
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((t) => t.annotation(vonAussen))) {
              rueckrufe.current.beiAenderung(u.state.sliceDoc())
            }
          }),
          EditorView.domEventHandlers({
            mousedown: (e, v) => {
              if (e.button !== 0) return false
              const klappt = e.target instanceof Element && e.target.closest('.nl-klappe')
              if (klappt) {
                e.preventDefault()
                v.dispatch({ effects: klappe.of(v.state.doc.lineAt(v.posAtDOM(klappt)).from) })
                return true
              }
              if (e.target instanceof Element && e.target.closest('.nl-aufgabe')) {
                e.preventDefault()
                return schalteAufgabe(v, v.posAtDOM(e.target))
              }
              // Ein Klick auf einen Link öffnet ihn, statt den Cursor zu setzen.
              if (!linkVon(e)) return false
              e.preventDefault()
              return true
            },
            click: (e) => {
              const link = linkVon(e)
              if (!link) return false
              const { ziel, url } = link.dataset
              if (ziel !== undefined) rueckrufe.current.beiLink(ziel, e.metaKey)
              else if (url) oeffneAdresse(url, pfad, start.current.kontext.aufloesen, rueckrufe.current.beiLink, e.metaKey)
              return true
            }
          })
      ])
    })
    // Der Cursor beginnt hinter dem ausgeblendeten Frontmatter.
    view.dispatch({ selection: { anchor: kopfEndeVon(view.state.sliceDoc()) } })
    ansicht.current = view
    if (gleichSchreiben && start.current.schreibbar) {
      gleichSchreiben = false
      view.dispatch({ selection: { anchor: view.state.doc.length } })
      view.focus()
    }
    griff.current = {
      text: () => view.state.sliceDoc(),
      aendere: (changes) => view.dispatch({ changes, annotations: darfKopf.of(true), userEvent: 'input' })
    }
    return () => {
      merkeVerlauf(pfad, view.state)
      ansicht.current = null
      griff.current = null
      view.destroy()
    }
  }, [griff, pfad])

  // Änderungen von außen: nur den geänderten Teil austauschen, Cursor und Scrollposition bleiben.
  useEffect(() => {
    const view = ansicht.current
    const aenderung = view && kleinsteAenderung(view.state.sliceDoc(), text)
    if (!view || !aenderung) return
    view.dispatch({ changes: aenderung, annotations: [vonAussen.of(true), Transaction.addToHistory.of(false)] })
  }, [text])

  useEffect(() => {
    if (start.current.kontext === kontext) return
    start.current.kontext = kontext
    ansicht.current?.dispatch({ effects: fach.current.reconfigure(notizKontext.of(kontext)) })
  }, [kontext])

  useEffect(() => {
    const view = ansicht.current
    if (!view || !abschnitt || suche) return
    const gesucht = normal(abschnitt.split('#').at(-1)!.trim())
    // [[Notiz#^kennung]] meint den Absatz, an dessen Ende ^kennung steht.
    const kennung = /^\^[\w-]+$/.test(gesucht) ? gesucht : ''
    for (let nr = 1; nr <= view.state.doc.lines; nr++) {
      const zeile = view.state.doc.line(nr)
      const titel = ueberschriftAus(zeile.text)?.titel
      if (kennung ? normal(zeile.text).trimEnd().endsWith(kennung) : titel !== undefined && normal(titel) === gesucht) {
        view.dispatch({ effects: EditorView.scrollIntoView(zeile.from, { y: 'start', yMargin: 24 }) })
        return
      }
    }
  }, [abschnitt, sprung, suche])

  useEffect(() => {
    const view = ansicht.current
    if (!view || !suche) return
    const gesucht = normal(abschnitt)
    let ab = 0
    for (let nr = 1; abschnitt && nr <= view.state.doc.lines && !ab; nr++) {
      const zeile = view.state.doc.line(nr)
      const titel = ueberschriftAus(zeile.text)?.titel
      if (titel !== undefined && normal(titel) === gesucht) ab = zeile.from
    }
    zeigeFunde(view, suche, ab)
  }, [suche, abschnitt, sprung])

  useEffect(() => {
    if (!allein) return
    const taste = (e: KeyboardEvent): void => {
      if (e.key !== 'f' || !e.metaKey || e.shiftKey || e.altKey || e.ctrlKey || e.defaultPrevented || document.querySelector('dialog[open]')) return
      e.preventDefault()
      if (ansicht.current) oeffneSuche(ansicht.current)
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [allein])

  return <div ref={halter} className="ansicht" />
}
