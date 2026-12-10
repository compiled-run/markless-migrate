# Rules for this repository

## 1. Reuse: never redo work whose inputs did not change

Never redo work whose inputs did not change. The original site is frozen: anything observed from it (convert's captures, check's recordings and explorations) is stored once and reused until the code that would produce that exact observation changes. A change that makes stored work stale must say so in its pull request: which kinds, how many routes, the minutes it costs to redo, and why it cannot be avoided. A whole-site convert or check that reuses less than it could is a defect to fix, not a cost to accept.

Where it is kept: convert's recordings store (`src/convert/record-key.ts`, [docs/convert.md](docs/convert.md)) and check's reuse store (`check --reuse`, [docs/check.md](docs/check.md)).

## Everything else

How CI works, how a failing check is classified and fixed, and what a pull request must hold: [docs/ci-process.md](docs/ci-process.md).
