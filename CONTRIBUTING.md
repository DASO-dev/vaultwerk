# Contributor's Guide

Thanks for helping with Vaultwerk. This page explains how to do it without wasting your time.

## Reporting a bug

1. Search the [existing issues](../../issues?q=is%3Aissue) first.
2. If nobody has reported it, open a new issue and fill in the form.
3. Never attach real notes. Try to reproduce the bug in the demo vault (`npm run dev`) and use screenshots from there.

## Suggesting a feature

Open an issue and describe the problem you want to solve, not only the solution. Please wait for an answer before you write code.

## Translating

You do not need to know how to program. One language is one file. The steps are in [sprachen/README.md](./sprachen/README.md).

## Sharing a plugin, a theme or a skill

Everything in the library lives in the folder [`library`](./library). You do not have to change the app itself.

| What | Where | How to start |
| --- | --- | --- |
| Plugin | `library/plugins/<id>` | [docs/plugins.md](./docs/plugins.md) |
| Theme | `library/themes/<id>.json` | Design it in the app, then *Save as file* |
| Skill | `library/skills/<name>/SKILL.md` | [What a skill is](https://code.claude.com/docs/en/skills) |

1. Add your files and run `npm run library`. It writes checksums into `index.json`.
2. Run `npm test`.
3. Open a pull request with one entry.

What we look at before something gets in:

- We read every line, for updates too. Code must be readable, not minified.
- A plugin asks only for permissions it really needs.
- A theme must be easy to read in light and dark. The tests check the contrast.
- A skill contains no hidden or surprising instructions, and says when to use it.

A skill needs `category` in its metadata (`code`, `design`, `writing`, `planning`, `learning` or `notes`) and a short text for people in `library/skills/summaries.json`.

## Changing code

1. Fork the repository and create a branch.
2. Work with the demo vault only: `npm run dev`.
3. Anything that writes files needs a test. If you touch how plugins are isolated, run the check in [pruefen/LIESMICH.md](./pruefen/LIESMICH.md).
4. Run `npm test` and `npm run typecheck`. GitHub runs them again for every pull request. If you changed how something looks, run `npm run oberflaeche` as well. It opens the main pages in several themes and reports text that overflows or is hard to read. `npm run neuer-mac` sets up a small vault as if on a new Mac, without Git, Claude or a code folder, and `npm run erweiterungen` uses every plugin of the library once.
5. Open a pull request with one topic. For visible changes, add a screenshot in light and dark.

Code comments and most names in the code are in German. English is fine for issues and pull requests.

## License of your contribution

Your contribution is published under the same terms as Vaultwerk: [LICENSE.md](./LICENSE.md) together with [LICENSE-WORK-USE.md](./LICENSE-WORK-USE.md). Only submit work that you are allowed to share.

## How we treat each other

Be friendly and stick to the topic. Criticize the code, not the person. Insults, harassment and spam are removed, and people who keep going are blocked.
