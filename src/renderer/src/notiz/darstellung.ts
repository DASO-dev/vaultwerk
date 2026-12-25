import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import type { SyntaxNodeRef } from '@lezer/common'
import { istErledigtesZeichen } from '../../../shared/aufgaben'
import { loeseAdresse, wikilinkMuster, zerlegeWikilink, zielAusAdresse } from '../../../shared/links'
import { liesKopf } from '../../../shared/markdown'
import { lesbar } from '../../../shared/suche'
import { Aufgabe, Einbettung, Klappe, Netzbild, Tabelle, Zeichen } from './bausteine'
import { notizKontext, notizpfad } from './kontext'
import { t } from '../../../shared/sprache'

/** Die Arten aus Obsidian mit ihren Zweitnamen. Jede hat einen Namen und über das CSS eine Farbe. */
const gleichbedeutend: Record<string, string> = {
  summary: 'abstract', tldr: 'abstract', hint: 'tip', important: 'tip', check: 'success', done: 'success', help: 'question', faq: 'question',
  caution: 'warning', attention: 'warning', fail: 'failure', missing: 'failure', error: 'danger', cite: 'quote'
}
const calloutNamen: Record<string, string> = {
  note: t('kasten.notiz'),
  abstract: t('kasten.kurzfassung'),
  info: t('kasten.info'),
  todo: t('kasten.zuTun'),
  tip: t('kasten.tipp'),
  success: t('kasten.erledigt'),
  question: t('kasten.frage'),
  failure: t('kasten.fehlgeschlagen'),
  danger: t('kasten.gefahr'),
  bug: t('kasten.fehler'),
  example: t('kasten.beispiel'),
  quote: t('kasten.zitat'),
  ziel: t('kasten.ziel'),
  material: t('kasten.material'),
  antwort: t('kasten.antwort'),
  formel: t('kasten.formel'),
  tabelle: t('kasten.tabelle'),
  warning: t('kasten.achtung')
}
const calloutMuster = /^([\s>]*)\[!([\w-]+)(?:\|[^\]]*)?\]([+-]?)[ \t]*/
const calloutArt = (typ: string): string => gleichbedeutend[typ.toLowerCase()] ?? typ.toLowerCase()

const verstecke = Decoration.replace({})
const stile: Record<string, Decoration> = {
  StrongEmphasis: Decoration.mark({ class: 'nl-fett' }),
  Emphasis: Decoration.mark({ class: 'nl-kursiv' }),
  Strikethrough: Decoration.mark({ class: 'nl-durch' }),
  InlineCode: Decoration.mark({ class: 'nl-code' })
}

interface Bereich {
  from: number
  to: number
}

/** Von Hand auf- oder zugeklappte Kästen, nach dem Anfang ihrer ersten Zeile */
export const klappe = StateEffect.define<number>({ map: (pos, tr) => tr.mapPos(pos) })
const umgeklappt = StateField.define<ReadonlySet<number>>({
  create: () => new Set(),
  update: (alt, tr) => {
    const effekte = tr.effects.filter((e) => e.is(klappe))
    if (!effekte.length && (!tr.docChanged || !alt.size)) return alt
    const neu = new Set([...alt].map((p) => tr.changes.mapPos(p)))
    for (const e of effekte) if (!neu.delete(e.value)) neu.add(e.value)
    return neu
  }
})

const setzeFokus = StateEffect.define<boolean>()
const fokus = StateField.define<boolean>({
  create: () => false,
  update: (alt, tr) => tr.effects.reduce((wert, e) => (e.is(setzeFokus) ? e.value : wert), alt)
})

/** Zeilen mit Cursor oder Auswahl. Sie zeigen den Markdown-Quelltext. */
function aktiveZeilen(state: EditorState): Bereich[] {
  if (!state.field(fokus, false) || state.readOnly) return []
  return state.selection.ranges.map((r) => ({ from: state.doc.lineAt(r.from).from, to: state.doc.lineAt(r.to).to }))
}

/**
 * Ende des Frontmatters, das ausgeblendet und geschützt wird.
 * Ohne Zeile danach bleibt es sichtbar, sonst gäbe es keinen Platz für den Cursor.
 */
export function kopfEndeVon(text: string): number {
  const { ende } = liesKopf(text)
  return text[ende - 1] === '\n' ? ende : 0
}

