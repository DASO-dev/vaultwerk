---
tags: [programmieren]
date: @-13@
---

# Testen mit Vitest

```ts
it('rechnet Kilogramm um', () => {
  expect(inGramm('1,5 kg')).toBe(1500)
})
```

Erst den Fehler nachstellen, dann beheben. Hat in der [[Rezepte App]] den Kommafehler gefunden.
