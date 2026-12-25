# Notifications and project status on your iPhone

For advanced users. If you only want to know when Claude is done, turn on **To your iPhone through Reminders** in the settings instead. That needs no setup.

With this guide you get push notifications within seconds and a small page on your home screen that shows how your projects are doing. Everything runs through your own free GitHub account. Contents are encrypted: neither Apple nor GitHub can read them.

You need the source code of Vaultwerk, [Node.js](https://nodejs.org) 24.2 or later and an iPhone with **iOS 18.4 or later**.

## 1. Create three public repositories

On [github.com/new](https://github.com/new), create these. Replace `NAME` with your GitHub name.

| Repository | What for | How to create it |
| --- | --- | --- |
| `meldungen` | The page for your home screen | Public, empty |
| `NAME.github.io` | A script the page needs to receive notifications | Public, empty |
| `stand` | Your project status, encrypted | Public, with **Add a README file** |

The names have to be exactly these. “Meldungen” is German for notifications.

## 2. Upload the page

In the folder with the source code, run:

```bash
npm ci
npm run seite
```

This creates two folders:

- Upload everything in `dist/meldungen` to `meldungen`
- Upload everything in `dist/meldungen-wurzel` to `NAME.github.io`

In the browser: open the repository, choose **uploading an existing file**, drag the files in and press **Commit changes**.

## 3. Turn on GitHub Pages

In both `meldungen` and `NAME.github.io`, open **Settings**, then **Pages**. Choose **Deploy from a branch**, the branch `main` and the folder `/ (root)`. After a minute or two, `https://NAME.github.io/meldungen/` shows the page.

## 4. Connect your iPhone

In Vaultwerk, open the settings.

1. Enter your GitHub name under **GitHub account**.
2. Under **Push to iPhone**, follow the four steps: open the link in Safari, add the page to your home screen, turn on notifications there and paste the code into Vaultwerk.

A test notification arrives right away.

## 5. Add the project status (optional)

Vaultwerk needs an access token that may write to `stand` and nothing else.

1. On GitHub, create a [fine-grained token](https://github.com/settings/personal-access-tokens/new).
2. Under **Repository access**, choose **Only select repositories** and pick `stand`.
3. Under **Permissions**, set **Contents** to **Read and write**. Leave everything else as it is.
4. Paste the token into Vaultwerk under **Current status on your iPhone**. It stays on this Mac.

## If something does not work

- **The page shows 404:** GitHub Pages is not on yet, or a repository has a different name.
- **No notification arrives:** remove the page from the home screen, add it again and reconnect in the settings.
- **The status is old:** GitHub lets devices keep old files for up to ten minutes. The time is on the card.
- **The token has expired:** Vaultwerk tells you. Create a new one and paste it in.

## Good to know

- The repository `stand` is public. Its content is encrypted, but anyone can see **when** it was updated, and so roughly when you work on your projects.
- The key for it is stored on your Mac in `~/Library/Application Support/vaultwerk`, in a file that only your user account can read. It is not in the Keychain, because macOS would ask for permission again after every update.
- When you connect the project status again, Vaultwerk uses a new key. Your iPhone gets it with the notification that follows.
