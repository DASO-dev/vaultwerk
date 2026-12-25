---
name: update-packages
description: Updates dependencies of a project safely. Use when packages are outdated, a security warning appears, or a new version of a framework should be used.
metadata:
  author: DASO
  category: code
---

# Update packages

Updating is the job here. Ask before adding, replacing or removing a package. Answer in the language the user writes in.

Start from a clean state: the work so far is committed and the tests pass. If they do not pass, say so first, otherwise nobody can tell what an update broke.

Look at what is really outdated with the package manager of the project, not from memory. Security fixes come first, then small updates together, then each big jump on its own. For a big jump read the official release notes and name only the changes that touch this project.

After each step install, type check, test, build and start the app once. If something breaks, find the reason before going back. A pinned version gets a comment that says why.

Commit the lock file along with the change. At the end, briefly: what is updated, what was held back and why, and what the user should try by hand.
