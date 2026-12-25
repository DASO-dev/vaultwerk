![Vaultwerk, a Mac app that turns an Obsidian vault into a daily overview](docs/images/banner.png)

A Mac app that turns your Obsidian vault into a daily overview: what to pick up next, how your projects are doing, and what is coming up.

Your notes stay plain Markdown files in your vault. Vaultwerk reads and writes the same files as Obsidian, so you can use both side by side. There is no database and no import.

> Vaultwerk is an unofficial app. It is not affiliated with, endorsed by or supported by Obsidian.

![The Today page with the next step, projects, upcoming events and open tasks](docs/images/today.png)

**Contents:** [What it does](#what-it-does) · [Install](#install) · [Your notes are safe](#is-it-safe-for-my-notes) · [Privacy](#what-leaves-your-mac) · [Good to know](#good-to-know) · [Contributing](#contributing) · [License](#license)

## What it does

**Today** shows where you left off, the next step of each active project, dates from your notes and your Mac calendar, open tasks and your daily note.

**Projects** gives every project a page with stages, progress, decisions, a journal and the state of its Git repository. Progress is counted from what you have ticked off, it is never estimated. New projects start from templates you can build yourself.

![A project page with stages, next steps, recent commits and decisions](docs/images/project.png)

**Chat with Claude** right on the project page. Claude knows the project note and, if you connect one, the code folder. You decide whether it may only read or also edit. Tasks it suggests go into your note with one click. You can also send it a task and watch what it does.

![A chat about a project with a table and three suggested tasks](docs/images/chat.png)

**Brain Dump** takes whatever is on your mind. Claude splits it into tasks, events, ideas and decisions and puts each one into the right note. You see every entry and can undo it.

![Brain Dump with five sorted entries](docs/images/brain-dump.png)

**Graph** shows how your topics are connected, in 3D, flat or as a brain, and tells you which lines in your notes a connection comes from.

![The graph with areas, projects and knowledge on three levels](docs/images/graph.png)

**Extensions** make it yours: plugins add tabs, themes change the look, from new colors to a completely different layout, and skills teach Claude how you like to work, per project. There is a [library](library/README.md) to start with, you can add your own from a GitHub link or write a skill right in the app, and there is a designer for your own themes.

![The same page in four designs: Control Room, Newspaper, Dock and Terminal](docs/images/designs.png)

![The themes page, every theme comes in light and dark](docs/images/themes.png)

There is also full-text search (Cmd + K), a quick note from any app (Ctrl + Option + N), an icon in the menu bar, earlier versions of your notes, and one page for all your vaults together.

## What you need

- A Mac with an Apple chip and macOS 13 or later
- An Obsidian vault. Any folder structure works, Vaultwerk asks once which folder is which. Daily notes keep the name format you set in Obsidian. [How Vaultwerk reads your notes](docs/notes.md) shows what it looks for.
- For everything with Claude: [Claude Code](https://code.claude.com/docs/en/setup) with a paid Claude account. Everything else works without it.

## Install

Paste this line into the Terminal app:

```bash
curl -fsSL https://raw.githubusercontent.com/DASO-dev/vaultwerk/main/install.sh | zsh
```

It downloads the latest version (about 115 MB) and puts Vaultwerk into your Applications folder, or into `~/Applications` if you may not write there. You do not need a password. Run the same line again to update, your notes and settings stay as they are.

On a new installation it asks whether to install [Claude Code](https://code.claude.com/docs/en/setup) as well, just answer y or n. You can [read the script](install.sh) first. Vaultwerk is not notarized by Apple. If you download the app with a browser instead, macOS blocks it until you allow it in System Settings under *Privacy & Security*. After an update, macOS may ask for permissions again.

### Build it yourself

You need [Node.js](https://nodejs.org) 24.2 or later and the Xcode Command Line Tools (`xcode-select --install`). In the folder with the source code, run:

```bash
npm ci
npm run paket
```

Then move `dist/Vaultwerk.app` to your Applications folder.

### Uninstall

Move Vaultwerk to the Trash. To remove its settings and backups as well, delete `~/Library/Application Support/vaultwerk`. Your notes are not in there.

These things stay as well, delete them if you do not need them:

- `~/Library/Preferences/local.vaultwerk.plist`
- skills you added, in `~/.claude/skills` or in `.claude/skills` of a project, and `.claude/settings.local.json` there
- the list *Vaultwerk* in Reminders, if you used it
- code folders the app created for new projects, normally in `~/Developer`
- Claude Code, if you installed it along with Vaultwerk. [How to remove it](https://code.claude.com/docs/en/setup)

## Is it safe for my notes?

- **It never deletes or moves your notes.** It only changes what you edit, check off or add.
- **It keeps backups.** Before the first change of the day, Vaultwerk copies the note. You can compare and restore these copies for 14 days. During the day it adds more copies: every few minutes while you write, and before a lot of text disappears. Changes you make in Obsidian are not backed up, so this does not replace a real backup such as Time Machine.
- **It notices conflicts.** If a note was changed in Obsidian at the same time, nothing is overwritten. You choose which version to keep.
- **Installed plugins are locked in.** Each one runs in its own process without internet and without access to files. It can only read or change notes if you allowed that, and there is a backup before every change it makes.

> [!IMPORTANT]
> Before Claude works in a folder for the first time, the app asks whether you trust it. You can take that back in the settings. When Claude may edit code, it changes files in that project's code folder and can run its tests, type check and build. The app refuses direct commands to commit, push, install or delete. This is a seat belt, not a wall: tests and build scripts run with your rights, and Claude can edit them too. Only allow it in projects you trust, keep them in Git and check what it did before you rely on it.

## What leaves your Mac

Vaultwerk has no account and no server, and the developer does not collect any data. These features use the internet:

| Feature | Sent to | What is sent |
|---|---|---|
| Looking for a new version, once a day. Can be turned off in the settings | GitHub | Only the request itself, so GitHub sees your IP address |
| Opening Extensions | GitHub | Only the request for the library |
| Pasting a GitHub link there | GitHub | The request for that project |
| Brain Dump | Anthropic, through your Claude Code | Your text, plus names and short descriptions of your projects and areas |
| Chat | Anthropic | Your messages, the project note and whatever Claude reads in the code folder. Without a code folder Claude may also search the web |
| Tasks for Claude | Anthropic | The task, the project note and whatever Claude reads in the code folder |
| Suggested connections | Anthropic | Names and short descriptions of your topics |
| Drafting a template | Anthropic | Your answers to the questions |
| The button *Try it out* for Claude Code | Anthropic | One short test sentence, nothing from your notes |
| Weather | Open-Meteo | Place name or rounded coordinates, and your IP address |
| Push to iPhone | Apple | Notifications, encrypted so that only your iPhone can read them |
| Notifications through Reminders | Apple, if your reminders are in iCloud | The task and a short result |
| Project status on iPhone | Your own GitHub account | Names and progress of your projects, encrypted |

Everything below the first two rows happens only after you turn it on or use it. Your calendar is only read on your Mac. Settings, chats, keys and backups are in `~/Library/Application Support/vaultwerk`.

## Good to know

- **Languages.** The app is available in English and German. Your notes can use either language, whatever the app is set to. [Adding a language](sprachen/README.md) takes one file.
- **Tasks and dates in notes.** Write dates as `2027-01-15` or `15.01.2027` and times as `14:30` or `2:30 pm`. `1/15/2027` is not recognized, and the app tells you when it finds a date it cannot read. Due dates from the Obsidian plugins Tasks and Dataview work. The details are in [docs/notes.md](docs/notes.md).
- **iPhone notifications** need three GitHub repositories of your own. This is for advanced users, see [the guide](docs/iphone.md). Notifications through Apple's Reminders app work without it.
- **Obsidian syntax.** Highlights, comments, tags, callouts, embedded images and footnotes are shown. Formulas, Mermaid diagrams and HTML appear as plain text, open those notes in Obsidian.
- **Weather at work.** The free Open-Meteo service is for non-commercial use only. Leave the weather off if you use Vaultwerk at work.
- **Not included:** Obsidian plugins, sync, and editing of canvas or Excalidraw files. Those open in Obsidian. There is no version for Windows, Linux or Intel Macs.

## Contributing

Bug reports, ideas, translations, themes and plugins are welcome. Please read the [Contributor's Guide](CONTRIBUTING.md) first. If you want to build a plugin, start with [docs/plugins.md](docs/plugins.md).

Found a security problem? Please do not open an issue, follow the [security policy](SECURITY.md) instead.

```bash
npm run dev        # builds the demo vaults and starts the app with one of them
npm test
npm run typecheck
```

Development never touches your real vault. The app uses `demo-vault`, which is made of invented notes from `demo/` and rebuilt every time. The code and its comments are in German.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md) with an [additional permission for use at work](LICENSE-WORK-USE.md). You may use, change and share Vaultwerk free of charge, also for your job. You may not sell it, not even a heavily modified version. This makes it *source available* rather than open source.

Vaultwerk contains Electron, React, CodeMirror, three.js and other software. Their license texts are inside the app: menu *Vaultwerk*, *Show Licenses in Finder*.
