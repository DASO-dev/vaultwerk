# Changelog

## 1.29.3

Found while testing on a brand new Mac:

- New projects with code work when the folder `~/Developer` does not exist yet, it is created along with the project
- Without Git, macOS no longer asks to install developer tools. Projects are created without Git, and the preview says so
- The vocational training plugin only appears in vaults that have its folder, and "undefined" is gone
- Setting up a vault explains what each folder is for, and which ones are optional
- Templates from questions accept answers separated by commas, and ask for the goal in plain words
- Dates with a mistyped year are noticed
- Today says where to choose a folder if there is none for daily notes

## 1.29.2

- Mac calendar and Reminders work from macOS 13 on. Before, they needed the macOS version the app was built with

## 1.29.1

- The 3D graph and the brain come to rest when nobody uses them, which saves a lot of battery
- Very long answers from Claude no longer lose single umlauts and accents
- VoiceOver reads the text of a checkbox in a note
- For contributors: tests run on GitHub, and `npm run oberflaeche` checks every page in several themes

## 1.29.0

- Today shows your tasks further up, and you can check off the task under "Pick up here" right there
- Settings are split into four sections
- The window remembers its size and position
- Search shows whole words before matches in the middle of a word
- In a small window, the project list folds away by itself
- Dates, buttons and names are consistent across the app. "Obsidian Folders" is now called "Notes"

## 1.28.0

- New notes with a name and a folder (Cmd + N)
- Due dates from the Obsidian plugins Tasks and Dataview show up under Upcoming
- `[/]` counts as started and `[-]` as cancelled, in lists and in the editor
- A cleaner first start, and empty pages that explain what belongs there and offer the first step
- Short descriptions for skills in the library, in English and German
- A guide to how Vaultwerk reads your notes: `docs/notes.md`

## 1.27.1

- Today finds open tasks in daily notes under any heading, not only under "Open"
- A damaged settings file is set aside and reported instead of being overwritten
- An unfinished design stays visible on every page until you save or discard it
- A half-finished project or template is still open after you switch tabs
- The plain project template is always available, even if you have your own templates
- Notes use the font of the current design, square designs are square everywhere, and many smaller design fixes
- The README describes more clearly what Claude can do in a code folder

## 1.27.0

- The theme designer can build completely different designs: choose the menu, the page layout, the cards, the font and the icons
- Four new designs: Control Room, Newspaper, Dock and Terminal
- Plugins can use the font of the current design (`--vw-font`)

## 1.26.1

- Claude can start tests with `node --test` by itself, in chats and in tasks

## 1.26.0

First public version.

- Today, projects, Brain Dump, graph, search, quick note and menu bar
- Chat with Claude on every project page, reading or editing
- Send tasks to Claude Code and follow what it does
- Extensions: plugins that run locked in, themes with a designer, and skills per project
- A library with two plugins, five themes and two skills
- One page for all vaults together
- Earlier versions of notes, conflict handling and daily backups
- English and German
- Notifications on the iPhone, for advanced users