/** Übersetzt den Markdown-Text in die formatierte Ansicht. Der Text selbst bleibt unverändert. */
function berechne(state: EditorState): DecorationSet {
  const { doc } = state
  const text = doc.toString()
  const kontext = state.facet(notizKontext)
  const baum = ensureSyntaxTree(state, doc.length, 500) ?? syntaxTree(state)
  const kopfEnde = kopfEndeVon(text)
  const aktiv = aktiveZeilen(state)
  const istAktiv = (from: number, to: number): boolean => aktiv.some((a) => from <= a.to && to >= a.from)
  const funde: Range<Decoration>[] = []
  /** Hier wird nichts anderes formatiert: Code und Tabellen */
  const code: Bereich[] = []
  const tabellen: Bereich[] = []
  /** Inhalt zugeklappter Kästen */
  const zugeklappt: Bereich[] = []
  const pfad = state.facet(notizpfad)

  const zeile = (pos: number, attribute: Record<string, string>): void => {
    funde.push(Decoration.line({ attributes: attribute }).range(doc.lineAt(pos).from))
  }
  const ersetze = (from: number, to: number, deko = verstecke): void => {
    if (to > from && !istAktiv(from, to)) funde.push(deko.range(from, to))
  }
  const samtLeerzeichen = (to: number): number => (text[to] === ' ' ? to + 1 : to)

  const zitat = (n: SyntaxNodeRef): void => {
    const erste = doc.lineAt(n.from)
    let letzte = doc.lineAt(n.to)
    const callout = calloutMuster.exec(erste.text)
    const typ = callout && calloutArt(callout[2]!)
    if (n.node.parent?.name === 'Blockquote') {
      // Ein Kasten im Kasten bekommt nur seinen Namen, die Farbe kommt vom äußeren.
      if (callout && typ) ersetze(erste.from + callout[1]!.length, erste.from + callout[0].length, Decoration.replace({ widget: new Zeichen('nl-callout-art', calloutNamen[typ] ?? typ) }))
      return
    }
    if (callout?.[3] && letzte.number > erste.number) {
      const zu = (callout[3] === '-') !== state.field(umgeklappt).has(erste.from) && !istAktiv(erste.from, letzte.to)
      funde.push(Decoration.widget({ widget: new Klappe(zu), side: 1 }).range(erste.to))
      if (zu) {
        zugeklappt.push({ from: doc.line(erste.number + 1).from, to: letzte.to })
        letzte = erste
      }
    }
    for (let nr = erste.number; nr <= letzte.number; nr++) {
      const klassen = [callout ? `nl-callout nl-callout-${typ}` : 'nl-zitat']
      if (nr === erste.number) klassen.push(callout ? 'nl-erste nl-callout-titel' : 'nl-erste')
      if (nr === letzte.number) klassen.push('nl-letzte')
      zeile(doc.line(nr).from, { class: klassen.join(' ') })
    }
    if (callout && typ) {
      // Die meisten Titel sagen schon, worum es geht. Bei Antwortfeldern steht dort nur "3 Zeilen".
      const titel = erste.text.slice(callout[0].length).trim()
      const name = !titel || typ === 'antwort' ? (calloutNamen[typ] ?? typ) : ''
      ersetze(
        erste.from + callout[1]!.length,
        erste.from + callout[0].length,
        name ? Decoration.replace({ widget: new Zeichen('nl-callout-art', name) }) : verstecke
      )
    }
  }

  const listenpunkt = (n: SyntaxNodeRef): void => {
    const marke = n.node.getChild('ListMark')
    if (!marke) return
    let tiefe = 0
    for (let e = n.node.parent; e; e = e.parent) if (e.name === 'ListItem') tiefe++
    const anfang = doc.lineAt(marke.from)
    const kasten = n.node.getChild('Task')?.getChild('TaskMarker')
    // [/] und [-] kennt der Markdown-Leser nicht, in Obsidian sind sie üblich.
    const kaestchen = kasten ? text[kasten.from + 1]! : /^\s+\[([/-])\]\s/.exec(text.slice(marke.to, anfang.to + 1))?.[1]
    const aufgabeEnde = kasten?.to ?? (kaestchen ? text.indexOf(']', marke.to) + 1 : 0)
    const erledigt = !!kaestchen && istErledigtesZeichen(kaestchen)
    if (istAktiv(anfang.from, anfang.to)) {
      zeile(anfang.from, { class: 'nl-punkt', style: '--tiefe:0' })
      funde.push(Decoration.mark({ class: 'nl-marke' }).range(marke.from, marke.to))
      return
    }
    zeile(anfang.from, {
      class: erledigt ? 'nl-punkt nl-punkt-erledigt' : 'nl-punkt',
      style: `--tiefe:${tiefe}`
    })
    // Einrückung vor dem Punkt. Das Leerzeichen nach > gehört zum Zitatzeichen.
    const davor = text.slice(anfang.from, marke.from)
    const einzug = /^(?:\s*> ?)*/.exec(davor)![0].length
    if (!davor.slice(einzug).trim()) ersetze(anfang.from + einzug, marke.from)

    if (kaestchen) {
      ersetze(marke.from, samtLeerzeichen(aufgabeEnde), Decoration.replace({ widget: new Aufgabe(kaestchen.toLowerCase(), lesbar(text.slice(aufgabeEnde, anfang.to))) }))
    } else {
      const zahl = n.node.parent?.name === 'OrderedList'
      const zeichen = zahl ? text.slice(marke.from, marke.to) : '•'
      ersetze(marke.from, samtLeerzeichen(marke.to), Decoration.replace({ widget: new Zeichen('nl-marke', zeichen) }))
    }
  }

  baum.iterate({
    enter: (n) => {
      if (n.name === 'Document') return true
      if (n.to <= kopfEnde) return false
      const stil = stile[n.name]
      if (stil && n.to > n.from) funde.push(stil.range(n.from, n.to))

      const ueberschrift = /^(?:ATX|Setext)Heading(\d)$/.exec(n.name)
      if (ueberschrift) zeile(n.from, { class: `nl-h nl-h${ueberschrift[1]}` })

      switch (n.name) {
        case 'HeaderMark':
          ersetze(n.from, samtLeerzeichen(n.to))
          break
        case 'EmphasisMark':
        case 'StrikethroughMark':
          ersetze(n.from, n.to)
          break
        case 'QuoteMark':
          ersetze(n.from, samtLeerzeichen(n.to))
          break
        case 'InlineCode':
          code.push({ from: n.from, to: n.to })
          for (const marke of n.node.getChildren('CodeMark')) ersetze(marke.from, marke.to)
          return false
        case 'FencedCode':
        case 'CodeBlock': {
          code.push({ from: n.from, to: n.to })
          const letzte = doc.lineAt(n.to).number
          for (let nr = doc.lineAt(n.from).number; nr <= letzte; nr++) zeile(doc.line(nr).from, { class: 'nl-codeblock' })
          return false
        }
        case 'HorizontalRule':
          ersetze(n.from, n.to, Decoration.replace({ widget: new Zeichen('nl-linie') }))
          break
        case 'Escape':
          ersetze(n.from, n.from + 1)
          break
        case 'Blockquote':
          zitat(n)
          break
        case 'ListItem':
          listenpunkt(n)
          break
        case 'Table':
          if (istAktiv(n.from, n.to)) {
            const letzte = doc.lineAt(n.to).number
            for (let nr = doc.lineAt(n.from).number; nr <= letzte; nr++) zeile(doc.line(nr).from, { class: 'nl-quelltext' })
            code.push({ from: n.from, to: n.to })
          } else tabellen.push({ from: doc.lineAt(n.from).from, to: doc.lineAt(n.to).to })
          return false
        case 'Autolink':
          for (const marke of n.node.getChildren('LinkMark')) ersetze(marke.from, marke.to)
          break
        case 'Image': {
          const url = n.node.getChild('URL')
          const marken = n.node.getChildren('LinkMark')
          if (!url || marken.length < 2) return false
          const adresse = text.slice(url.from, url.to)
          // In Obsidian steht die Breite im Text: ![Plan|300](Plan.png)
          const [alt = '', breite] = text.slice(marken[0]!.to, marken[1]!.from).split('|')
          const ziel = zielAusAdresse(adresse, pfad)
          ersetze(n.from, n.to, Decoration.replace({
            widget: ziel ? new Einbettung(`${loeseAdresse(ziel, adresse, kontext.aufloesen)}${breite ? `|${breite}` : ''}`, kontext) : new Netzbild(adresse, alt)
          }))
          return false
        }
        case 'Link': {
          const url = n.node.getChild('URL')
          const marken = n.node.getChildren('LinkMark')
          if (!url || marken.length < 2) break
          if (istAktiv(n.from, n.to)) return false
          ersetze(marken[0]!.from, marken[0]!.to)
          ersetze(marken[1]!.from, n.to)
          funde.push(
            Decoration.mark({ class: 'nl-link', attributes: { 'data-url': text.slice(url.from, url.to) } }).range(
              marken[0]!.to,
              Math.max(marken[1]!.from, marken[0]!.to + 1)
            )
          )
          return false
        }
        case 'URL':
          if (istAktiv(n.from, n.to)) break
          funde.push(
            Decoration.mark({ class: 'nl-link', attributes: { 'data-url': text.slice(n.from, n.to) } }).range(n.from, n.to)
          )
      }
      return true
    }
  })

  for (const treffer of text.matchAll(wikilinkMuster)) {
    const from = treffer.index
    const to = from + treffer[0].length
    if (from < kopfEnde || [...code, ...tabellen].some((b) => from < b.to && to > b.from)) continue
    const inhalt = treffer[2]!
    if (istAktiv(from, to)) {
      funde.push(Decoration.mark({ class: 'nl-roh' }).range(from, to))
      continue
    }
    if (treffer[1]) {
      ersetze(from, to, Decoration.replace({ widget: new Einbettung(inhalt, kontext) }))
      continue
    }
    const link = zerlegeWikilink(inhalt)
    const fehlt = link.ziel !== '' && kontext.aufloesen(link.ziel).art === 'fehlt'
    const strich = inhalt.indexOf('|')
    const textVon = strich < 0 || strich === inhalt.length - 1 ? from + 2 : from + 2 + strich + 1
    const textBis = strich === inhalt.length - 1 ? to - 3 : to - 2
    ersetze(from, textVon)
    ersetze(textBis, to)
    funde.push(
      Decoration.mark({ class: fehlt ? 'nl-link nl-fehlt' : 'nl-link', attributes: { 'data-ziel': inhalt } }).range(textVon, textBis)
    )
  }

  // Schreibweisen von Obsidian, die der Markdown-Leser nicht kennt
  const frei = (from: number, to: number): boolean => from >= kopfEnde && ![...code, ...tabellen].some((b) => from < b.to && to > b.from)
  for (const t of text.matchAll(/==(?=\S)([^\n]*?\S)==/g)) {
    const [from, to] = [t.index, t.index + t[0].length]
    if (!frei(from, to)) continue
    ersetze(from, from + 2)
    ersetze(to - 2, to)
    funde.push(Decoration.mark({ class: 'nl-markiert' }).range(from + 2, to - 2))
  }
  for (const t of text.matchAll(/%%[\s\S]*?%%/g)) if (frei(t.index, t.index + t[0].length)) funde.push(Decoration.mark({ class: 'nl-kommentar' }).range(t.index, t.index + t[0].length))
  for (const t of text.matchAll(/(?<![^\s(])#(?=[\p{N}_/-]*\p{L})[\p{L}\p{N}_/-]+/gu)) if (frei(t.index, t.index + t[0].length)) funde.push(Decoration.mark({ class: 'nl-tag' }).range(t.index, t.index + t[0].length))
  for (const t of text.matchAll(/\[\^[^\]\s]+\](?!:)/g)) if (frei(t.index, t.index + t[0].length)) funde.push(Decoration.mark({ class: 'nl-fussnote' }).range(t.index, t.index + t[0].length))
  for (const t of text.matchAll(/(?<=\S)[ \t]+\^[\w-]+$/gm)) if (frei(t.index, t.index + t[0].length)) ersetze(t.index, t.index + t[0].length)

  // Alles innerhalb einer Tabelle übernimmt der Tabellen-Baustein.
  const ergebnis = funde.filter((f) => ![...tabellen, ...zugeklappt].some((t) => f.from >= t.from && f.to <= t.to))
  for (const z of zugeklappt) ergebnis.push(Decoration.replace({ block: true }).range(z.from, z.to))
  for (const t of tabellen.filter((x) => !zugeklappt.some((z) => x.from >= z.from && x.to <= z.to))) {
    ergebnis.push(
      Decoration.replace({ widget: new Tabelle(text.slice(t.from, t.to), kontext), block: true }).range(t.from, t.to)
    )
  }
  if (kopfEnde) ergebnis.push(Decoration.replace({ block: true }).range(0, kopfEnde - 1))
  return Decoration.set(ergebnis, true)
}

const feld = StateField.define<DecorationSet>({
  create: berechne,
  update: (alt, tr) => {
    const { startState: a, state: b } = tr
    if (tr.docChanged || tr.reconfigured || tr.effects.some((e) => e.is(klappe))) return berechne(b)
    const vorher = aktiveZeilen(a)
    const nachher = aktiveZeilen(b)
    const gleich =
      vorher.length === nachher.length && vorher.every((v, i) => v.from === nachher[i]!.from && v.to === nachher[i]!.to)
    return gleich ? alt : berechne(b)
  },
  provide: (f) => EditorView.decorations.from(f)
})

export const darstellung: Extension = [
  fokus,
  umgeklappt,
  EditorView.focusChangeEffect.of((_, hatFokus) => setzeFokus.of(hatFokus)),
  feld
]
