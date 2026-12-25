---
name: obsidian-notes
description: Writes and edits notes in an Obsidian vault. Use when working with Markdown notes that contain [[links]], tags, callouts or properties, or when the user mentions Obsidian or their vault.
metadata:
  author: DASO
  category: notes
---

# Obsidian notes

Before writing, read a `CLAUDE.md` or a note about conventions if there is one, and two similar notes. Follow their folders, names, properties and language.

- **Links:** `[[Note]]`, `[[Note|text]]`, `[[Note#Heading]]`. Link only to notes that exist, or say that the note is missing. Search before creating, the note may already be there.
- **Properties:** YAML at the very top between `---`. Reuse existing names. Put links in quotes: `project: "[[Garden]]"`. Dates as `2027-01-15`.
- **Tags:** use existing ones, `#area/topic` for levels. No new tag for a single note.
- **Embeds:** `![[image.png]]`. **Callouts:** `> [!note] Title`. **Tasks:** `- [ ] text`.
- One topic per note, a name that someone would search for.

When editing, change only what was asked and leave everything else as it is, character by character. Never delete, move or rename notes without asking, because links from elsewhere may break. Do not touch the folder `.obsidian`.

Say at the end which notes were created or changed.
