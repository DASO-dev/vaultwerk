---
tags: [project, coding]
status: active
type: app
created: @-25@
code: @CODE@/recipe-app
---

# Recipe App

## Goal
A small app that suggests a recipe from what is already in the kitchen.

## Key facts
- For: me and my roommates
- Built with: TypeScript, no account, no server

## Stages

### Stage 1: Basics
- [x] Read recipes from text files
- [x] Show a list
- **Done when:** all [[Recipes]] show up

### Stage 2: Pantry
- [x] Add and remove items
- [ ] Convert units, for example grams to kilograms
- [ ] Sort recipes by missing ingredients
- **Done when:** the best match is at the top

### Stage 3: Shopping list
- [ ] Collect missing ingredients
- [ ] List to check off
- **Done when:** a whole shopping trip works with it

## Next steps
- [ ] Write a test for an empty pantry, see [[Testing with Vitest]]
- [ ] Larger text on the phone

## Decisions
- @-20@: Data stays on the device
- @-8@: Recipes stay plain text files

## Later
- [ ] Photos for the recipes
- Suggestions by season
