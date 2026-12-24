---
name: small-steps
description: Use when a coding task touches more than two files, changes behavior that people rely on, or is described only roughly. Breaks the work into small steps that can each be checked.
metadata:
  author: DASO
---

# Small steps

Work in steps that are small enough to check before the next one starts.

## Before changing anything

- Read the code that is affected and find out how similar things are already solved here. Follow that.
- Write down in one sentence how you will know the task is done.
- List the steps. Each step leaves the project in a working state.

## For each step

1. If behavior changes, write a test that fails without the change. A bug fix starts with a test that shows the bug.
2. Make the smallest change that does it. Leave unrelated code alone, even if it could be nicer.
3. Run the tests and the type check. Fix what broke before going on.

## At the end

- Look at the whole diff once as if someone else had written it. Remove leftovers.
- Say what changed, what was checked and how, and what was not checked.
- If you noticed other problems on the way, name them instead of fixing them.
