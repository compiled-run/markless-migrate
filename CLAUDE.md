# Rules for this repository

## 1. Reuse: never redo work whose inputs did not change

Never redo work whose inputs did not change. The original site is frozen: anything observed from it (convert's captures, check's recordings and explorations) is stored once and reused until the code that would produce that exact observation changes. A change that makes stored work stale must say so in its pull request: which kinds, how many routes, the minutes it costs to redo, and why it cannot be avoided. A whole-site convert or check that reuses less than it could is a defect to fix, not a cost to accept.

Where it is kept: convert's recordings store (`src/convert/record-key.ts`, [docs/convert.md](docs/convert.md)) and check's reuse store (`check --reuse`, [docs/check.md](docs/check.md)).

## 2. Ports with a database stay private

A port that reads or writes a database is never a public site: strangers and bots would run up its cost, and the spend guard only looks once an hour.

- It is deployed only as a preview: behind a password, `noindex`, with made-up data, on the spend guard's list ([deploy/spend-guard](deploy/spend-guard/README.md)).
- Its address and password are not written in this repository, its logs, pull requests, or the docs site.
- What people may see: a picture, its measured numbers beside the original's with how they were taken, and what still differs. No link to the port.
- Something people can click must need no database: fixed data, read-only, prerendered.

## Everything else

How CI works, how a failing check is classified and fixed, and what a pull request must hold: [docs/ci-process.md](docs/ci-process.md).
