---
name: study-cards
description: Creates flashcards from notes or documents. Use when the user wants to learn something by heart, prepare for an exam, or asks for questions about a text.
metadata:
  author: DASO
  category: learning
---

# Study cards

One card per line, in the format of the Vaultwerk plugin Flashcards:

```markdown
What does Ohm's law say? :: U = R · I
```

- One fact per card. If the answer has an "and", split it.
- The question can be answered without seeing the note. "What are the three types?" becomes "Which three types of relays are there?"
- Short answers, at most 12 words. Lists of more than three things become several cards.
- Ask in both directions only where both are useful, such as vocabulary.
- Prefer why and how over dates and definitions. Add an example from practice where it helps.
- Take only what is in the source. If something in it seems wrong, name it instead of making a card.

Aim for 5 to 15 cards per page of notes. Write them in the language of the source. Put them under a heading such as `## Cards` or `## Karten` of the same note, or show them first if the user did not say where. Do not repeat cards that already exist.
