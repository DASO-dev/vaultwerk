# Languages

One file per language, named after its [language code](https://en.wikipedia.org/wiki/List_of_ISO_639_language_codes): `de.json`, `en.json`.

## Add a language

1. Copy `en.json`, for example to `fr.json`.
2. Set `sprache.name` to the name of the language in that language, for example `Français`.
3. Translate the texts on the right. Leave the keys on the left as they are.
4. Run `npm test`. It tells you about unknown keys and wrong placeholders.

The app finds the new file by itself. Texts you have not translated yet appear in English.

## Rules

- Keep words in curly braces such as `{n}` or `{name}`. The app fills them in. You may move them.
- Texts with a number have several forms, for example `one` and `other`. Use the [plural forms of your language](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html). `other` is always required.
- Dates and times are formatted automatically.
- Keys that start with `notiz.` or `ordner.` are different: these are words the app looks for inside notes, such as headings, and names of folders. Separate variants with ` | `. The app writes the first one and understands all of them, in every language, no matter which one is selected.
- Keys that start with `vorlage.` are used in project templates. The app reads the templates of all languages. Placeholders in capital letters such as `{{NAME}}` are not translated.
- Keys that start with `seite.` belong to the small iPhone page “Meldungen”, keys that start with `macos.` to the permission prompts of macOS. Both follow the language of the device, not the setting in the app.
- Keys that start with `anweisung.` are sent to Claude. You can leave them out: the app then uses the English instructions and asks Claude to answer in your language. If you translate them, keep the fixed German words such as `ziel`, `aufgabe` or `heute` and the tags such as `<nachricht>` exactly as they are.
