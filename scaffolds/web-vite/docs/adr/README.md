# Architecture decisions

Short records of the decisions in this project that are hard or expensive to reverse. Each file says what was decided, why, and what it costs. The code shows how things work today; these files keep the reasons, so nobody (person or agent) re-proposes something that was already weighed and turned down.

A record is never rewritten. If a decision changes, a new record replaces it and the old one gets `Status: Superseded by NNNN`.

| # | Decision | Date |
|---|----------|------|
| 0001 | Example row: the decision in one line, with the number linked to its file | DD.MM.YYYY |

## Adding a record

Write one when a choice would cost real work to undo: a data format, a framework, a dependency policy, a boundary between layers, or something left out on purpose.

1. Copy the template below into `NNNN-short-title.md`, using the next free number.
2. Fill in the three sections. A record fits on one screen.
3. Add a row to the table above and link the number to the file. The first record is 0001 and replaces the example row.

## Template

```markdown
# NNNN. Title

- Status: Accepted
- Date: DD.MM.YYYY

## Context
What forced a choice, and what the options were.

## Decision
What I chose, in one or two sentences.

## Consequences
What gets easier, what gets harder, and what not to do because of it.
```

The words these records use are defined in the [glossary](../glossary.md).
