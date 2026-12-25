import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import type { Extension } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { anzeigename, dateiname, ordnerVon } from '../../../shared/pfad'
import { falte } from '../../../shared/suche'
import { aliase } from '../zustand/texte'
import { notizKontext } from './kontext'

const ohnePunkte = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const setzeEin =
  (ziel: string) =>
  (view: EditorView, _: Completion, from: number, to: number): void => {
    const zu = view.state.sliceDoc(to, to + 2) === ']]'
    view.dispatch({
      changes: { from, to, insert: zu ? ziel : `${ziel}]]` },
      selection: { anchor: from + ziel.length + 2 },
      userEvent: 'input.complete'
    })
  }

/** Vorschläge nach [[ */
function suche(kontext: CompletionContext): CompletionResult | null {
  const davor = kontext.matchBefore(/\[\[[^[\]|#\n]*$/)
  if (!davor) return null
  const { aufloesen, dateien } = kontext.state.facet(notizKontext)
  const inTabelle = /^\s*\|/.test(kontext.state.doc.lineAt(kontext.pos).text)

  const options = dateien().map((pfad): Completion => {
    const name = anzeigename(dateiname(pfad))
    const eindeutig = aufloesen(name).art === 'gefunden'
    // Gleiche Namen bekommen den ganzen Pfad, so wie die übrigen Links im Vault.
    const ziel = eindeutig ? name : `${pfad}${inTabelle ? '\\' : ''}|${name}`
    return {
      label: name,
      detail: ordnerVon(pfad),
      apply: setzeEin(ziel)
    }
  })
  // Andere Namen aus den Eigenschaften, geschrieben wie in Obsidian: [[Notiz|anderer Name]]
  for (const { pfad, alias } of aliase(new Set(dateien()))) {
    const name = anzeigename(dateiname(pfad))
    const ziel = `${aufloesen(name).art === 'gefunden' ? name : pfad}${inTabelle ? '\\' : ''}|${alias}`
    options.push({ label: alias, detail: name, apply: setzeEin(ziel) })
  }
  const gesucht = davor.text.slice(2).trim()
  if (!gesucht) return { from: davor.from + 2, options, validFor: /^$/ }
  // Umlaute zählen auch ohne Punkte: "kuche" und "kueche" finden "Küche".
  const [a, b] = [falte(gesucht), ohnePunkte(gesucht)]
  const rang = (name: string): number => {
    const [x, y] = [falte(name), ohnePunkte(name)]
    return x === a || y === b ? 0 : x.startsWith(a) || y.startsWith(b) ? 1 : new RegExp(`[^\\p{L}\\p{N}]${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(y) ? 2 : x.includes(a) || y.includes(b) ? 3 : -1
  }
  const passend = options.map((o) => ({ o, r: rang(o.label) })).filter((x) => x.r >= 0)
  passend.sort((p, q) => p.r - q.r || p.o.label.length - q.o.label.length || p.o.label.localeCompare(q.o.label, 'de', { numeric: true }))
  return { from: davor.from + 2, options: passend.map((x) => x.o), filter: false }
}

export const vorschlaege: Extension = autocompletion({ override: [suche], icons: false, maxRenderedOptions: 40 })
