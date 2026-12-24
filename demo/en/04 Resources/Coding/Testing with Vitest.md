---
tags: [coding]
date: @-13@
---

# Testing with Vitest

```ts
it('converts kilograms', () => {
  expect(inGrams('1.5 kg')).toBe(1500)
})
```

Reproduce the bug first, then fix it. Found the decimal bug in the [[Recipe App]].
