---
tags: [elektronik]
date: @-22@
---

# Bodenfeuchte messen

Ein kapazitiver Sensor rostet nicht. Er liefert eine Spannung, je feuchter, desto kleiner.

> [!formel] Feuchte in Prozent
> (trocken - gemessen) / (trocken - nass) * 100

```ts
const feuchte = (wert: number) => ((TROCKEN - wert) / (TROCKEN - NASS)) * 100
```

Wird im [[Balkongarten]] gebraucht. Die Pumpe schaltet ein Relais, siehe [[Relais und Pumpe]].
