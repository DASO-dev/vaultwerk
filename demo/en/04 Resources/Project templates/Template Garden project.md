---
tags: [template]
type: project
---

# Template Garden project

For everything that should grow.

## Questions

| Question | Placeholder | Answer |
|---|---|---|
| What is the project called? | `{{NAME}}` | Text |
| What should grow in the end? | `{{GOAL}}` | Text |
| Due? | `{{DUE}}` | Date or “open” |
| Where is the spot? | `{{SPOT}}` | Balcony, Garden, Windowsill |

## Project note

```markdown
---
tags: [project]
type: project
status: active
created: {{DATE}}
---

# {{NAME}}

## Goal
{{GOAL}}

## Key facts
- Due: {{DUE}}
- Spot: {{SPOT}}

## Stages

### Stage 1: Planning
- [ ] Measure hours of sun
- [ ] Choose plants
- **Done when:** every plant has a place

### Stage 2: Planting
- [ ] Get soil
- [ ] Plant
- **Done when:** everything is in the ground

## Next steps

## Decisions
```
