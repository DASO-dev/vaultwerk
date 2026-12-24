import { describe, expect, it } from 'vitest'
import { brauchtEingebaute, kennungAus, istVorlage, liesVorlage, planeProjekt, pruefeDatum, pruefeName, type Antworten } from '../src/shared/vorlagen'

const PFAD = '04 Ressourcen/Projektvorlagen/Vorlage App.md'
const VORLAGE = `---
typ: app
---

# Vorlage App

Für Apps. Zweiter Satz.

## Fragen

| Frage | Platzhalter | Antwort |
|---|---|---|
| Name? | \`{{NAME}}\` | Text |
| Ziel? | \`{{ZIEL}}\` | Text |
| Frist? | \`{{FRIST}}\` | Datum oder „offen“ |
| Konten? | \`{{KONTEN}}\` | ja, nein, später |

## Bedingungen

| Frage | Antwort | Wirkung | Betrifft |
|---|---|---|---|
| \`{{KONTEN}}\` | nein | entfällt | Etappe 2: Konten |
| \`{{KONTEN}}\` | ja | kommt nach Etappe 1 dazu | Etappe: Recht |
| \`{{KONTEN}}\` | später | Code-Ordner anlegen | |

## Projektnotiz

\`\`\`\`markdown
---
tags: [projekt]
erstellt: {{DATUM}}
---

# {{NAME}}

## Ziel
{{ZIEL}}

### Etappe 1: Klären
- [ ] a

### Etappe 2: Konten
- [ ] b

### Etappe 3: Ende
- [ ] c

## Später
\`\`\`\`

\`\`\`markdown
### Etappe: Recht
- [ ] r
\`\`\`

## CLAUDE.md

\`\`\`\`markdown
# {{NAME}} {{KENNUNG}} {{FRIST}}
## Kein Abschnitt der Vorlage
- Nie committen: \`.env.local\`, \`node_modules/\`
\`\`\`\`

## Plugin-Einstellungen

\`\`\`json
{ "enabledPlugins": {} }
\`\`\`
`
const antworten: Antworten = { NAME: ' Übungs  App ', ZIEL: '# Erste\nZeile {{NAME}} $& ', KONTEN: 'ja' }
const plane = (mehr: Antworten = {}) =>
  planeProjekt(liesVorlage(PFAD, VORLAGE), { ...antworten, ...mehr }, '2026-12-23', '~/Developer')
const etappen = (text: string): string[] => text.split('\n').filter((z) => z.startsWith('### '))

