import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import type { Extension } from '@codemirror/state'
import { anzeigename, dateiname, ordnerVon } from '../../../shared/pfad'
import { notizKontext } from './kontext'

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
      apply: (view, _, from, to) => {
        const zu = view.state.sliceDoc(to, to + 2) === ']]'
        view.dispatch({
          changes: { from, to, insert: zu ? ziel : `${ziel}]]` },
          selection: { anchor: from + ziel.length + 2 },
          userEvent: 'input.complete'
        })
      }
    }
  })
  return { from: davor.from + 2, options, validFor: /^[^[\]|#\n]*$/ }
}

export const vorschlaege: Extension = autocompletion({ override: [suche], icons: false, maxRenderedOptions: 40 })
