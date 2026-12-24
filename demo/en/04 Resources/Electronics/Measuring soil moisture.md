---
tags: [electronics]
date: @-22@
---

# Measuring soil moisture

A capacitive sensor does not rust. It returns a voltage: the wetter the soil, the lower the value.

```ts
const moisture = (value: number) => ((DRY - value) / (DRY - WET)) * 100
```

Used in the [[Balcony Garden]]. A relay switches the pump, see [[Relay and pump]].