describe('Vorlagen', () => {
  it('fragt bei einem vertippten Jahr nach', () => {
    expect(['', '2027-02-27'].map(pruefeDatum)).toEqual(['', ''])
    expect(pruefeDatum('7288-02-27')).toContain('7288')
  })

  it('liest Fragen und Beschreibung', () => {
    const v = liesVorlage(PFAD, VORLAGE)
    expect(v).toMatchObject({ name: 'App', beschreibung: 'Für Apps.', typ: 'app' })
    expect(v.fragen.map((f) => [f.name, f.art, f.auswahl.length, f.sonst])).toEqual([
      ['NAME', 'text', 0, ''],
      ['ZIEL', 'text', 0, ''],
      ['FRIST', 'datum', 0, 'offen'],
      ['KONTEN', 'auswahl', 3, '']
    ])
    expect([PFAD, '04 Ressourcen/Projektvorlagen/Projektvorlagen.md'].map(istVorlage)).toEqual([true, false])
  })

  it('füllt Antworten nur einmal und ohne Überschrift ein', () => {
    const { vault, name } = plane()
    expect(name).toBe('Übungs App')
    expect(vault[0]!.pfad).toBe('02 Projekte/Übungs App/Übungs App.md')
    expect(vault[0]!.text).toContain('## Ziel\nErste Zeile {{NAME}} $&\n')
  })

  it('fügt Etappen ein, lässt sie weg und nummeriert neu', () => {
    expect(etappen(plane().vault[0]!.text)).toEqual(['### Etappe 1: Klären', '### Etappe 2: Recht', '### Etappe 3: Konten', '### Etappe 4: Ende'])
    const ohne = plane({ KONTEN: 'nein' }).vault[0]!.text
    expect(etappen(ohne)).toEqual(['### Etappe 1: Klären', '### Etappe 2: Ende'])
    expect(ohne).not.toContain('- [ ] b')
    expect(ohne).toContain('- [ ] c\n\n## Später\n')
  })

  it('legt Code nur an, wenn die Vorlage oder eine Bedingung es verlangt', () => {
    expect(plane()).toMatchObject({ kennung: '', code: [] })
    const mit = plane({ KONTEN: 'später' })
    expect(mit.kennung).toBe('uebungs-app')
    expect(mit.vault[0]!.text.startsWith('---\ntags: [projekt, coding]\nerstellt: 2026-12-23\ncode: ~/Developer/uebungs-app\n---\n')).toBe(true)
    expect(mit.code.map((d) => d.pfad)).toEqual(['CLAUDE.md', '.claude/settings.json', '.gitignore'])
    expect(mit.code[0]!.text).toContain('# Übungs App uebungs-app offen\n')
    expect(mit.code[2]!.text).toBe('.env.local\n.DS_Store\nnode_modules/\n')
    const fest = VORLAGE.replace('tags: [projekt]\n', 'tags: [projekt, coding]\ncode: ~/anders/{{KENNUNG}}\n')
    const text = planeProjekt(liesVorlage(PFAD, fest), antworten, '2026-12-23', '~/Developer').vault[0]!.text
    expect(text.match(/^code:.*$/gm)).toEqual(['code: ~/Developer/uebungs-app'])
  })

  it('verlangt Pflichtantworten und gültige Auswahl', () => {
    expect(() => plane({ ZIEL: ' ' })).toThrow('Ziel?')
    expect(() => plane({ KONTEN: 'vielleicht' })).toThrow('Konten?')
  })

  it('lehnt Namen ab, die als Datei oder Link nicht gehen', () => {
    for (const name of ['', '../x', 'a/b', 'a:b', 'a#b', '[x]', '.x', 'x.', '{{ZIEL}}', '!!!', 'a'.repeat(81)]) {
      expect(pruefeName(name), name).not.toBe('')
    }
    for (const name of ['Fahrschul App', 'Büro & Co (2)', 'C3PO', 'Umbau 2.0']) expect(pruefeName(name), name).toBe('')
    expect(['Größe & Maß', 'Café 2.0', ' -X- '].map(kennungAus)).toEqual(['groesse-mass', 'cafe-2-0', 'x'])
  })

  it('sagt, was einer Vorlage fehlt', () => {
    const fehler: [string, string, string][] = [
      ['| Ziel? | `{{ZIEL}}` | Text |\n', '', 'Die Frage zu {{ZIEL}} fehlt.'],
      ['# {{NAME}} {{KENNUNG}}', '# {{ANDERS}}', 'Zu {{ANDERS}} gibt es keine Frage.'],
      ['entfällt', 'verschwindet', 'Die Wirkung „verschwindet“ kennt die App nicht.'],
      ['Etappe 2: Konten |', 'Etappe 9: X |', 'Den Abschnitt „Etappe 9: X“ gibt es nicht.'],
      ['| nein | entfällt', '| nö | entfällt', 'Die Antwort „nö“ zu {{KONTEN}} gibt es nicht.'],
      ['{ "enabledPlugins": {} }', '{', 'kein gültiges JSON'],
      ['## Projektnotiz', '## Notiz', 'Der Text der Projektnotiz fehlt.'],
      ['## CLAUDE.md', '## Regeln', 'Der Text für CLAUDE.md fehlt.']
    ]
    for (const [alt, neu, satz] of fehler) {
      expect(VORLAGE.includes(alt), alt).toBe(true)
      expect(() => liesVorlage(PFAD, VORLAGE.replace(alt, neu)), satz).toThrow(satz)
    }
  })
})

it('bietet ein normales Projekt an, solange der Vault dafür keine eigene Vorlage hat', () => {
  const o = '04 Ressourcen/Projektvorlagen/Vorlage '
  expect([[], [`${o}Gartenprojekt.md`], [`${o}Azubi.md`, `${o}Anderes Projekt.md`], [`${o}Projekt.md`]].map(brauchtEingebaute)).toEqual([true, true, false, false])
})
