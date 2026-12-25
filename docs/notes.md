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

**Daily notes** can have the name format you set in Obsidian under *Daily notes*, for example `15.01.2027.md`. Without a setting they are named `2027-01-15.md`. New daily notes use your template from Obsidian. Formats without year, month and day, such as calendar weeks, do not work. All open tasks in them show up on *Today*, no matter which heading they are under. Tasks under *What happened*, *Decisions* or *Dates* are left out. Tasks under *Open* come first, and a task that starts with `**Pick up here:**` goes to the top of the page.

**Everything in your inbox folder** that is an open task shows up on *Today* too.

## Dates

| In your note | What you see |
|---|---|
| `- 2027-01-15 14:30 to 16:00 Dentist` under *Dates* or *Events* | An event with a time |
| `- 2027-01-15 to 2027-01-18 Vacation` under *Dates* or *Events* | An event over several days |
| `- Due: 2027-03-01` under *Key facts* in a project | The deadline of the project. The property `deadline: 2027-03-01` works too |
| `- [ ] Send invoice 📅 2027-01-20` | The task is listed on that day. This is the format of the Obsidian plugin *Tasks* |
| `- [ ] Send invoice [due:: 2027-01-20]` | The same, in the format of *Dataview* |

This works in daily notes, active projects and project journals. Dates are written as `2027-01-15`, `15.01.2027` or `15.01.`, times as `14:30`, `2:30 pm` or `9 Uhr`. Entries under *Dates* with a date the app cannot read, such as `1/15/2027`, are listed below your events.

## Projects

A project is a note in your projects folder, or a folder there with a note of the same name (`Projects/My app/My app.md`). You can also pick notes and folders from anywhere else: *Settings*, *This vault*, *Projects in this vault*.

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
