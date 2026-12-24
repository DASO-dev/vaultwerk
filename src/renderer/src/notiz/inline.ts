import { markdownLanguage } from '@codemirror/lang-markdown'
import type { SyntaxNode } from '@lezer/common'
import { wikilinkMuster, zerlegeWikilink } from '../../../shared/links'
import type { NotizKontext } from './kontext'

const huellen: Record<string, string> = {
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  InlineCode: 'code',
  Strikethrough: 's'
}

/** Vorsatz, damit "- " oder "1." in einer Zelle nicht als Liste gelesen wird. */
const vorsatz = '\u200b '

export function linkElement(inhalt: string, kontext: NotizKontext): HTMLElement {
  const link = zerlegeWikilink(inhalt)
  const a = document.createElement('a')
  a.className = link.ziel && kontext.aufloesen(link.ziel).art === 'fehlt' ? 'nl-link nl-fehlt' : 'nl-link'
  a.dataset['ziel'] = inhalt
  a.textContent = link.text
  return a
}

/** Formatiert kurzen Text, zum Beispiel eine Tabellenzelle. Baut nur eigene Elemente, nie fremdes HTML. */
export function inlineZuDom(roh: string, kontext: NotizKontext): DocumentFragment {
  const links: string[] = []
  // Links vorübergehend durch ein privates Zeichen ersetzen, damit sie auch in fettem Text funktionieren.
  const text = vorsatz + roh.replace(wikilinkMuster, (_, __, inhalt: string) => String.fromCharCode(0xe000 + links.push(inhalt) - 1))
  const ergebnis = document.createDocumentFragment()

  const schreibe = (ziel: Node, von: number, bis: number): void => {
    for (const teil of text.slice(Math.max(von, vorsatz.length), bis).split(/([\ue000-\uf8ff])/)) {
      const link = teil.length === 1 ? links[teil.charCodeAt(0) - 0xe000] : undefined
      if (link !== undefined) ziel.appendChild(linkElement(link, kontext))
      else if (teil) ziel.appendChild(document.createTextNode(teil))
    }
  }

  const gehe = (knoten: SyntaxNode, ziel: Node): void => {
    let stelle = knoten.from
    for (let kind = knoten.firstChild; kind; kind = kind.nextSibling) {
      schreibe(ziel, stelle, kind.from)
      stelle = kind.to
      const huelle = huellen[kind.name]
      if (huelle) gehe(kind, ziel.appendChild(document.createElement(huelle)))
      else if (kind.name === 'Link' && kind.getChild('URL')) {
        const url = kind.getChild('URL')!
        const a = document.createElement('a')
        a.className = 'nl-link'
        a.dataset['url'] = text.slice(url.from, url.to)
        const marken = kind.getChildren('LinkMark')
        schreibe(a, marken[0]!.to, marken[1]!.from)
        ziel.appendChild(a)
      } else if (kind.name === 'HTMLTag' && /^<br\s*\/?>$/i.test(text.slice(kind.from, kind.to))) {
        ziel.appendChild(document.createElement('br'))
      } else if (kind.name === 'Escape') schreibe(ziel, kind.from + 1, kind.to)
      else if (kind.name === 'Paragraph') gehe(kind, ziel)
      else if (!kind.name.endsWith('Mark')) schreibe(ziel, kind.from, kind.to)
    }
    schreibe(ziel, stelle, knoten.to)
  }

  gehe(markdownLanguage.parser.parse(text).topNode, ergebnis)
  return ergebnis
}
