import { WidgetType } from '@codemirror/view'
import { istErledigtesZeichen } from '../../../shared/aufgaben'
import { zerlegeWikilink } from '../../../shared/links'
import { zerlegeTabellenzeile } from '../../../shared/markdown'
import { dateiart, dateiname, anzeigename } from '../../../shared/pfad'
import { inlineZuDom } from './inline'
import { bildadresse, type NotizKontext } from './kontext'
import { t } from '../../../shared/sprache'

function element(art: string, klasse = '', text = ''): HTMLElement {
  const e = document.createElement(art)
  if (klasse) e.className = klasse
  if (text) e.textContent = text
  return e
}

export class Zeichen extends WidgetType {
  constructor(
    readonly klasse: string,
    readonly text = ''
  ) {
    super()
  }
  override eq(o: Zeichen): boolean {
    return o.klasse === this.klasse && o.text === this.text
  }
  toDOM(): HTMLElement {
    return element('span', this.klasse, this.text)
  }
}

export class Aufgabe extends WidgetType {
  /** Was zwischen den Klammern steht: Leerzeichen, x, / oder - */
  constructor(
    readonly zeichen: string,
    /** Text der Aufgabe, damit die Sprachausgabe sagt, was man abhakt */
    readonly name: string
  ) {
    super()
  }
  override eq(o: Aufgabe): boolean {
    return o.zeichen === this.zeichen && o.name === this.name
  }
  toDOM(): HTMLElement {
    const art = { x: ' nl-erledigt', '/': ' nl-angefangen', '-': ' nl-abgebrochen' }[this.zeichen] ?? ''
    const e = element('span', `nl-aufgabe${art}`)
    e.setAttribute('role', 'checkbox')
    e.setAttribute('aria-label', this.name)
    e.setAttribute('aria-checked', this.zeichen === '/' ? 'mixed' : String(istErledigtesZeichen(this.zeichen)))
    return e
  }
  override ignoreEvent(): boolean {
    return false
  }
}

export class Tabelle extends WidgetType {
  constructor(
    readonly text: string,
    readonly kontext: NotizKontext
  ) {
    super()
  }
  override eq(o: Tabelle): boolean {
    return o.text === this.text && o.kontext === this.kontext
  }
  override get estimatedHeight(): number {
    return this.text.split('\n').length * 34
  }
  toDOM(): HTMLElement {
    const [kopf = '', linie = '', ...zeilen] = this.text.split('\n').map((z) => z.replace(/^[\s>]+/, ''))
    const seiten = zerlegeTabellenzeile(linie).map((z) =>
      z.endsWith(':') ? (z.startsWith(':') ? 'center' : 'right') : ''
    )
    const spalten = zerlegeTabellenzeile(kopf)
    const huelle = element('div', 'nl-tabelle')
    const tabelle = huelle.appendChild(element('table'))
    const zeile = (zellen: string[], art: 'th' | 'td'): HTMLElement => {
      const tr = element('tr')
      spalten.forEach((_, i) => {
        const zelle = tr.appendChild(element(art))
        zelle.style.textAlign = seiten[i] ?? ''
        zelle.appendChild(inlineZuDom(zellen[i] ?? '', this.kontext))
      })
      return tr
    }
    tabelle.appendChild(element('thead')).appendChild(zeile(spalten, 'th'))
    tabelle.appendChild(element('tbody')).append(...zeilen.map((z) => zeile(zerlegeTabellenzeile(z), 'td')))
    return huelle
  }
  override ignoreEvent(): boolean {
    return false
  }
}

export class Einbettung extends WidgetType {
  constructor(
    readonly inhalt: string,
    readonly kontext: NotizKontext
  ) {
    super()
  }
  override eq(o: Einbettung): boolean {
    return o.inhalt === this.inhalt && o.kontext === this.kontext
  }
  toDOM(): HTMLElement {
    const { ziel, text } = zerlegeWikilink(this.inhalt)
    const treffer = this.kontext.aufloesen(ziel)
    if (treffer.art === 'gefunden' && dateiart(treffer.pfad) === 'bild') {
      const bild = document.createElement('img')
      bild.className = 'nl-bild'
      bild.alt = anzeigename(treffer.pfad)
      bild.src = bildadresse(treffer.pfad, this.kontext.stand(treffer.pfad))
      // Obsidian: ![[Bild.png|300]] oder |300x200 legt die Größe fest, das Verhältnis bleibt hier immer gleich
      const breite = /^(\d+)(?:x\d+)?$/.exec(text)?.[1]
      if (breite) bild.style.width = `${breite}px`
      return bild
    }
    const karte = element('a', treffer.art === 'fehlt' ? 'nl-karte nl-fehlt' : 'nl-karte')
    karte.dataset['ziel'] = this.inhalt
    karte.append(
      element('strong', '', anzeigename(dateiname(ziel))),
      element('span', '', treffer.art === 'fehlt' ? t('notizansicht.dateiFehlt') : t('allgemein.oeffnen'))
    )
    return karte
  }
  override ignoreEvent(): boolean {
    return false
  }
}

/** Bild aus dem Internet. Die App lädt es nicht, sonst wüsste der Server, wann die Notiz offen ist. */
export class Netzbild extends WidgetType {
  constructor(
    readonly url: string,
    readonly name: string
  ) {
    super()
  }
  override eq(o: Netzbild): boolean {
    return o.url === this.url && o.name === this.name
  }
  toDOM(): HTMLElement {
    const karte = element('a', 'nl-karte')
    karte.dataset['url'] = this.url
    karte.append(element('strong', '', this.name || this.url), element('span', '', t('notizansicht.netzbild')))
    return karte
  }
  override ignoreEvent(): boolean {
    return false
  }
}

/** Pfeil am Ende eines Kastens, der sich auf- und zuklappen lässt */
export class Klappe extends WidgetType {
  constructor(readonly zu: boolean) {
    super()
  }
  override eq(o: Klappe): boolean {
    return o.zu === this.zu
  }
  toDOM(): HTMLElement {
    const k = element('span', 'nl-klappe', this.zu ? '▸' : '▾')
    k.setAttribute('role', 'button')
    k.setAttribute('aria-expanded', String(!this.zu))
    k.title = t(this.zu ? 'notizen.ausklappen' : 'notizen.einklappen')
    return k
  }
  override ignoreEvent(): boolean {
    return false
  }
}
