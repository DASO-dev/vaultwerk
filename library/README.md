# Vaultwerk library

Plugins, skills and themes you can add with one click in Vaultwerk under **Extensions**. The app compares the checksum of every file before it installs anything.

- **Plugins** add a tab to the app. They run in a sandbox without internet, and you see what they may do before you install them.
- **Skills** are instructions for [Claude Code](https://code.claude.com/docs/en/skills). Claude picks one when it fits the task. You can read the whole text before you add it.
- **Themes** change colors, fonts and layout.

One more plugin is part of the app itself, because it needs things a sandboxed plugin cannot do, such as printing: **Ausbildung** plans weeks, prints work sheets and tracks progress for the German vocational training of electricians. It is in German and shows up in the library when the app is set to German.

<!-- list -->

## Plugins (13)

| Plugin | What it does | Access |
| --- | --- | --- |
| [All tasks](plugins/all-tasks) | Lists every open task in your notes and lets you check it off right there. | reads notes, changes notes |
| [Broken links](plugins/broken-links) | Finds links to notes that do not exist, and can create the missing note. | reads notes, changes notes |
| [Flashcards](plugins/flashcards) | Turns lines like “Question :: Answer” in your notes into flashcards and shows the ones you find hard more often. | reads notes |
| [Focus timer](plugins/focus-timer) | Counts down 25 minutes of work and 5 minutes of break, and remembers how often you did it. | none |
| [Habits](plugins/habits) | Tick off what you want to do every day and see how long you have kept it up. | none |
| [Month calendar](plugins/month-calendar) | Shows your daily notes and due tasks in a month view. | reads notes |
| [Note table](plugins/note-table) | Shows notes with their properties as a table you can sort and filter. | reads notes |
| [On this day](plugins/on-this-day) | Shows what you wrote a week, a month or a year ago. | reads notes |
| [Rediscover](plugins/rediscover) | Brings back three notes you have not touched for a long time. | reads notes |
| [Status board](plugins/status-board) | Shows notes as cards in columns by their status. Move a card and the note changes. | reads notes, changes notes |
| [Tags](plugins/tag-explorer) | Shows all your tags by size and the notes behind them. | reads notes |
| [Vault in numbers](plugins/vault-stats) | Counts notes and words, shows which days you wrote on and finds notes nothing links to. | reads notes |
| [Writing goal](plugins/writing-goal) | Counts the words you write each day and compares them with your goal. | reads notes |

## Skills (7)

| Skill | What it does | Category |
| --- | --- | --- |
| [build-vaultwerk-plugin](skills/build-vaultwerk-plugin/SKILL.md) | Teaches Claude how to build a plugin for Vaultwerk, so you only describe what it should do. | code |
| [obsidian-notes](skills/obsidian-notes/SKILL.md) | Writes notes that fit into your Obsidian vault, with links, tags and properties. | notes |
| [plain-language](skills/plain-language/SKILL.md) | Explains code, errors and decisions so that you can follow without being a programmer. | writing |
| [study-cards](skills/study-cards/SKILL.md) | Makes good flashcards from your notes, ready for the Flashcards plugin. | learning |
| [tidy-notes](skills/tidy-notes/SKILL.md) | Finds duplicates, lost notes and dead links in a vault and suggests what to do. | notes |
| [update-packages](skills/update-packages/SKILL.md) | Updates the packages of a project one by one and checks that everything still works. | code |
| [what-could-go-wrong](skills/what-could-go-wrong/SKILL.md) | Imagines that the plan has failed and finds out why, while there is still time. | planning |

## Themes (9)

| Theme | Author |
| --- | --- |
| [Control Room](themes/control-room.json) | DASO |
| [Dock](themes/dock.json) | DASO |
| [Forest](themes/forest.json) | DASO |
| [Newspaper](themes/newspaper.json) | DASO |
| [Paper](themes/paper.json) | DASO |
| [Plum](themes/plum.json) | DASO |
| [Signal](themes/signal.json) | DASO |
| [Slate](themes/slate.json) | DASO |
| [Terminal](themes/terminal.json) | DASO |

<!-- /list -->

## Add your own

You do not need this library for that. In Vaultwerk, open **Extensions** and choose **Add your own**: write a skill right there, paste a GitHub link, or pick a folder.

To share something with everyone, put it into this folder, run `npm run library` and `npm test`, and open a pull request. The rules are in the [Contributor's Guide](../CONTRIBUTING.md), and [docs/plugins.md](../docs/plugins.md) explains how to build a plugin.
