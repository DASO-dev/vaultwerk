---
tags: [vorlage]
typ: projekt
---

# Vorlage Gartenprojekt

Für alles, was wachsen soll.

## Fragen

| Frage | Platzhalter | Antwort |
|---|---|---|
| Wie heißt das Projekt? | `{{NAME}}` | Text |
| Was soll am Ende wachsen? | `{{ZIEL}}` | Text |
| Bis wann? | `{{WANN}}` | Datum, sonst „offen“ |
| Wo ist der Platz? | `{{PLATZ}}` | Balkon, Garten, Fensterbank |

## Projektnotiz

```markdown
---
tags: [projekt]
status: aktiv
typ: projekt
erstellt: {{DATUM}}
---

# {{NAME}}

## Ziel
{{ZIEL}}

## Eckdaten
- Bis wann: {{WANN}}
- Platz: {{PLATZ}}

## Etappen

### Etappe 1: Planung
- [ ] Sonnenstunden messen
- [ ] Pflanzen auswählen
- **Fertig, wenn:** jede Pflanze einen Platz hat

### Etappe 2: Pflanzen
- [ ] Erde besorgen
- [ ] Einpflanzen
- **Fertig, wenn:** alles in der Erde ist

## Nächste Schritte

## Entscheidungen
```
