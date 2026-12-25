import { StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state'
import { Decoration, EditorView, keymap, showPanel, type Command, type DecorationSet, type Panel } from '@codemirror/view'
import { t } from '../../../shared/sprache'
import { suchmuster } from '../../../shared/suche'
import { kopfEndeVon } from './darstellung'

/** So viele Stellen werden markiert. Mehr zählt niemand nach. */
const HOECHSTENS = 2000

interface Suche {
  text: string
  /** Aus der Blitzsuche: jedes Wort für sich. Im Feld gilt der Text am Stück. */
  worte: boolean
  offen: boolean
}
interface Zustand extends Suche {
  stellen: readonly { from: number; to: number }[]
}
const setze = StateEffect.define<Partial<Suche>>()
const LEER: Zustand = { text: '', worte: false, offen: false, stellen: [] }

function finde(state: EditorState, { text, worte, offen }: Suche): Zustand['stellen'] {
  const muster = offen ? suchmuster(text, !worte) : null
  if (!muster) return []
  const alles = state.doc.toString()
  const kopf = kopfEndeVon(alles)
  const stellen: { from: number; to: number }[] = []
  for (const m of alles.matchAll(muster)) {
    if (m.index < kopf || !m[0]) continue
    stellen.push({ from: m.index, to: m.index + m[0].length })
    if (stellen.length >= HOECHSTENS) break
  }
  return stellen
}

const suche = StateField.define<Zustand>({
  create: () => LEER,
  update: (alt, tr) => {
    const teile = tr.effects.filter((e) => e.is(setze)).map((e) => e.value)
    if (!teile.length && !tr.docChanged) return alt
    const neu = Object.assign({}, alt, ...teile) as Zustand
    if (!neu.offen && !alt.offen) return alt
    return { ...neu, stellen: finde(tr.state, neu) }
  },
  provide: (f) => [
    showPanel.from(f, (z) => (z.offen ? feld : null)),
    EditorView.decorations.compute([f, 'selection'], (state): DecorationSet => {
      const { main } = state.selection
      return Decoration.set(state.field(f).stellen.map(({ from, to }): Range<Decoration> => (from === main.from && to === main.to ? hier : fund).range(from, to)))
    })
  ]
})
const fund = Decoration.mark({ class: 'nl-fund' })
const hier = Decoration.mark({ class: 'nl-fund nl-fund-hier' })

const gehe =
  (richtung: 1 | -1): Command =>
  (view) => {
    const { offen, stellen } = view.state.field(suche)
    if (!offen) return false
    if (!stellen.length) return true
    const { from, to } = view.state.selection.main
    const ziel = richtung > 0 ? (stellen.find((s) => s.from >= to && s.to > to) ?? stellen[0]!) : (stellen.findLast((s) => s.to <= from) ?? stellen.at(-1)!)
    view.dispatch({ selection: { anchor: ziel.from, head: ziel.to }, effects: EditorView.scrollIntoView(ziel.from, { y: 'center' }) })
    return true
  }

const schliesse: Command = (view) => {
  if (!view.state.field(suche).offen) return false
  view.dispatch({ effects: setze.of({ offen: false }) })
  return true
}

function feld(view: EditorView): Panel {
  const dom = document.createElement('div')
  dom.className = 'notizsuche'
  const eingabe = document.createElement('input')
  eingabe.type = 'text'
  eingabe.placeholder = t('notizsuche.platzhalter')
  eingabe.setAttribute('aria-label', t('notizsuche.platzhalter'))
  eingabe.value = view.state.field(suche).text
  const zahl = document.createElement('span')
  zahl.className = 'leise'
  zahl.setAttribute('role', 'status')
  const knopf = (zeichen: string, name: string, tu: () => void): HTMLButtonElement => {
    const k = document.createElement('button')
    k.type = 'button'
    k.className = 'nebenknopf'
    k.textContent = zeichen
    k.title = name
    k.setAttribute('aria-label', name)
    k.addEventListener('click', tu)
    return k
  }
  const zeigeZahl = (): void => {
    const { stellen, text } = view.state.field(suche)
    const { from, to } = view.state.selection.main
    const nr = stellen.findIndex((s) => s.from === from && s.to === to) + 1
    zahl.textContent = !text.trim() ? '' : !stellen.length ? t('allgemein.nichtsGefunden') : t('notizsuche.zahl', { nr: nr || 1, n: stellen.length })
  }
  eingabe.addEventListener('input', () => {
    view.dispatch({ effects: setze.of({ text: eingabe.value, worte: false }) })
    const { stellen } = view.state.field(suche)
    const ab = stellen.find((s) => s.from >= view.state.selection.main.from) ?? stellen[0]
    if (ab) view.dispatch({ selection: { anchor: ab.from, head: ab.to }, effects: EditorView.scrollIntoView(ab.from, { y: 'center' }) })
  })
  dom.addEventListener('keydown', (e) => {
    if (e.isComposing) return
    if (e.key === 'Enter' && e.target === eingabe) gehe(e.shiftKey ? -1 : 1)(view)
    else if (e.key === 'Escape') {
      schliesse(view)
      view.focus()
    } else if (e.key === 'g' && e.metaKey) gehe(e.shiftKey ? -1 : 1)(view)
    else return
    e.preventDefault()
    e.stopPropagation()
  })
  dom.append(eingabe, zahl, knopf('↑', t('notizsuche.vorige'), () => gehe(-1)(view)), knopf('↓', t('notizsuche.naechste'), () => gehe(1)(view)), knopf(t('allgemein.schliessen'), t('allgemein.schliessen'), () => schliesse(view)))
  zeigeZahl()
  return { dom, top: true, update: zeigeZahl }
}

/** Öffnet das Suchfeld. Was gerade markiert ist, steht gleich darin. */
export function oeffneSuche(view: EditorView): void {
  const { main } = view.state.selection
  const markiert = view.state.sliceDoc(main.from, Math.min(main.to, main.from + 200))
  view.dispatch({ effects: setze.of({ offen: true, ...(markiert.trim() && !markiert.includes('\n') ? { text: markiert, worte: false } : {}) }) })
  const eingabe = view.dom.querySelector<HTMLInputElement>('.notizsuche input')
  if (eingabe) eingabe.value = view.state.field(suche).text
  eingabe?.focus()
  eingabe?.select()
}

/** Markiert die Wörter aus der Blitzsuche und springt zur ersten Stelle ab from. */
export function zeigeFunde(view: EditorView, text: string, from: number): boolean {
  view.dispatch({ effects: setze.of({ offen: true, text, worte: true }) })
  const { stellen } = view.state.field(suche)
  const ziel = stellen.find((s) => s.from >= from) ?? stellen[0]
  if (!ziel) return !schliesse(view)
  view.dispatch({ selection: { anchor: ziel.from, head: ziel.to }, effects: EditorView.scrollIntoView(ziel.from, { y: 'center' }) })
  return true
}

export const suchfeld: Extension = [
  suche,
  keymap.of([
    { key: 'Mod-f', run: (v) => (oeffneSuche(v), true) },
    { key: 'Mod-g', run: gehe(1), shift: gehe(-1) },
    { key: 'Escape', run: schliesse }
  ])
]
