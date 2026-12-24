import { describe, expect, it } from 'vitest'
import { baueLeiste } from '../src/shared/leiste'
import { legeSchnellnotizAn, schnellname, schnelltext } from '../src/shared/schnellnotiz'
import { bereiteVor, falte, hebeHervor, suche, suchworte } from '../src/shared/suche'

const n = (pfad: string, text = '', geaendert = 0) => bereiteVor({ pfad, geaendert }, text)

describe('Suche', () => {
  const notizen = [
    n('A/Prüfung Teil 1.md', '---\ntags: [geheimwort]\n---\n# Prüfung\nText'),
    n('A/Zwischenprüfung.md', '', 5),
    n('B/Plan.md', '# Plan\n## Montag\n- [ ] Die **Prüfung** mit [[A/Blatt.md|Blatt 3]] vorbereiten\n## Dienstag\n| Zeit | Größe |\n|---|---|\n| 7:00 | Übung |', 9),
    n('B/Alt.md', 'prüfung alt\nganz woanders: montag', 1),
    n('C/Messwerte.pdf')
  ]
  const s = (eingabe: string) => suche(notizen, eingabe).map((t) => t.name)

  it('findet mit und ohne Umlaute, Namen vor Text, Neues vor Altem', () => {
    const alle = ['Prüfung Teil 1', 'Zwischenprüfung', 'Plan', 'Alt']
    for (const e of ['prüfung', 'PRUEFUNG', 'pru\u0308fung', ' Prüf ']) expect(s(e), e).toEqual(alle)
    expect(s('messwerte')).toEqual(['Messwerte.pdf'])
    expect(s('groesse')).toEqual(['Plan'])
  })

  it('verlangt alle Wörter und zeigt die beste Zeile mit Abschnitt', () => {
    expect(suche(notizen, 'prüfung montag')).toMatchObject([
      { name: 'Plan', zeile: 'Die Prüfung mit Blatt 3 vorbereiten', abschnitt: 'Montag' },
      { name: 'Alt' }
    ])
    expect(suche(notizen, 'übung')[0]).toMatchObject({ zeile: '7:00 Übung', abschnitt: 'Dienstag' })
    expect(s('plan blatt')).toEqual(['Plan'])
  })

  it('durchsucht keine Eigenschaften und kommt mit Sonderzeichen zurecht', () => {
    for (const e of ['geheimwort', '', '  ', 'gibtesnicht', '(', '[a', '\\']) expect(s(e), e).toEqual([])
    expect(s('7:00')).toEqual(['Plan'])
  })

  it('hebt genau die gefundenen Stellen hervor', () => {
    const h = (text: string, e: string) => hebeHervor(text, suchworte(e)).map((x) => (x.treffer ? `<${x.text}>` : x.text)).join('')
    expect(h('Die Größe der Prüfung', 'groesse pruef')).toBe('Die <Größe> der <Prüf>ung')
    expect(h('Maß 😀 Maß', 'mass')).toBe('<Maß> 😀 <Maß>')
    // "ue" am Anfang trifft auch das ganze ü.
    expect(h('für', 'fu')).toBe('<fü>r')
    const lang = h(`${'a '.repeat(200)}Ziel${' b'.repeat(200)}`, 'ziel')
    expect(lang.startsWith('… ') && lang.includes('<Ziel>') && lang.endsWith(' …')).toBe(true)
    expect(falte('ÄÖÜ É')).toBe('aeoeue e')
  })
})

describe('Schnellnotiz', () => {
  const zeit = new Date(2026, 11, 23, 9, 5)
  it('macht aus der ersten Zeile einen gültigen Namen', () => {
    const faelle: [string, string][] = [
      ['\n\n- [ ] Kabel **kaufen**: 3x1,5\nmehr', 'Kabel kaufen 3x1,5'],
      ['# Idee', 'Idee'],
      ['[[A/B.md|Blatt]] prüfen.', 'Blatt prüfen'],
      ['https://www.example.com/a?b=1', 'example.com a b=1'],
      ['../../.ssh/x', 'ssh x'],
      ['???', 'Schnellnotiz 09-05'],
      ['Wort '.repeat(30), 'Wort Wort Wort Wort Wort Wort Wort Wort Wort Wort Wort Wort']
    ]
    for (const [text, name] of faelle) expect(schnellname(text, zeit), text).toBe(name)
  })

  it('behält den Text und überschreibt nie', async () => {
    expect(schnelltext('\n  \n  eingerückt\n\nEnde \n\n', '2026-12-23')).toBe(
      '---\ntags: [inbox]\ndate: 2026-12-23\n---\n\n  eingerückt\n\nEnde\n'
    )
    const da = new Map([['01 Inbox/Idee.md', 'alt'], ['01 Inbox/Idee 2.md', 'alt']])
    const speichere = async (pfad: string, text: string) => {
      if (da.has(pfad)) return { art: 'konflikt' }
      da.set(pfad, text)
      return { art: 'gespeichert' }
    }
    expect(await legeSchnellnotizAn(speichere, 'Idee', zeit, '2026-12-23')).toBe('01 Inbox/Idee 3.md')
    expect(da.get('01 Inbox/Idee.md')).toBe('alt')
    await expect(legeSchnellnotizAn(async () => ({ art: 'konflikt' }), 'x', zeit, '2026-12-23')).rejects.toThrow()
  })
})

describe('Menüleiste', () => {
  it('zeigt neueste Tagesnotiz und Inbox, jede Aufgabe einmal', () => {
    const texte = new Map([
      ['05 Daily Notes/2026-12-22.md', '## Offen\n- [ ] alt\n'],
      ['05 Daily Notes/2026-12-23.md', '## Offen\n- [ ] eins\n- [ ] Hier weitermachen: zwei\n- [x] fertig\n'],
      ['01 Inbox/Idee.md', '- [ ] drei\n'],
      ['02 Projekte/P.md', '## Nächste Schritte\n- [ ] nie\n']
    ])
    const l = baueLeiste(texte, '2026-12-23')
    expect(l.weitermachen?.text).toBe('Hier weitermachen: zwei')
    expect(l.gruppen.map((g) => g.aufgaben.map((a) => a.text))).toEqual([['eins', 'fertig'], ['drei']])
    expect(l.offen).toBe(3)
    expect(baueLeiste(texte, '2026-12-22').gruppen.map((g) => g.name)).toEqual(['Inbox: Idee'])
    expect(baueLeiste(new Map(), '2026-12-23')).toEqual({ weitermachen: null, gruppen: [], offen: 0 })
  })
})

describe('Suche nach ganzen Wörtern', () => {
  it('stellt sie vor Treffer mitten im Wort, auch wenn die neuer sind', () => {
    const n = (name: string, geaendert: number, text: string) => bereiteVor({ pfad: `${name}.md`, geaendert }, text)
    const notizen = [n('Neu', 9, 'Mengen werden gespeichert'), n('Alt', 1, 'hier werden\n\nErde besorgen'), n('Wort', 2, 'Blumenerde und Erden')]
    expect(suche(notizen, 'erde').map((x) => [x.name, x.zeile])).toEqual([['Wort', 'Blumenerde und Erden'], ['Alt', 'Erde besorgen'], ['Neu', 'Mengen werden gespeichert']])
  })
})
