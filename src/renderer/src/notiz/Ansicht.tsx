import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView, keymap, placeholder, type Command } from '@codemirror/view'
import { useEffect, useRef, type RefObject } from 'react'
import { istErledigtesZeichen } from '../../../shared/aufgaben'
import { kleinsteAenderung, type Aenderung } from '../../../shared/markdown'
import { normal } from '../../../shared/pfad'
import { darstellung, kopfEndeVon } from './darstellung'
import { notizKontext, type NotizKontext } from './kontext'
import { vorschlaege } from './vorschlaege'
import { t } from '../../../shared/sprache'

export interface EditorGriff {
  text: () => string
  /** Änderung aus den Eigenschaften-Feldern. Lässt sich mit Cmd + Z zurücknehmen. */
  aendere: (aenderung: Aenderung) => void
}

interface Eigenschaften {
  text: string
  schreibbar: boolean
  abschnitt: string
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

export function Ansicht({ text, schreibbar, abschnitt, kontext, griff, beiAenderung, beiLink }: Eigenschaften) {
  const halter = useRef<HTMLDivElement>(null)
  const ansicht = useRef<EditorView | null>(null)
  const fach = useRef(new Compartment())
  const start = useRef({ text, kontext, schreibbar })
  const rueckrufe = useRef({ beiAenderung, beiLink })
  rueckrufe.current = { beiAenderung, beiLink }

  useEffect(() => {
    const view = new EditorView({
      parent: halter.current!,
      state: EditorState.create({
        doc: start.current.text,
        extensions: [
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
              else if (url && /^https?:/i.test(url)) void window.dashboard.oeffneWebseite(url)
              return true
            }
          })
        ]
      })
    })
    // Der Cursor beginnt hinter dem ausgeblendeten Frontmatter.
    view.dispatch({ selection: { anchor: kopfEndeVon(view.state.sliceDoc()) } })
    ansicht.current = view
    griff.current = {
      text: () => view.state.sliceDoc(),
      aendere: (changes) => view.dispatch({ changes, annotations: darfKopf.of(true), userEvent: 'input' })
    }
    return () => {
      ansicht.current = null
      griff.current = null
      view.destroy()
    }
  }, [griff])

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
    if (!view || !abschnitt) return
    const gesucht = normal(abschnitt.split('#').at(-1)!.trim())
    for (let nr = 1; nr <= view.state.doc.lines; nr++) {
      const zeile = view.state.doc.line(nr)
      const titel = /^#{1,6}\s+(.*?)\s*#*$/.exec(zeile.text)?.[1]
      if (titel !== undefined && normal(titel) === gesucht) {
        view.dispatch({ effects: EditorView.scrollIntoView(zeile.from, { y: 'start', yMargin: 24 }) })
        return
      }
    }
  }, [abschnitt])

  return <div ref={halter} className="ansicht" />
}
