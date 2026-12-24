# How Vaultwerk reads your notes

Vaultwerk works with plain Markdown. You do not have to change your notes, but it finds more if they follow these conventions. The headings work in English and German, whatever language the app uses.

## Tasks

| In your note | Meaning |
|---|---|
| `- [ ] Buy soil` | Open |
| `- [/] Buy soil` | Started, counts as open |
| `- [x] Buy soil` | Done |
| `- [-] Buy soil` | Cancelled, no longer open |

Other characters between the brackets are shown as text.

**Daily notes** need names like `2027-01-15.md`. All open tasks in them show up on *Today*, no matter which heading they are under. Tasks under *What happened*, *Decisions* or *Dates* are left out. Tasks under *Open* come first, and a task that starts with `**Pick up here:**` goes to the top of the page.

**Everything in your inbox folder** that is an open task shows up on *Today* too.

## Dates

| In your note | What you see |
|---|---|
| `- 2027-01-15 14:30 to 16:00 Dentist` under *Dates* or *Events* | An event with a time |
| `- Due: 2027-03-01` under *Key facts* in a project | The deadline of the project |
| `- [ ] Send invoice 📅 2027-01-20` | The task is listed on that day. This is the format of the Obsidian plugin *Tasks* |
| `- [ ] Send invoice [due:: 2027-01-20]` | The same, in the format of *Dataview* |

This works in daily notes, active projects and project journals. Dates are written as `2027-01-15` and times as `14:30`.

## Projects

A project is a note in your projects folder, or a folder there with a note of the same name (`Projects/My app/My app.md`). You can also pick notes and folders from anywhere else: *Settings*, *Projects in this vault*.

```markdown
---
tags: [project]
status: active
code: ~/Developer/my-app
---

# My app

## Goal
One or two sentences.

## Stages
### Stage 1: First version
- [x] Sketch the screens
- [ ] Save entries
- **Done when:** entries are still there after a restart

## Next steps
- [ ] Ask Kim for feedback

## Decisions
- 2027-01-15: No account needed

## Ideas
- Dark mode
```

- Everything is optional. A project without stages shows its open tasks instead.
- `status` can be `active`, `paused` or `done`.
- `code` is the folder with the source code. It is only needed for Git and for tasks that Claude should work on.
- Entries in the folder `Journal` next to the note, named `2027-01-15 My app.md`, become the history of the project.
